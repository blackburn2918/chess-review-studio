import { fileOf, rankOf } from '@/chess/board';
import type { Color, Square } from '@/chess/position';

export interface Cell {
  col: number;
  row: number;
}

/** Column and row (0-7, from the top left) where a square is drawn. */
export function cellOf(square: Square, orientation: Color): Cell {
  const file = fileOf(square);
  const rank = rankOf(square);
  return orientation === 'w' ? { col: file, row: 7 - rank } : { col: 7 - file, row: rank };
}

export function squareAt(col: number, row: number, orientation: Color): Square | null {
  if (col < 0 || col > 7 || row < 0 || row > 7) return null;
  const file = orientation === 'w' ? col : 7 - col;
  const rank = orientation === 'w' ? 8 - row : row + 1;
  return (String.fromCharCode(97 + file) + String(rank)) as Square;
}

/** Percent-based position, so the board can change size without re-rendering its pieces. */
export function cellTransform(square: Square, orientation: Color): string {
  const { col, row } = cellOf(square, orientation);
  return `translate(${col * 100}%, ${row * 100}%)`;
}

const UNIT = 100;
const centre = (square: Square, orientation: Color) => {
  const { col, row } = cellOf(square, orientation);
  return { x: (col + 0.5) * UNIT, y: (row + 0.5) * UNIT };
};

const point = (x: number, y: number) => `${Math.round(x * 10) / 10} ${Math.round(y * 10) / 10}`;

/**
 * Outline of an arrow on an 800 x 800 board. Knight moves bend at the corner, the way the piece travels.
 */
export function arrowPath(from: Square, to: Square, orientation: Color, halfWidth = 8.5): string {
  const a = centre(from, orientation);
  const b = centre(to, orientation);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const headLength = halfWidth * 4;
  const headHalf = halfWidth * 2.7;
  const gap = 0.32 * UNIT;

  const isKnightMove = Math.abs(dx * dy) === 2 * UNIT * UNIT;
  if (isKnightMove) {
    const longFirst = Math.abs(dx) > Math.abs(dy);
    const d1 = longFirst ? { x: Math.sign(dx), y: 0 } : { x: 0, y: Math.sign(dy) };
    const d2 = longFirst ? { x: 0, y: Math.sign(dy) } : { x: Math.sign(dx), y: 0 };
    const corner = longFirst ? { x: b.x, y: a.y } : { x: a.x, y: b.y };
    const n1 = { x: d1.y, y: -d1.x };
    const n2 = { x: d2.y, y: -d2.x };
    const start = { x: a.x + d1.x * gap, y: a.y + d1.y * gap };
    const neck = { x: b.x - d2.x * headLength, y: b.y - d2.y * headLength };
    const bend = { x: (n1.x + n2.x) * halfWidth, y: (n1.y + n2.y) * halfWidth };
    return `M${[
      point(start.x + n1.x * halfWidth, start.y + n1.y * halfWidth),
      point(corner.x + bend.x, corner.y + bend.y),
      point(neck.x + n2.x * halfWidth, neck.y + n2.y * halfWidth),
      point(neck.x + n2.x * headHalf, neck.y + n2.y * headHalf),
      point(b.x, b.y),
      point(neck.x - n2.x * headHalf, neck.y - n2.y * headHalf),
      point(neck.x - n2.x * halfWidth, neck.y - n2.y * halfWidth),
      point(corner.x - bend.x, corner.y - bend.y),
      point(start.x - n1.x * halfWidth, start.y - n1.y * halfWidth),
    ].join('L')}Z`;
  }

  const length = Math.hypot(dx, dy);
  if (length === 0) return '';
  const u = { x: dx / length, y: dy / length };
  const n = { x: u.y, y: -u.x };
  const start = { x: a.x + u.x * gap, y: a.y + u.y * gap };
  const neck = { x: b.x - u.x * headLength, y: b.y - u.y * headLength };
  return `M${[
    point(start.x + n.x * halfWidth, start.y + n.y * halfWidth),
    point(neck.x + n.x * halfWidth, neck.y + n.y * halfWidth),
    point(neck.x + n.x * headHalf, neck.y + n.y * headHalf),
    point(b.x, b.y),
    point(neck.x - n.x * headHalf, neck.y - n.y * headHalf),
    point(neck.x - n.x * halfWidth, neck.y - n.y * halfWidth),
    point(start.x - n.x * halfWidth, start.y - n.y * halfWidth),
  ].join('L')}Z`;
}
