import type { Color, Piece, PieceSymbol, Square } from './position';

/** 64 squares, index 0 is a8 and index 63 is h1: the order in which FEN writes them. */
export type BoardArray = readonly (Piece | null)[];

export const squareIndex = (square: Square): number => (8 - Number(square[1])) * 8 + (square.charCodeAt(0) - 97);
export const indexSquare = (index: number): Square =>
  (String.fromCharCode(97 + (index % 8)) + String(8 - Math.floor(index / 8))) as Square;

/** File 0-7 from a to h. */
export const fileOf = (square: Square): number => square.charCodeAt(0) - 97;
/** Rank 0-7 from the first rank to the eighth. */
export const rankOf = (square: Square): number => Number(square[1]) - 1;

export const isDarkSquare = (square: Square): boolean => (fileOf(square) + rankOf(square)) % 2 === 0;

export function parseBoard(fen: string): BoardArray {
  const board: (Piece | null)[] = [];
  for (const char of fen.split(' ', 1)[0]!) {
    if (char === '/') continue;
    if (char >= '1' && char <= '8') {
      for (let i = 0; i < Number(char); i++) board.push(null);
    } else {
      const type = char.toLowerCase() as PieceSymbol;
      const color: Color = char === type ? 'b' : 'w';
      board.push({ color, type });
    }
  }
  return board;
}

/** Conventional piece values in pawns. The king is priceless, so it never counts as material. */
export const PIECE_VALUE: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

export const PIECE_NAME: Record<PieceSymbol, string> = {
  p: 'pawn',
  n: 'knight',
  b: 'bishop',
  r: 'rook',
  q: 'queen',
  k: 'king',
};

export function materialOf(board: BoardArray, color: Color): number {
  let total = 0;
  for (const piece of board) if (piece?.color === color) total += PIECE_VALUE[piece.type];
  return total;
}

/** White's material minus Black's, in pawns. */
export const materialBalance = (board: BoardArray): number => materialOf(board, 'w') - materialOf(board, 'b');

const STARTING_COUNT: Record<PieceSymbol, number> = { p: 8, n: 2, b: 2, r: 2, q: 1, k: 1 };
const CAPTURE_ORDER: PieceSymbol[] = ['q', 'r', 'b', 'n', 'p'];

/**
 * Pieces each side has taken, worked out from what is left on the board. Extra pieces from promotions
 * are matched against missing pawns, so a promoted queen does not look like a captured pawn.
 */
export function capturedPieces(board: BoardArray): Record<Color, PieceSymbol[]> {
  const missing = (color: Color): PieceSymbol[] => {
    const count = { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 };
    for (const piece of board) if (piece?.color === color) count[piece.type]++;
    let promoted = 0;
    for (const type of ['n', 'b', 'r', 'q'] as const) promoted += Math.max(0, count[type] - STARTING_COUNT[type]);
    const lost: PieceSymbol[] = [];
    for (const type of CAPTURE_ORDER) {
      const gone = STARTING_COUNT[type] - count[type] - (type === 'p' ? promoted : 0);
      for (let i = 0; i < gone; i++) lost.push(type);
    }
    return lost;
  };
  return { w: missing('b'), b: missing('w') };
}
