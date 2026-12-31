import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFImage, type PDFPage, type RGB } from 'pdf-lib';
import { PIECE_SHAPES } from '@/assets/pieces';
import { indexSquare, isDarkSquare, parseBoard } from '@/chess/board';
import { PHASES } from '@/chess/phases';
import { applyMove, moveNumber, type Color, type Square } from '@/chess/position';
import { gameNodes } from '@/chess/tree';
import { MOVE_CLASSES, type MoveClass, type MoveVerdict } from '@/classification/classify';
import { expectedPoints, formatScore } from '@/classification/expectedPoints';
import { CLASS_NAME, ERROR_CLASSES, moveText } from '@/classification/explain';
import type { GameEvidence } from '@/classification/evidence';
import { estimatePerformance } from '@/review/performance';
import { keyMoments, type SideStats } from '@/review/statistics';
import type { ReviewedGame } from './annotated';

export interface PdfOptions {
  evidence: GameEvidence | null;
  /** The curve for the graph, at the level of the game. */
  curve: number;
  orientation: Color;
  /** Number of diagrams with an explanation. */
  moments: number;
  /** Turns text that the built-in fonts cannot show into a picture. Only browsers can do this. */
  rasterize?: (text: string, size: number, bold: boolean) => Promise<{ png: Uint8Array; width: number; height: number } | null>;
}

const hex = (value: string): RGB => rgb(parseInt(value.slice(1, 3), 16) / 255, parseInt(value.slice(3, 5), 16) / 255, parseInt(value.slice(5, 7), 16) / 255);
const INK = hex('#231f1b');
const SOFT = hex('#574f45');
const FAINT = hex('#857b6d');
const LINE = hex('#d5cab6');
const CLASS_INK: Record<MoveClass, RGB> = {
  brilliant: hex('#0f8f80'), great: hex('#2f6fba'), best: hex('#4f8a1d'), excellent: hex('#64862c'), good: hex('#5d7a50'), book: hex('#92673a'),
  tricky: hex('#8450bd'), inaccuracy: hex('#a87708'), mistake: hex('#c4621a'), miss: hex('#c8444c'), blunder: hex('#c22a1d'),
};
const SYMBOL: Partial<Record<MoveClass, string>> = { brilliant: '!!', great: '!', tricky: '!?', inaccuracy: '?!', mistake: '?', miss: '?', blunder: '??' };

const PAGE = { width: 595.28, height: 841.89, margin: 48 };
const WIDTH = PAGE.width - 2 * PAGE.margin;

interface Fonts {
  text: PDFFont;
  bold: PDFFont;
  serif: PDFFont;
  serifBold: PDFFont;
}

/** The built-in PDF fonts know Western European letters only. Accents are dropped before a letter is given up. */
export function encodable(text: string, font: Pick<PDFFont, 'encodeText'>): string {
  const fits = (value: string) => {
    try {
      font.encodeText(value);
      return true;
    } catch {
      return false;
    }
  };
  const tidy = text.replace(/[\n\t]/g, ' ').replace(/½/g, '1/2');
  if (fits(tidy)) return tidy;
  return [...tidy]
    .map((char) => {
      if (fits(char)) return char;
      const plain = char.normalize('NFD').replace(/\p{Diacritic}/gu, '');
      return plain && fits(plain) ? plain : '?';
    })
    .join('');
}

/** False when letters would be lost and shown as question marks. */
export const isReadable = (text: string, font: Pick<PDFFont, 'encodeText'>): boolean => !encodable(text.replace(/\?/g, ''), font).includes('?');

function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    const longer = line ? `${line} ${word}` : word;
    if (line && font.widthOfTextAtSize(longer, size) > width) {
      lines.push(line);
      line = word;
    } else {
      line = longer;
    }
  }
  return line ? [...lines, line] : lines;
}

/** Keeps track of the place on the page and starts new pages when one is full. */
class Writer {
  page: PDFPage;
  y = PAGE.height - PAGE.margin;
  readonly document: PDFDocument;
  readonly fonts: Fonts;

  constructor(document: PDFDocument, fonts: Fonts) {
    this.document = document;
    this.fonts = fonts;
    this.page = document.addPage([PAGE.width, PAGE.height]);
  }

  /** Makes sure that this much height is left. Returns true when that needed a new page. */
  need(height: number): boolean {
    if (this.y - height >= PAGE.margin + 18) return false;
    this.page = this.document.addPage([PAGE.width, PAGE.height]);
    this.y = PAGE.height - PAGE.margin;
    return true;
  }

