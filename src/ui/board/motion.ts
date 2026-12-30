import { fileOf, indexSquare, parseBoard, rankOf } from '@/chess/board';
import type { Color, Piece, Square } from '@/chess/position';

/** A piece on screen. The id stays the same while the piece travels, which is what makes it slide. */
export interface BoardPiece {
  id: number;
  piece: Piece;
  square: Square;
}

export interface Frame {
  fen: string;
  orientation: Color;
  pieces: BoardPiece[];
  /** Captured pieces that are still fading out. */
  leaving: BoardPiece[];
  /** Ids that changed square in this frame; they are drawn above the others while they slide. */
  moved: ReadonlySet<number>;
  /** Ids that were not on the board in the previous frame; they fade in. */
  entered: ReadonlySet<number>;
  /** Square a piece was just dropped on by hand. It settles there instead of sliding from its old square. */
  settled: Square | null;
  nextId: number;
}

const samePiece = (a: Piece, b: Piece) => a.type === b.type && a.color === b.color;
const distance = (a: Square, b: Square) => Math.max(Math.abs(fileOf(a) - fileOf(b)), Math.abs(rankOf(a) - rankOf(b)));

function readPieces(fen: string): { piece: Piece; square: Square }[] {
  return parseBoard(fen).flatMap((piece, index) => (piece ? [{ piece, square: indexSquare(index) }] : []));
}

export function firstFrame(fen: string, orientation: Color): Frame {
  const pieces = readPieces(fen).map((entry, id) => ({ id, ...entry }));
  return { fen, orientation, pieces, leaving: [], moved: new Set(), entered: new Set(), settled: null, nextId: pieces.length };
}

/** True when one square is where a pawn promotes from and the other is where it lands. */
function isPromotionStep(pawn: BoardPiece | { piece: Piece; square: Square }, other: { piece: Piece; square: Square }): boolean {
  if (pawn.piece.type !== 'p' || pawn.piece.color !== other.piece.color) return false;
  if (other.piece.type === 'p' || other.piece.type === 'k') return false;
  const [fromRank, toRank] = pawn.piece.color === 'w' ? [6, 7] : [1, 0];
  return rankOf(pawn.square) === fromRank && rankOf(other.square) === toRank && Math.abs(fileOf(pawn.square) - fileOf(other.square)) <= 1;
}

/**
 * Works out which piece went where between two positions. It needs no knowledge of the move, so it handles
 * steps forward and back, castling, promotion, and jumps across many moves in the same way.
 */
export function nextFrame(previous: Frame, fen: string, orientation: Color): Frame {
  const oldPieces = new Map(previous.pieces.map((entry) => [entry.square, entry]));
  const waiting: { piece: Piece; square: Square }[] = [];
  const pieces: BoardPiece[] = [];
  const moved = new Set<number>();
  const entered = new Set<number>();
  let { nextId } = previous;

  for (const entry of readPieces(fen)) {
    const old = oldPieces.get(entry.square);
    if (old && samePiece(old.piece, entry.piece)) {
      pieces.push({ ...old, piece: entry.piece });
      oldPieces.delete(entry.square);
    } else {
      waiting.push(entry);
    }
  }

  const claim = (matches: (old: BoardPiece, target: { piece: Piece; square: Square }) => boolean) => {
    for (let i = 0; i < waiting.length; ) {
      const target = waiting[i]!;
      let best: BoardPiece | null = null;
      for (const old of oldPieces.values()) {
        if (matches(old, target) && (!best || distance(old.square, target.square) < distance(best.square, target.square))) best = old;
      }
      if (best) {
        pieces.push({ id: best.id, ...target });
        moved.add(best.id);
        oldPieces.delete(best.square);
        waiting.splice(i, 1);
      } else {
        i++;
      }
    }
  };
  claim((old, target) => samePiece(old.piece, target.piece));
  claim((old, target) => isPromotionStep(old, target) || isPromotionStep(target, old));

  for (const target of waiting) {
    pieces.push({ id: nextId, ...target });
    entered.add(nextId);
    nextId++;
  }

  // Keep a stable DOM order: React would otherwise move nodes, which cancels running transitions.
  pieces.sort((a, b) => a.id - b.id);
  return { fen, orientation, pieces, leaving: [...oldPieces.values()], moved, entered, settled: null, nextId };
}
