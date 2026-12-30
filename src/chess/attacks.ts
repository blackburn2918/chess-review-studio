import { fileOf, indexSquare, PIECE_VALUE, rankOf, squareIndex, type BoardArray } from './board';
import { opposite, type Color, type Piece, type PieceSymbol, type Square } from './position';

/**
 * Attack geometry on a plain board array. chess.js answers which moves are legal; these functions answer
 * questions about positions that never occur in the game, such as the middle of an exchange.
 */

type Board = (Piece | null)[];
type Direction = readonly [file: number, rank: number];

const DIAGONALS: readonly Direction[] = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
const STRAIGHTS: readonly Direction[] = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const KNIGHT_JUMPS: readonly Direction[] = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];

const step = (index: number, [file, rank]: Direction): number | null => {
  const square = indexSquare(index);
  const f = fileOf(square) + file;
  const r = rankOf(square) + rank;
  return f < 0 || f > 7 || r < 0 || r > 7 ? null : (7 - r) * 8 + f;
};

const table = <T>(build: (index: number) => T): T[] => Array.from({ length: 64 }, (_, index) => build(index));
const jumps = (moves: readonly Direction[]) => table((index) => moves.flatMap((move) => step(index, move) ?? []));
const rays = (directions: readonly Direction[]) =>
  table((index) =>
    directions.map((direction) => {
      const ray: number[] = [];
      for (let next = step(index, direction); next !== null; next = step(next, direction)) ray.push(next);
      return ray;
    }),
  );

const KNIGHT = jumps(KNIGHT_JUMPS);
const KING = jumps([...DIAGONALS, ...STRAIGHTS]);
const PAWN: Record<Color, number[][]> = { w: jumps([[-1, 1], [1, 1]]), b: jumps([[-1, -1], [1, -1]]) };
const DIAGONAL_RAYS = rays(DIAGONALS);
const STRAIGHT_RAYS = rays(STRAIGHTS);

const raysOf = (type: PieceSymbol, index: number): number[][] => {
  if (type === 'b') return DIAGONAL_RAYS[index]!;
  if (type === 'r') return STRAIGHT_RAYS[index]!;
  return type === 'q' ? [...DIAGONAL_RAYS[index]!, ...STRAIGHT_RAYS[index]!] : [];
};

/** Squares that the piece on `index` attacks or defends. */
export function attacksFrom(board: BoardArray, index: number): number[] {
  const piece = board[index];
  if (!piece) return [];
  if (piece.type === 'p') return PAWN[piece.color][index]!;
  if (piece.type === 'n') return KNIGHT[index]!;
  if (piece.type === 'k') return KING[index]!;
  const reached: number[] = [];
  for (const ray of raysOf(piece.type, index)) {
    for (const target of ray) {
      reached.push(target);
      if (board[target]) break;
    }
  }
  return reached;
}

/** Pieces of `color` that attack or defend a square. */
export function attackersOf(board: BoardArray, target: number, color: Color): number[] {
  const found: number[] = [];
  const isPiece = (index: number, types: string) => {
    const piece = board[index];
    return piece?.color === color && types.includes(piece.type);
  };
  for (const index of PAWN[opposite(color)][target]!) if (isPiece(index, 'p')) found.push(index);
  for (const index of KNIGHT[target]!) if (isPiece(index, 'n')) found.push(index);
  for (const index of KING[target]!) if (isPiece(index, 'k')) found.push(index);
  const scan = (lines: number[][], types: string) => {
    for (const ray of lines) {
      const first = ray.find((index) => board[index]);
      if (first !== undefined && isPiece(first, types)) found.push(first);
    }
  };
  scan(DIAGONAL_RAYS[target]!, 'bq');
  scan(STRAIGHT_RAYS[target]!, 'rq');
  return found;
}

export const kingIndex = (board: BoardArray, color: Color): number => board.findIndex((piece) => piece?.type === 'k' && piece.color === color);

export function isInCheck(board: BoardArray, color: Color): boolean {
  const king = kingIndex(board, color);
  return king >= 0 && attackersOf(board, king, opposite(color)).length > 0;
}

/** The board after a plain move or capture. Does not handle castling or en passant. */
function moved(board: BoardArray, from: number, to: number): Board {
  const next = [...board];
  next[to] = next[from] ?? null;
  next[from] = null;
  return next;
}