  text(value: string, x: number, y: number, size: number, font: PDFFont, color: RGB = INK): number {
    const shown = encodable(value, font);
    this.page.drawText(shown, { x, y, size, font, color });
    return font.widthOfTextAtSize(shown, size);
  }

  right(value: string, x: number, y: number, size: number, font: PDFFont, color: RGB = INK): void {
    const shown = encodable(value, font);
    this.page.drawText(shown, { x: x - font.widthOfTextAtSize(shown, size), y, size, font, color });
  }

  heading(value: string): void {
    this.need(46);
    this.y -= 26;
    this.text(value, PAGE.margin, this.y, 13, this.fonts.serifBold);
    this.y -= 12;
  }

  rule(): void {
    this.page.drawLine({ start: { x: PAGE.margin, y: this.y }, end: { x: PAGE.margin + WIDTH, y: this.y }, thickness: 0.6, color: LINE });
  }
}

function drawDiagram(page: PDFPage, fonts: Fonts, fen: string, orientation: Color, x: number, top: number, size: number, marks: { squares: Square[]; color: RGB; arrow: { from: Square; to: Square } | null }): void {
  const cell = size / 8;
  const place = (square: Square) => {
    const file = square.charCodeAt(0) - 97;
    const rank = Number(square[1]) - 1;
    const [col, row] = orientation === 'w' ? [file, 7 - rank] : [7 - file, rank];
    return { x: x + col * cell, y: top - (row + 1) * cell };
  };
  const [light, dark] = [hex('#f1e9d6'), hex('#b9c2a4')];
  for (let index = 0; index < 64; index++) {
    const square = indexSquare(index);
    page.drawRectangle({ ...place(square), width: cell, height: cell, color: isDarkSquare(square) ? dark : light });
  }
  for (const square of marks.squares) page.drawRectangle({ ...place(square), width: cell, height: cell, color: marks.color, opacity: 0.38 });

  parseBoard(fen).forEach((piece, index) => {
    if (!piece) return;
    const spot = place(indexSquare(index));
    const isWhite = piece.color === 'w';
    const [fill, line, inner] = isWhite ? [hex('#fffdf8'), hex('#3a3029'), hex('#6b5d4f')] : [hex('#453d37'), hex('#14110f'), hex('#d8ccb8')];
    for (const shape of PIECE_SHAPES[piece.type]) {
      // SVG paths are drawn downwards from the given point, which is the top left corner of the square.
      const base = { x: spot.x, y: spot.y + cell, scale: cell / 100 };
      if (shape.kind === 'body') page.drawSvgPath(shape.d, { ...base, color: fill, borderColor: line, borderWidth: 3.4 });
      else if (shape.kind === 'dot') page.drawSvgPath(shape.d, { ...base, color: isWhite ? line : inner });
      else page.drawSvgPath(shape.d, { ...base, borderColor: inner, borderWidth: 2.4 });
    }
  });

  if (marks.arrow) {
    const [from, to] = [place(marks.arrow.from), place(marks.arrow.to)];
    const [ax, ay, bx, by] = [from.x + cell / 2, from.y + cell / 2, to.x + cell / 2, to.y + cell / 2];
    const length = Math.hypot(bx - ax, by - ay);
    const [ux, uy] = [(bx - ax) / length, (by - ay) / length];
    const green = hex('#2f8f4e');
    const head = cell * 0.42;
    page.drawLine({ start: { x: ax + ux * cell * 0.3, y: ay + uy * cell * 0.3 }, end: { x: bx - ux * head, y: by - uy * head }, thickness: cell * 0.14, color: green, opacity: 0.85 });
    const [px, py] = [-uy * head * 0.55, ux * head * 0.55];
    const [nx, ny] = [bx - ux * head, by - uy * head];
    page.drawSvgPath(`M0 0L${nx + px - bx} ${by - (ny + py)}L${nx - px - bx} ${by - (ny - py)}Z`, { x: bx, y: by, color: green, opacity: 0.85 });
  }
  page.drawRectangle({ x, y: top - size, width: size, height: size, borderColor: SOFT, borderWidth: 0.7 });
  const files = orientation === 'w' ? 'abcdefgh' : 'hgfedcba';
  for (let i = 0; i < 8; i++) {
    page.drawText(files[i]!, { x: x + i * cell + cell / 2 - 1.6, y: top - size - 7.5, size: 6, font: fonts.text, color: FAINT });
    page.drawText(String(orientation === 'w' ? 8 - i : i + 1), { x: x - 7, y: top - i * cell - cell / 2 - 2, size: 6, font: fonts.text, color: FAINT });
  }
}

