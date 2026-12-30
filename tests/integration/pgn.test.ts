import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { hasContent, parsePgn, readPgn, writePgn, type PgnGame } from '@/chess/pgn';
import { positionStatus, START_FEN } from '@/chess/position';
import { mainline, nodeOf } from '@/chess/tree';

const folder = new URL('../../samples/', import.meta.url);
const sample = (name: string) => readFileSync(new URL(name, folder), 'utf8');
const sans = (game: PgnGame) => mainline(game.tree).slice(1).map((node) => node.move!.san);
const last = (game: PgnGame) => mainline(game.tree).at(-1)!;

/** Everything that must survive writing a game and reading it again. */
const essence = (game: PgnGame) => ({
  headers: game.headers,
  result: game.result,
  nodes: Object.values(game.tree.nodes).map(({ move, ply, comment, nags, clock, markers, children }) => ({
    uci: move?.uci,
    ply,
    comment,
    nags,
    clock,
    // Circles are written before arrows; the order carries no meaning.
    markers: markers?.map((marker) => marker.color + marker.from + marker.to).sort(),
    branches: children.length,
  })),
});

describe('sample files', () => {
  it.each(readdirSync(folder).filter((name) => name.endsWith('.pgn')))('%s is read without problems and survives a round trip', (name) => {
    const games = parsePgn(sample(name));
    expect(games.length).toBeGreaterThan(0);
    for (const game of games) {
      expect(game.problems).toEqual([]);
      const [again, ...rest] = parsePgn(writePgn(game.headers, game.tree, game.result));
      expect(rest).toEqual([]);
      expect(essence(again!).nodes).toEqual(essence(game).nodes);
      expect(again!.result).toBe(game.result);
      expect(again!.headers).toMatchObject(game.headers);
    }
  });

  it('reads the famous games to their known endings', () => {
    const games = parsePgn(sample('famous-games.pgn'));
    expect(games.map((game) => [game.headers.White, sans(game).length, sans(game).at(-1)])).toEqual([
      ['Paul Morphy', 33, 'Rd8#'],
      ['Adolf Anderssen', 45, 'Be7#'],
      ['Adolf Anderssen', 47, 'Bxe7#'],
      ['Georg Rotlewi', 50, 'Rh3'],
      ['Jose Raul Capablanca', 103, 'd6'],
      ['Donald Byrne', 82, 'Rc2#'],
      ['Deep Blue', 37, 'c4'],
      ['Garry Kasparov', 87, 'Qa7'],
      ['Magnus Carlsen', 99, 'Qh6+'],
    ]);
    // Four of these games end in mate on the board.
    expect(games.filter((game) => positionStatus(last(game).fen).end?.kind === 'checkmate')).toHaveLength(4);
  });

  it('starts from the position in the FEN tag, also when Black moves first', () => {
    const [lucena, noMoves, race] = parsePgn(sample('endgame-study-from-position.pgn'));
    expect(nodeOf(lucena!.tree, 'n0').fen).toBe('1K1k4/1P6/8/8/8/8/r7/2R5 w - - 0 1');
    expect(sans(noMoves!)).toEqual([]);
    expect(noMoves!.result).toBe('0-1');
    expect(sans(race!)).toEqual(['a1=Q', 'a8=N', 'Qa7']);
    expect(writePgn(race!.headers, race!.tree, race!.result)).toContain('40... a1=Q 41. a8=N Qa7 *');
  });

  it('keeps comments, nested variations, clocks, symbols and arrows', () => {
    const [game] = parsePgn(sample('annotated-with-variations.pgn'));
    const { nodes } = game!.tree;
    const [root, e4, c5, nf3] = mainline(game!.tree);
    expect(game!.headers.White).toBe('Player "Ace" One');
    expect(game!.headers.Black).toBe('Backslash \\ Two');
    expect(root!.comment).toBe('A comment before the first move.');
    expect(e4).toMatchObject({
      comment: 'Best by test.',
      clock: 300,
      markers: [
        { color: 'green', from: 'd2', to: 'd4' },
        { color: 'red', from: 'e2', to: 'e4' },
        { color: 'yellow', from: 'd5', to: 'd5' },
      ],
    });
    expect(c5!.clock).toBe(298.5);
    expect(nf3!.nags).toEqual([1]);
    expect(mainline(game!.tree)[4]!.nags).toEqual([5]);
    const alternatives = c5!.children.map((id) => nodes[id]!.move!.san);
    expect(alternatives).toEqual(['Nf3', 'Nc3']);
    const nc3 = nodes[c5!.children[1]!]!;
    expect(nc3.children.map((id) => nodes[id]!.move!.san)).toEqual(['Nc6', 'd6']);
  });
});

