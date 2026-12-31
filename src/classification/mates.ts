import { opposite, type Color } from '@/chess/position';
import type { Score } from '@/engine/types';
import type { MoveClass } from './classify';
import { boundedCp } from './expectedPoints';

/**
 * What a move that was not the best one changed about a forced mate. Chess.com does not judge these moves by points,
 * but by fixed rules, which can be read off its own numbers (docs/CLASSIFICATION.md, section 8).
 */
export type MateChange =
  /** There was a mate in `mate`, and now it takes `by` moves longer. */
  | { kind: 'slower'; mate: number; by: number }
  /** There was a mate in `mate`, and it is gone. */
  | { kind: 'gone'; mate: number }
  /** The opponent has a mate in `mate` now, and had none before. */
  | { kind: 'allowed'; mate: number }
  /** The opponent had a mate anyway, and now has one in `mate`, `by` moves sooner. */
  | { kind: 'sooner'; mate: number; by: number };

/** Moves until `color` mates by force, counted from this position. */
function movesToMate(score: Score, color: Color): number | null {
  if (score.kind === 'over') return score.winner === color ? 0 : null;
  if (score.kind !== 'mate') return null;
  const moves = color === 'w' ? score.moves : -score.moves;
  return moves > 0 ? moves : null;
}

/** Compares the position before a move of `color`, with best play, and after it. Null when no mate got better or worse. */
export function mateChange(before: Score, after: Score, color: Color): MateChange | null {
  const own = movesToMate(before, color);
  if (own !== null) {
    const left = movesToMate(after, color);
    if (left === null) return { kind: 'gone', mate: own };
    // The move itself was the first one of those that the mate takes.
    const by = left + 1 - own;
    return by > 0 ? { kind: 'slower', mate: own, by } : null;
  }
  const mate = movesToMate(after, opposite(color));
  if (mate === null) return null;
  const expected = movesToMate(before, opposite(color));
  if (expected === null) return { kind: 'allowed', mate };
  return expected > mate ? { kind: 'sooner', mate, by: expected - mate } : null;
}

/** Up to this many moves a mate is a short one. */
export const SHORT_MATE = 3;
/** Centipawns that have to be left for a longer mate to be let go without harm. */
export const STILL_WON = 225;
/** Centipawns behind from which on another long mate for the opponent hardly matters. */
export const LOST_ANYWAY = 950;
/** How many moves longer a mate may take and still be Excellent, by its length. From a longer one, any number. */
const STILL_EXCELLENT: Partial<Record<number, number>> = { 1: 1, 2: 1, 3: 2, 4: 3 };

const BY_POINTS: readonly MoveClass[] = ['excellent', 'good', 'inaccuracy', 'mistake', 'blunder'];
const atLeast = (kind: MoveClass, byPoints: MoveClass): MoveClass => (BY_POINTS.indexOf(byPoints) > BY_POINTS.indexOf(kind) ? byPoints : kind);

/** The class that follows from the change. `byPoints` is the one that the points alone would give. */
export function labelByMate(change: MateChange, before: Score, after: Score, color: Color, byPoints: MoveClass): MoveClass {
  const own = (score: Score) => boundedCp(score, 10_000) * (color === 'w' ? 1 : -1);
  switch (change.kind) {
    case 'slower':
      if (change.by <= (STILL_EXCELLENT[change.mate] ?? Infinity)) return 'excellent';
      return change.mate === 1 || (change.mate === 2 && change.by > 2) ? 'miss' : 'good';
    case 'gone':
      return change.mate > SHORT_MATE && own(after) > STILL_WON ? 'good' : 'miss';
    case 'allowed':
      if (change.mate <= SHORT_MATE) return atLeast('mistake', byPoints);
      return own(before) <= -LOST_ANYWAY ? 'good' : atLeast('inaccuracy', byPoints);
    case 'sooner':
      return (change.mate === 1 && change.by >= 2) || (change.mate === 2 && change.by >= 3) ? 'inaccuracy' : 'excellent';
  }
}