/** White's winning chances over the game: the dark part above the curve is Black's share. */
function drawGraph(writer: Writer, { verdicts }: ReviewedGame, evidence: GameEvidence, curve: number): void {
  const height = 86;
  writer.need(height + 26);
  const { page } = writer;
  const [left, top] = [PAGE.margin + 34, writer.y - 4];
  const width = WIDTH - 34;
  const count = Math.max(1, evidence.positions.length - 1);
  let last = 50;
  const values = evidence.positions.map((position) => (last = position?.lines[0] ? 100 * expectedPoints(position.lines[0].score, 'w', curve) : last));
  const spot = (ply: number, value: number) => ({ x: (ply / count) * width, y: height - (value / 100) * height });

  page.drawRectangle({ x: left, y: top - height, width, height, color: hex('#4a423b') });
  const path = values.map((value, ply) => `${ply === 0 ? 'M' : 'L'}${spot(ply, value).x.toFixed(2)} ${spot(ply, value).y.toFixed(2)}`).join('');
  page.drawSvgPath(`${path}L${width} ${height}L0 ${height}Z`, { x: left, y: top, color: hex('#f3ecdc') });
  page.drawLine({ start: { x: left, y: top - height / 2 }, end: { x: left + width, y: top - height / 2 }, thickness: 0.7, color: FAINT, dashArray: [4, 3] });
  for (const verdict of verdicts) {
    if (!verdict || !SYMBOL[verdict.kind] || verdict.kind === 'inaccuracy') continue;
    const { x, y } = spot(verdict.ply, values[verdict.ply] ?? 50);
    page.drawCircle({ x: left + x, y: top - y, size: 3.6, color: CLASS_INK[verdict.kind], borderColor: rgb(1, 1, 1), borderWidth: 1 });
  }
  writer.text('White', PAGE.margin, top - 7, 7.5, writer.fonts.text, FAINT);
  writer.text('Even', PAGE.margin, top - height / 2 - 2.5, 7.5, writer.fonts.text, FAINT);
  writer.text('Black', PAGE.margin, top - height, 7.5, writer.fonts.text, FAINT);
  const step = count > 160 ? 40 : count > 60 ? 20 : 10;
  for (let ply = 0; ply <= count; ply += step) writer.text(String(ply / 2), left + spot(ply, 0).x - 2, top - height - 10, 7.5, writer.fonts.text, FAINT);
  writer.y = top - height - 14;
}

function drawFigures(writer: Writer, { headers, stats }: ReviewedGame): void {
  if (!stats) return;
  const { fonts } = writer;
  const [first, second] = [PAGE.margin + WIDTH * 0.36, PAGE.margin + WIDTH * 0.52];
  const start = writer.y;
  // A name in a script the fonts do not have is replaced by the colour. The title shows it as a picture.
  const readable = (name: string | undefined, fallback: string) => (name && isReadable(name, fonts.bold) ? name : fallback);
  const names = { w: readable(headers.White, 'White'), b: readable(headers.Black, 'Black') };
  const short = (name: string) => (fonts.bold.widthOfTextAtSize(encodable(name, fonts.bold), 8.5) > 74 ? `${name.slice(0, 13)}…` : name);

  writer.right(short(names.w), first, start - 12, 8.5, fonts.bold);
  writer.right(short(names.b), second, start - 12, 8.5, fonts.bold);
  let y = start - 28;
  const row = (label: string, values: [string, string], bold = false) => {
    writer.text(label, PAGE.margin, y, 9, fonts.text, SOFT);
    writer.right(values[0], first, y, bold ? 11 : 9, bold ? fonts.bold : fonts.text);
    writer.right(values[1], second, y, bold ? 11 : 9, bold ? fonts.bold : fonts.text);
    y -= 14;
  };
  const both = (read: (side: SideStats) => string): [string, string] => [read(stats.w), read(stats.b)];
  row('Accuracy', both((side) => side.accuracy?.toFixed(1) ?? '-'), true);
  row('Average centipawn loss', both((side) => side.averageLoss?.toFixed(0) ?? '-'));
  const performance = both((side) => {
    const estimate = estimatePerformance(side);
    return estimate ? `about ${estimate.rating}` : '-';
  });
  row('Performance estimate*', performance);
  const range = both((side) => {
    const estimate = estimatePerformance(side);
    return estimate ? `${estimate.low}-${estimate.high}` : '';
  });
  writer.right(range[0], first, y + 4, 7, fonts.text, FAINT);
  writer.right(range[1], second, y + 4, 7, fonts.text, FAINT);
  y -= 8;
  for (const phase of PHASES) row(`${phase[0]!.toUpperCase()}${phase.slice(1)} accuracy`, both((side) => side.phases[phase].accuracy?.toFixed(1) ?? '-'));
  const leftEnd = y;

  // Class counts beside it.
  const [nameX, whiteX, blackX] = [PAGE.margin + WIDTH * 0.62, PAGE.margin + WIDTH * 0.89, PAGE.margin + WIDTH];
  writer.right('White', whiteX, start - 12, 8.5, fonts.bold);
  writer.right('Black', blackX, start - 12, 8.5, fonts.bold);
  y = start - 27;
  for (const kind of MOVE_CLASSES) {
    writer.page.drawCircle({ x: nameX + 3, y: y + 3, size: 3, color: CLASS_INK[kind] });
    writer.text(CLASS_NAME[kind], nameX + 11, y, 9, fonts.text, SOFT);
    for (const [side, x] of [['w', whiteX], ['b', blackX]] as const) {
      const value = stats[side].counts[kind];
      writer.right(String(value), x, y, 9, value > 0 ? fonts.bold : fonts.text, value > 0 ? INK : FAINT);
    }
    y -= 11.6;
  }
  writer.y = Math.min(leftEnd, y) + 2;
}

