import { decodePDFRawStream, PDFDocument, PDFRawStream } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { parsePgn } from '@/chess/pgn';
import { gameNodes, mainline, nodeOf, treeFromLine } from '@/chess/tree';
import { classifyGame } from '@/classification/classify';
import { DEFAULT_CLASSIFICATION as config } from '@/classification/config';
import { expectedPoints } from '@/classification/expectedPoints';
import { explain } from '@/classification/explain';
import { annotatedPgn, fileName, type AnnotationOptions, type ReviewedGame } from '@/exporters/annotated';
import { encodable, isReadable, reviewPdf } from '@/exporters/pdf';
import { gameStatistics } from '@/review/statistics';
import { cp, evidenceFor, lineOf, mate, over } from '../../support/evidence';

const line = lineOf('e4 e5 Bc4 Nc6 Qh5 Nf6 Qxf7#');
const evidence = evidenceFor(line, {
  0: { lines: [['e4', cp(30)]] },
  1: { lines: [['e5', cp(30)]] },
  2: { lines: [['Nf3', cp(30)]] },
  3: { lines: [['Nf6', cp(0)]] },
  4: { lines: [['Nf3', cp(20)]] },
  5: { lines: [['g6 Qf3 Nf6', cp(-40)]] },
  6: { lines: [['Qxf7#', mate(1)], ['Qd1', cp(-20)]] },
  7: { lines: [['', over('w')]] },
});
const verdicts = classifyGame({ line, evidence, bookPlies: 2, config });
const game: ReviewedGame = {
  headers: { White: 'Teacher', Black: 'Pupil', Date: '2026.01.02', Result: '1-0' },
  tree: { ...treeFromLine(line.startFen, line.moves.map((move) => ({ move }))), gameEnd: 7 },
  result: '1-0',
  opening: { eco: 'C23', name: "Bishop's Opening" },
  verdicts,
  stats: gameStatistics(line, evidence, verdicts),
  explain: (verdict) => explain(verdict, { line, evidence, config, opening: null }),
  analysedBy: 'Stockfish 18 at depth 16',
};
const all: AnnotationOptions = { evaluations: true, comments: true, variations: true };

describe('annotated PGN', () => {
  it('adds symbols, evaluations, explanations and the better line', () => {
    const text = annotatedPgn(game, all);
    const [again] = parsePgn(text);
    expect(again!.problems).toEqual([]);
    expect(again!.headers).toMatchObject({ ECO: 'C23', Opening: "Bishop's Opening", Annotator: 'Chess Review Studio (Stockfish 18 at depth 16)' });
    const nodes = mainline(again!.tree);
    expect(nodes[6]).toMatchObject({ nags: [4], move: { san: 'Nf6' } });
    expect(nodes[6]!.comment).toContain('Blunder. It allows mate at once: 4.Qxf7#.');
    expect(text).toContain('[%eval #1]');
    const alternatives = nodeOf(again!.tree, nodes[5]!.id).children.map((id) => nodeOf(again!.tree, id).move!.san);
    expect(alternatives).toEqual(['Nf6', 'g6']);
  });

  it('leaves out what is not wanted', () => {
    const bare = annotatedPgn(game, { evaluations: false, comments: false, variations: false });
    expect(bare).not.toContain('%eval');
    expect(bare).not.toContain('Blunder');
    expect(bare.split('\n\n')[1]).not.toContain('(');
    expect(bare).toContain('$4');
    expect(annotatedPgn(game, { ...all, comments: false })).toContain('(3... g6');
  });

  it('never changes the game itself', () => {
    const moves = (text: string) => gameNodes(parsePgn(text)[0]!.tree).slice(1).map((node) => node.move!.uci);
    expect(moves(annotatedPgn(game, all))).toEqual(line.moves.map((move) => move.uci));
  });
});

describe('file names', () => {
  it('are made of the players and the year', () => {
    expect(fileName({ White: 'José Müller', Black: 'O. K. / Team', Date: '2026.01.02' }, 'pgn')).toBe('JoseMuller-OKTeam-2026.pgn');
    expect(fileName({ White: 'Магнус', Date: '????.??.??' }, 'pdf')).toBe('Магнус.pdf');
    expect(fileName({}, 'pgn')).toBe('chess-game.pgn');
  });
});

describe('PDF report', () => {
  const latin = { encodeText: (text: string) => { if (/[^\x20-\xff]/.test(text)) throw new Error('cannot encode'); return text as never; } };

  it('keeps readable text and replaces only what the fonts cannot show', () => {
    expect(encodable('José Müller ½', latin)).toBe('José Müller 1/2');
    expect(encodable('Dvořák', latin)).toBe('Dvorák');
    expect(encodable('Магнус', latin)).toBe('??????');
    expect(isReadable('Dvořák?', latin)).toBe(true);
    expect(isReadable('Магнус', latin)).toBe(false);
  });

  it('is made with and without a review, and with unusual names', async () => {
    const reviewed = await reviewPdf(game, { evidence, curve: config.curve, orientation: 'b', moments: 6 });
    const plain = await reviewPdf({ ...game, verdicts: [], stats: null, analysedBy: null, headers: { White: 'आनंद', Black: 'Магнус' } }, { evidence: null, curve: config.curve, orientation: 'w', moments: 6 });
    for (const data of [reviewed, plain]) expect(new TextDecoder().decode(data.slice(0, 5))).toBe('%PDF-');
    expect(reviewed.length).toBeGreaterThan(plain.length);
  });

  it('draws the winning chances on the curve of the game, like the graph on the screen', async () => {
    /** The heights in the graph, measured from its top. */
    const heights = async (curve: number) => {
      const { context } = await PDFDocument.load(await reviewPdf(game, { evidence, curve, orientation: 'w', moments: 0 }));
      const streams = context.enumerateIndirectObjects().flatMap(([, object]) => (object instanceof PDFRawStream ? [new TextDecoder('latin1').decode(decodePDFRawStream(object).decode())] : []));
      return streams.join('\n').match(/^[\d.]+ [\d.]+ l$/gm)!.map((line) => Number(line.split(' ')[1]));
    };
    const at = (curve: number) => Number((86 * (1 - expectedPoints(evidence.positions[1]!.lines[0]!.score, 'w', curve))).toFixed(2));
    expect(at(0.0065)).not.toBe(at(0.0037));
    expect(await heights(0.0065)).toContain(at(0.0065));
    expect(await heights(0.0037)).toContain(at(0.0037));
  });
});
