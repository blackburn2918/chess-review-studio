import type { Color } from '@/chess/position';
import type { MoveVerdict } from '@/classification/classify';
import { boundedCp, expectedPoints } from '@/classification/expectedPoints';
import type { Score } from '@/engine/types';

/**
 * Accuracy in the style of Chess.com: every move gets a score, and the accuracy is the plain average of them.
 * Chess.com has not published how it scores a move. This curve was fitted to its accuracies in 213 public games,
 * and is typically 3 points away from them (docs/CLASSIFICATION.md, `npm run fit:accuracy`).
 */
const STEEPNESS = 4.7;
/** The game stays won or lost, but the mate takes longer or comes sooner than it had to. */
const OTHER_MATE = 80;
/** The most a move can score that lets a forced mate slip away or allows one, even when that changes nothing else. */
const MATE_SLIPS = 30;

/** Expected points of the player, with mates and huge advantages held at 10 pawns. */
const chances = (score: Score, color: Color) => expectedPoints({ kind: 'cp', value: boundedCp(score) }, color);

/** 1 when the player mates by force, -1 when the opponent does. */
function mateFor(score: Score, color: Color): number {
  if (score.kind === 'cp') return 0;
  if (score.kind === 'over') return score.winner === null ? 0 : score.winner === color ? 1 : -1;
  return score.moves > 0 === (color === 'w') ? 1 : -1;
}

/**
 * From 100 for the best move down to nearly -100 for throwing a won game away. The only legal move has no score,
 * because it says nothing about the player.
 */
export function moveScore({ move, kind, isBest, isOnlyLegal, scoreBefore, scoreAfter }: Pick<MoveVerdict, 'kind' | 'isBest' | 'isOnlyLegal' | 'scoreBefore' | 'scoreAfter'> & { move: { color: Color } }): number | null {
  if (isOnlyLegal) return null;
  if (isBest || kind === 'book') return 100;
  const [before, after] = [mateFor(scoreBefore, move.color), mateFor(scoreAfter, move.color)];
  if (before !== 0 && before === after) return OTHER_MATE;
  const loss = Math.max(0, chances(scoreBefore, move.color) - chances(scoreAfter, move.color));
  const score = 200 * Math.exp(-STEEPNESS * loss) - 100;
  return after < before ? Math.min(MATE_SLIPS, score) : score;
}

/** Accuracy over a stretch of moves, 0-100. `null` when no move had a score. */
export function averageScore(scores: readonly (number | null)[]): number | null {
  const counted = scores.filter((score) => score !== null);
  if (counted.length === 0) return null;
  return Math.max(0, counted.reduce((sum, score) => sum + score, 0) / counted.length);
}