function drawMoments(writer: Writer, game: ReviewedGame, options: PdfOptions): void {
  const moments = keyMoments(game.verdicts, options.moments);
  if (moments.length === 0) return;
  writer.heading('Key moments');
  const { fonts } = writer;
  const size = 148;
  for (const verdict of moments) {
    writer.need(size + 22);
    const top = writer.y;
    const isError = ERROR_CLASSES.has(verdict.kind);
    // Errors are shown before the move, with an arrow for what should have been played.
    const best = applyMove(verdict.move.before, verdict.bestMove);
    drawDiagram(writer.page, fonts, isError ? verdict.move.before : verdict.move.after, options.orientation, PAGE.margin + 8, top, size, {
      squares: [verdict.move.from, verdict.move.to],
      color: CLASS_INK[verdict.kind],
      arrow: isError && best ? { from: best.from, to: best.to } : null,
    });
    const x = PAGE.margin + size + 28;
    const width = WIDTH - size - 28;
    const { headline, details } = game.explain(verdict);
    let y = top - 11;
    writer.page.drawCircle({ x: x + 4, y: y + 4, size: 4, color: CLASS_INK[verdict.kind] });
    const used = writer.text(`${moveText(verdict.move)}${SYMBOL[verdict.kind] ?? ''}`, x + 14, y, 12, fonts.bold);
    writer.text(CLASS_NAME[verdict.kind], x + 20 + used, y, 10, fonts.text, SOFT);
    writer.right(`${formatScore(verdict.scoreBefore)} > ${formatScore(verdict.scoreAfter)}`, PAGE.margin + WIDTH, y, 9, fonts.text, SOFT);
    y -= 19;
    for (const [index, paragraph] of [headline, ...details].entries()) {
      for (const line of wrap(encodable(paragraph, fonts.serif), fonts.serif, 10.5, width)) {
        if (y < top - size + 4) break;
        writer.text(line, x, y, 10.5, fonts.serif, index === 0 ? INK : SOFT);
        y -= 13.5;
      }
      y -= 3;
    }
    if (isError) writer.text('Diagram: the position before the move, with the better move marked.', x, top - size + 1, 7, fonts.text, FAINT);
    writer.y = top - size - 22;
  }
}

interface Run {
  text: string;
  font: PDFFont;
  color: RGB;
}

