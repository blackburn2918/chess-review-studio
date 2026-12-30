import { fileOf, indexSquare, parseBoard, rankOf, type BoardArray } from './board';

export type Phase = 'opening' | 'middlegame' | 'endgame';
export const PHASES: readonly Phase[] = ['opening', 'middlegame', 'endgame'];

export interface PhaseBounds {
  /** Ply of the first middlegame position, or null when the game never got that far. */
  middlegame: number | null;
  endgame: number | null;
}

/**
 * Where the opening and the middlegame end. This is Lichess's rule (`Divider` in lichess-org/scalachess, MIT
 * licence): the middlegame begins when pieces have been traded, when the back ranks have emptied, or when
 * the two sides are entangled; the endgame begins with six or fewer pieces besides kings and pawns.
 */
export function dividePhases(fens: readonly string[]): PhaseBounds {
  const boards = fens.map(parseBoard);
  const middlegame = boards.findIndex((board) => pieceCount(board) <= 10 || hasSparseBackRank(board) || mixedness(board) > 150);
  if (middlegame < 0) return { middlegame: null, endgame: null };
  const endgame = boards.findIndex((board) => pieceCount(board) <= 6);
  if (endgame < 0) return { middlegame, endgame: null };
  return { middlegame: middlegame < endgame ? middlegame : null, endgame };
}

/** The phase in which a move was made, given the ply of the position before it. */
export function phaseAt({ middlegame, endgame }: PhaseBounds, plyBefore: number): Phase {
  if (endgame !== null && plyBefore >= endgame) return 'endgame';
  return middlegame !== null && plyBefore >= middlegame ? 'middlegame' : 'opening';
}

const pieceCount = (board: BoardArray) => board.filter((piece) => piece && piece.type !== 'k' && piece.type !== 'p').length;

function hasSparseBackRank(board: BoardArray): boolean {
  const onRank = (color: 'w' | 'b', rank: number) => board.filter((piece, index) => piece?.color === color && rankOf(indexSquare(index)) === rank).length;
  return onRank('w', 0) < 4 || onRank('b', 7) < 4;
}

/** How much the pieces are interlocked, summed over all 2 x 2 blocks of the board. */
function mixedness(board: BoardArray): number {
  const count: Record<'w' | 'b', number[][]> = { w: grid(), b: grid() };
  board.forEach((piece, index) => {
    if (!piece) return;
    const square = indexSquare(index);
    count[piece.color][rankOf(square)]![fileOf(square)] = 1;
  });
  let total = 0;
  for (let rank = 0; rank < 7; rank++) {
    for (let file = 0; file < 7; file++) {
      const inBlock = (color: 'w' | 'b') => [0, 1].reduce((sum, r) => sum + count[color][rank + r]![file]! + count[color][rank + r]![file + 1]!, 0);
      total += blockScore(rank + 1, inBlock('w'), inBlock('b'));
    }
  }
  return total;
}

const grid = () => Array.from({ length: 8 }, () => Array<number>(8).fill(0));

/** Weight of a block at height `y` (1-7) with this many white and black pieces in it. */
function blockScore(y: number, white: number, black: number): number {
  switch (white * 10 + black) {
    case 1: return 1 + y;
    case 2: return y < 6 ? 2 + (6 - y) : 0;
    case 3: case 4: return y < 7 ? 3 + (7 - y) : 0;
    case 10: return 1 + (8 - y);
    case 11: return 5 + Math.abs(4 - y);
    case 12: return 4 + (7 - y);
    case 13: return 5 + (7 - y);
    case 20: return y > 2 ? 2 + (y - 2) : 0;
    case 21: return 4 + (y - 1);
    case 22: return 7;
    case 30: case 40: return y > 1 ? 3 + (y - 1) : 0;
    case 31: return 5 + (y - 1);
    default: return 0;
  }
}