describe('untidy input', () => {
  it('reads games without tags, without spaces, with zeros for castling and with e.p.', () => {
    const [game] = parsePgn('1.e4 e5 2.Nf3 Nc6 3.Bc4 Bc5 4.0-0 Nf6 5.d3 0-0');
    expect(sans(game!).slice(-4)).toEqual(['O-O', 'Nf6', 'd3', 'O-O']);
    expect(game!.result).toBe('*');
    expect(sans(parsePgn('1. e4 a6 2. e5 d5 3. exd6 e.p. exd6')[0]!)).toEqual(['e4', 'a6', 'e5', 'd5', 'exd6', 'exd6']);
  });

  it('handles Windows line endings, a byte order mark, % lines and figurines', () => {
    const text = '\uFEFF[White "A"]\r\n[Black "B"]\r\n\r\n% ignore this line e4\r\n1. e4 e5 2. ♘f3 ♞c6 1-0\r\n';
    const [game] = parsePgn(text);
    expect(game).toMatchObject({ headers: { White: 'A', Black: 'B' }, result: '1-0', problems: [] });
    expect(sans(game!)).toEqual(['e4', 'e5', 'Nf3', 'Nc6']);
  });

  it('separates games with and without results or tags between them', () => {
    expect(parsePgn('[White "A"]\n\n1. e4 e5\n\n[White "B"]\n\n1. d4 d5 *\n\n[White "C"]\n\n1. c4 1/2-1/2').map((game) => game.headers.White)).toEqual(['A', 'B', 'C']);
    expect(parsePgn('1. e4 e5 1-0 1. d4 d5 0-1').map((game) => [sans(game)[0], game.result])).toEqual([['e4', '1-0'], ['d4', '0-1']]);
  });

  it('keeps the legal part of a game and says where it breaks', () => {
    const [game, next] = parsePgn('[White "A"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bb5 Qxh7 4. O-O 1-0\n\n[White "B"]\n\n1. d4 1-0');
    expect(sans(game!)).toEqual(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5']);
    expect(game!.problems).toEqual(['3... Qxh7 is not a legal move, so the line stops before it.']);
    expect(game!.result).toBe('1-0');
    expect(next!.problems).toEqual([]);
  });

  it('drops only the side line when a side line is broken', () => {
    const [game] = parsePgn('1. e4 (1. d4 d5 2. Ke5 c6) 1... e5 2. Nf3 *');
    expect(sans(game!)).toEqual(['e4', 'e5', 'Nf3']);
    expect(game!.problems).toEqual(['In a side line, 2. Ke5 is not a legal move, so the line stops before it.']);
    expect(nodeOf(game!.tree, 'n0').children).toHaveLength(2);
  });

  it('refuses variants and impossible starting positions', () => {
    expect(parsePgn('[Variant "Crazyhouse"]\n\n1. e4 e5 *')[0]!.problems[0]).toContain('Crazyhouse');
    const [bad] = parsePgn('[FEN "8/8/8/8/8/8/8/8 w - - 0 1"]\n\n1. e4 *');
    expect(bad!.problems[0]).toContain('starting position');
    expect(sans(bad!)).toEqual([]);
  });

  it.each(['', '   \n\n ', 'Dear diary, today I lost again.', '{ unclosed', ')))', '((((', '[White "x"'])('finds no game in %j and does not throw', (text) => {
    expect([...readPgn(text)].filter(hasContent).flatMap(sans)).toEqual([]);
  });

  it('reads a large file quickly', () => {
    const one = sample('famous-games.pgn');
    const started = performance.now();
    const games = parsePgn(one.repeat(25));
    expect(games).toHaveLength(225);
    expect(performance.now() - started).toBeLessThan(8000);
  });
});

describe('writePgn', () => {
  it('adds notes and extra lines that other programs can read', () => {
    const [game] = parsePgn('1. e4 e5 2. Nf3 Nc6 *');
    const line = parsePgn('1. e4 c5 2. Nf3 d6 *')[0]!;
    const alternative = mainline(line.tree).slice(2).map((node) => node.move!);
    const text = writePgn({ White: 'A "B"' }, game!.tree, '1-0', (node) =>
      node.move?.san === 'e5' ? { nags: [6], comment: 'Fine {but} slow', variations: [{ moves: alternative, comment: 'Sicilian' }] } : null,
    );
    expect(text).toContain('[White "A \\"B\\""]');
    const [again] = parsePgn(text);
    expect(again!.problems).toEqual([]);
    const e5 = mainline(again!.tree)[2]!;
    expect(e5).toMatchObject({ nags: [6], comment: 'Fine (but) slow' });
    const siblings = nodeOf(again!.tree, e5.parent!).children.map((id) => again!.tree.nodes[id]!);
    expect(siblings.map((node) => node.move!.san)).toEqual(['e5', 'c5']);
    expect(siblings[1]!.comment).toBe('Sicilian');
    expect(Math.max(...text.split('\n').map((row) => row.length))).toBeLessThan(80);
  });

  it('does not break a line inside a command', () => {
    const [game] = parsePgn('1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 *');
    const text = writePgn({}, game!.tree, '*', () => ({ comment: '[%eval 0.35] Some words that fill the line up' }));
    // Six moves and the starting position.
    expect(text.match(/\[%eval 0\.35\]/g)).toHaveLength(7);
  });

  it('remembers where the game ended when analysis was added after the last move', () => {
    const [game] = parsePgn('1. e4 e5 2. Nf3 Nc6 1-0');
    const text = writePgn(game!.headers, { ...game!.tree, gameEnd: 2 }, '1-0');
    expect(text).toContain('[PlyCount "2"]');
    expect(parsePgn(text)[0]!.tree.gameEnd).toBe(2);
    expect(writePgn(game!.headers, { ...game!.tree, gameEnd: 4 }, '1-0')).not.toContain('PlyCount');
    expect(parsePgn('[PlyCount "4"]\n\n1. e4 e5 2. Nf3 Nc6 1-0')[0]!.tree.gameEnd).toBeUndefined();
  });

  it('writes a FEN tag only for unusual starting positions', () => {
    const [game] = parsePgn('1. e4 *');
    expect(nodeOf(game!.tree, 'n0').fen).toBe(START_FEN);
    expect(writePgn({}, game!.tree, '*')).not.toContain('[FEN');
  });
});