/** The moves as running text in book style: the game in bold, comments on notable moves in between. */
function drawMoves(writer: Writer, game: ReviewedGame): void {
  writer.heading('The game');
  const { fonts } = writer;
  const size = 10;
  const leading = 14;
  const runs: Run[] = [];
  let needsNumber = true;
  for (const node of gameNodes(game.tree).slice(1)) {
    const move = node.move!;
    const verdict: MoveVerdict | null = game.verdicts[node.ply - 1] ?? null;
    const number = move.color === 'w' ? `${moveNumber(move.before)}.` : needsNumber ? `${moveNumber(move.before)}...` : '';
    const symbol = verdict ? (SYMBOL[verdict.kind] ?? '') : '';
    runs.push({ text: `${number}${move.san}${symbol}`, font: fonts.serifBold, color: symbol && verdict ? CLASS_INK[verdict.kind] : INK });
    needsNumber = false;
    if (verdict && symbol) {
      const { headline, details } = game.explain(verdict);
      const comment = [headline, ...(ERROR_CLASSES.has(verdict.kind) ? details.slice(-1) : details.slice(0, 1))].join(' ');
      runs.push(...encodable(`(${formatScore(verdict.scoreAfter)}) ${comment}`, fonts.serif).split(' ').map((text) => ({ text, font: fonts.serif, color: SOFT })));
      needsNumber = true;
    }
  }
  if (game.result !== '*') runs.push({ text: game.result, font: fonts.serifBold, color: INK });

  writer.y -= 4;
  let x = PAGE.margin;
  for (const run of runs) {
    const text = encodable(run.text, run.font);
    const width = run.font.widthOfTextAtSize(text, size);
    if (x > PAGE.margin && x + width > PAGE.margin + WIDTH) {
      x = PAGE.margin;
      writer.y -= leading;
      writer.need(leading);
    }
    writer.page.drawText(text, { x, y: writer.y, size, font: run.font, color: run.color });
    x += width + 3.2;
  }
  writer.y -= leading;
}

/** A printable report: figures, graph, key moments with diagrams, and the annotated game. */
export async function reviewPdf(game: ReviewedGame, options: PdfOptions): Promise<Uint8Array> {
  const document = await PDFDocument.create();
  const [text, bold, serif, serifBold] = await Promise.all([
    document.embedFont(StandardFonts.Helvetica),
    document.embedFont(StandardFonts.HelveticaBold),
    document.embedFont(StandardFonts.TimesRoman),
    document.embedFont(StandardFonts.TimesRomanBold),
  ]);
  const writer = new Writer(document, { text, bold, serif, serifBold });
  const { headers } = game;
  const title = `${headers.White || 'White'} - ${headers.Black || 'Black'}`;
  document.setTitle(encodable(title, serifBold));
  document.setCreator('Chess Review Studio');

  // Names in other scripts are drawn as pictures, so that they stay readable.
  writer.y -= 18;
  const picture = isReadable(title, serifBold) ? null : await options.rasterize?.(title, 20, true);
  if (picture) {
    const image: PDFImage = await document.embedPng(picture.png);
    writer.page.drawImage(image, { x: PAGE.margin, y: writer.y - 5, width: picture.width, height: picture.height });
  } else {
    const size = serifBold.widthOfTextAtSize(encodable(title, serifBold), 20) > WIDTH ? 14 : 20;
    writer.text(title, PAGE.margin, writer.y, size, serifBold);
  }
  writer.y -= 17;
  const known = (value: string | undefined) => (value && !/^[?.\s]*$/.test(value) ? value : '');
  const facts = [known(headers.Event), known(headers.Site), known(headers.Date)?.replace(/\.\?\?/g, ''), game.result === '*' ? '' : game.result].filter(Boolean).join('   ');
  if (facts) writer.text(facts, PAGE.margin, writer.y, 9.5, text, SOFT);
  if (game.opening) {
    writer.y -= 14;
    writer.text(`${game.opening.eco} ${game.opening.name}`, PAGE.margin, writer.y, 9.5, text, SOFT);
  }
  writer.y -= 12;
  writer.rule();
  writer.y -= 4;

  drawFigures(writer, game);
  if (options.evidence && game.stats) drawGraph(writer, game, options.evidence, options.curve);
  drawMoments(writer, game, options);
  drawMoves(writer, game);

  const notes = [
    game.analysedBy ? `Analysed by ${game.analysedBy}. Evaluations are from White's side, in pawns.` : 'This game has not been reviewed.',
    game.stats ? '* The performance estimate compares the moves of this one game with typical games. It is not a rating; the range below it covers two out of three players.' : '',
  ].filter(Boolean);
  const pages = document.getPages();
  pages.forEach((page, index) => {
    if (index === pages.length - 1) notes.toReversed().forEach((note, line) => page.drawText(encodable(note, text), { x: PAGE.margin, y: 40 + line * 9, size: 6.8, font: text, color: FAINT }));
    const label = `${index + 1} / ${pages.length}`;
    page.drawText(label, { x: PAGE.width - PAGE.margin - text.widthOfTextAtSize(label, 8), y: 28, size: 8, font: text, color: FAINT });
    page.drawText('Chess Review Studio', { x: PAGE.margin, y: 28, size: 8, font: text, color: FAINT });
  });
  return document.save();
}
