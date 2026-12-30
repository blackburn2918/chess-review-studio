import type { Color } from '@/chess/position';
import type { Score } from '@/engine/types';

/**
 * Steepness of the curve that turns centipawns into winning chances. This is the value Lichess fitted on
 * games of 2300-rated players and publishes at https://lichess.org/page/accuracy
 */
export const LICHESS_CURVE = 0.00368208;

/**
 * Expected points of one side: 1 for a certain win, 0.5 for an even game, 0 for a certain loss.
 * A forced mate counts as won, whatever its length.
 */
export function expectedPoints(score: Score, side: Color, curve = LICHESS_CURVE): number {
  let white: number;
  if (score.kind === 'cp') white = 1 / (1 + Math.exp(-curve * score.value));
  else if (score.kind === 'mate') white = score.moves > 0 ? 1 : 0;
  else white = score.winner === null ? 0.5 : score.winner === 'w' ? 1 : 0;
  return side === 'w' ? white : 1 - white;
}

/** Centipawns for averages and graphs, with mates and huge advantages held at a limit. */
export function boundedCp(score: Score, limit = 1000): number {
  if (score.kind === 'cp') return Math.max(-limit, Math.min(limit, score.value));
  if (score.kind === 'mate') return score.moves > 0 ? limit : -limit;
  return score.winner === null ? 0 : score.winner === 'w' ? limit : -limit;
}

/** Whether two evaluations are the same to the player: equal score, or mates of the same length. */
export function sameScore(a: Score, b: Score): boolean {
  if (a.kind === 'cp' && b.kind === 'cp') return a.value === b.value;
  if (a.kind === 'mate' && b.kind === 'mate') return a.moves === b.moves;
  return a.kind === 'over' && b.kind === 'over' && a.winner === b.winner;
}

/** "+1.35", "-0.20", "M4", "-M2", "1-0". */
export function formatScore(score: Score): string {
  if (score.kind === 'mate') return `${score.moves < 0 ? '-' : ''}M${Math.abs(score.moves)}`;
  if (score.kind === 'over') return score.winner === null ? '½-½' : score.winner === 'w' ? '1-0' : '0-1';
  const pawns = score.value / 100;
  return `${pawns > 0 ? '+' : ''}${pawns.toFixed(Math.abs(pawns) >= 20 ? 1 : 2)}`;
}
