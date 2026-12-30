import type { PieceSymbol } from '@/chess/position';

/**
 * The app's own piece set, drawn on a 100 x 100 grid. The shapes are plain data so that the board and the
 * PDF export draw exactly the same pieces.
 *
 * `body` shapes are filled and outlined. `detail` strokes are thin inner lines. `dot` shapes are filled
 * with the detail colour.
 */
export interface PieceShape {
  kind: 'body' | 'detail' | 'dot';
  d: string;
}

const circle = (cx: number, cy: number, r: number) => `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
const collar = (y: number, halfWidth: number) =>
  `M${50 - halfWidth} ${y}H${50 + halfWidth}a3.2 3.2 0 0 1 0 6.4H${50 - halfWidth}a3.2 3.2 0 0 1 0 -6.4Z`;

const BASE = 'M27 88.5a3 3 0 0 1-3-3v-1.2c0-5 4.2-8.3 9.2-8.3h33.6c5 0 9.2 3.3 9.2 8.3v1.2a3 3 0 0 1-3 3Z';
const BASE_LINE = 'M31.5 81.5H68.5';

const body = (d: string): PieceShape => ({ kind: 'body', d });
const detail = (d: string): PieceShape => ({ kind: 'detail', d });
const dot = (d: string): PieceShape => ({ kind: 'dot', d });

export const PIECE_SHAPES: Record<PieceSymbol, readonly PieceShape[]> = {
  p: [
    body('M43.5 48C43.5 60 38.5 68 33.5 76H66.5C61.5 68 56.5 60 56.5 48Z'),
    body(BASE),
    detail(BASE_LINE),
    body(collar(45, 11.5)),
    body(circle(50, 31.5, 13.8)),
  ],
  r: [
    body('M37.5 41C37.5 56 35.5 67 31.5 76H68.5C64.5 67 62.5 56 62.5 41Z'),
    body(BASE),
    detail(BASE_LINE),
    body(
      'M27.5 20a2.2 2.2 0 0 1 2.2-2.2h7a2.2 2.2 0 0 1 2.2 2.2v4.6h6V20a2.2 2.2 0 0 1 2.2-2.2h5.8a2.2 2.2 0 0 1 2.2 2.2v4.6h6V20a2.2 2.2 0 0 1 2.2-2.2h7a2.2 2.2 0 0 1 2.2 2.2v12.6c0 5-4 9.4-9 9.4h-27c-5 0-9-4.400-9-9.4Z',
    ),
    detail('M34 33.200H66'),
  ],
  n: [
    body(
      'M33 76C33 66.500 40 61.500 45.500 54.500C41 57 37 57.500 34 60C31.200 62.800 27 62.600 24.400 60C21.200 56.700 21.700 53 24.200 49.500C27.700 44.500 31.200 40 32.700 34C33.900 29 36.700 25 40.700 22L41.700 12.800C45.300 14.300 48 16.800 50 19.800C63.500 22 72.500 33.500 73.300 50C73.800 60 71.500 69 68.500 76Z',
    ),
    body(BASE),
    detail(BASE_LINE),
    detail('M50 20.500C60.500 27.500 65.500 40.500 64.500 57.500'),
    detail('M25.500 59C28 59 29.600 58 31 56.200'),
    dot(circle(40.8, 34.6, 2.7)),
    dot(circle(27.6, 52.4, 1.6)),
  ],
  b: [
    body('M43.500 55C43 64 38.500 71 33.500 76H66.500C61.500 71 57 64 56.500 55Z'),
    body(BASE),
    detail(BASE_LINE),
    body('M50 16.500C58.500 23 65.800 32.500 65.800 41.500C65.800 47 62 50.500 57.500 52H42.500C38 50.500 34.200 47 34.200 41.500C34.200 32.500 41.500 23 50 16.500Z'),
    detail('M56.800 26.500L48.500 37.500'),
    body(collar(51, 13)),
    body(circle(50, 12.8, 4.8)),
  ],
  q: [
    body('M38.500 55C38.500 64 36 70.500 31.500 76H68.500C64 70.500 61.500 64 61.500 55Z'),
    body(BASE),
    detail(BASE_LINE),
    body('M36.500 50.500L24.500 26.500L37 37L37.800 19.500L46 35L50 16L54 35L62.200 19.500L63 37L75.500 26.500L63.500 50.500Z'),
    body(collar(49.5, 15)),
    body(circle(23.2, 23.4, 4.2)),
    body(circle(37.6, 16.2, 4.2)),
    body(circle(50, 12.6, 4.6)),
    body(circle(62.4, 16.2, 4.2)),
    body(circle(76.8, 23.4, 4.2)),
  ],
  k: [
    body('M38.500 55C38.500 64 36 70.500 31.500 76H68.500C64 70.500 61.500 64 61.500 55Z'),
    body(BASE),
    detail(BASE_LINE),
    body('M46.800 5.500h6.400v5.200h5.400v6h-5.400v8h-6.400v-8h-5.400v-6h5.400Z'),
    body('M36.500 50.500C33.500 43 27.500 36.500 28.500 29.800C29.300 24.300 36 22 50 22C64 22 70.700 24.300 71.500 29.800C72.500 36.500 66.500 43 63.500 50.500Z'),
    detail('M38 43.500C36 38.500 34 34.500 35.500 31.500C37 28.800 45 29.500 50 38C55 29.500 63 28.800 64.500 31.500C66 34.500 64 38.500 62 43.500'),
    body(collar(49.5, 15)),
  ],
};