/** The cheapest piece that may legally take on `target`. Pinned pieces and unsafe king captures do not count. */
function cheapestCapturer(board: BoardArray, target: number, color: Color): number | null {
  const candidates = attackersOf(board, target, color).sort((a, b) => rankValue(board[a]!.type) - rankValue(board[b]!.type));
  return candidates.find((from) => !isInCheck(moved(board, from, target), color)) ?? null;
}

const rankValue = (type: PieceSymbol) => (type === 'k' ? 100 : PIECE_VALUE[type]);

export interface Exchange {
  /** What the side that starts the exchange wins, in pawns. Negative when the capture loses material. */
  value: number;
  /** The pieces taken, in order: first by the side that starts, then alternately. */
  taken: PieceSymbol[];
}

/** The best way to go on for the side that may recapture on `target`, including not recapturing at all. */
function recapture(board: BoardArray, target: number, color: Color): Exchange {
  const from = cheapestCapturer(board, target, color);
  const victim = board[target];
  if (from === null || !victim) return { value: 0, taken: [] };
  const reply = recapture(moved(board, from, target), target, opposite(color));
  const value = PIECE_VALUE[victim.type] - reply.value;
  return value > 0 ? { value, taken: [victim.type, ...reply.taken] } : { value: 0, taken: [] };
}

/**
 * Static exchange evaluation: `from` takes on `to`, then both sides keep trading on that square for as long
 * as it pays.
 */
export function exchange(board: BoardArray, from: number, to: number): Exchange {
  const attacker = board[from];
  if (!attacker) return { value: 0, taken: [] };
  const victim = board[to];
  const reply = recapture(moved(board, from, to), to, opposite(attacker.color));
  return { value: (victim ? PIECE_VALUE[victim.type] : 0) - reply.value, taken: [...(victim ? [victim.type] : []), ...reply.taken] };
}

export const exchangeValue = (board: BoardArray, from: number, to: number): number => exchange(board, from, to).value;

export interface Capture {
  from: Square;
  to: Square;
  attacker: PieceSymbol;
  victim: PieceSymbol;
  /** Net gain in pawns after the best recaptures on that square. */
  value: number;
  /** See `Exchange.taken`. */
  taken: PieceSymbol[];
}

/** Legal captures of `color`, most profitable first. En passant is left out. */
export function capturesFor(board: BoardArray, color: Color): Capture[] {
  const captures: Capture[] = [];
  board.forEach((victim, to) => {
    if (!victim || victim.color === color || victim.type === 'k') return;
    for (const from of attackersOf(board, to, color)) {
      if (isInCheck(moved(board, from, to), color)) continue;
      captures.push({
        from: indexSquare(from),
        to: indexSquare(to),
        attacker: board[from]!.type,
        victim: victim.type,
        ...exchange(board, from, to),
      });
    }
  });
  return captures.sort((a, b) => b.value - a.value || PIECE_VALUE[b.victim] - PIECE_VALUE[a.victim]);
}

/** Whether a piece can be taken with profit where it stands. */
export function isHanging(board: BoardArray, square: Square): boolean {
  const index = squareIndex(square);
  const piece = board[index];
  if (!piece) return false;
  return attackersOf(board, index, opposite(piece.color)).some(
    (from) => !isInCheck(moved(board, from, index), opposite(piece.color)) && exchangeValue(board, from, index) > 0,
  );
}

/** Squares strictly between two squares on one line, or null when they do not share a line. */
export function between(a: number, b: number): number[] | null {
  for (const ray of [...DIAGONAL_RAYS[a]!, ...STRAIGHT_RAYS[a]!]) {
    const end = ray.indexOf(b);
    if (end >= 0) return ray.slice(0, end);
  }
  return null;
}

/** Follows a line from a sliding piece through the first piece it meets, to the second one. */
export function xrayTargets(board: BoardArray, index: number): { front: number; behind: number }[] {
  const piece = board[index];
  if (!piece) return [];
  return raysOf(piece.type, index).flatMap((ray) => {
    const [front, behind] = ray.filter((target) => board[target]);
    return front !== undefined && behind !== undefined ? [{ front, behind }] : [];
  });
}

