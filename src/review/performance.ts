import type { SideStats } from './statistics';

/**
 * How strong a player's moves in one game look. This is a comparison with other games, not a rating: a
 * rating needs many games.
 *
 * The formula was fitted on 1,137 rated public Lichess games (2,274 players from about 800 to 3000, bullet to
 * rapid) that went through this app's own engine and statistics, with every rating level weighted equally.
 * More inputs, such as accuracy or the number of blunders, did not make it noticeably better.
 * docs/CLASSIFICATION.md describes the method and its limits.
 */
const BASE = 2627;
const LOSS_WEIGHT = -547;
const LENGTH_WEIGHT = 376;

/** Two out of three players were within this distance of their estimate, measured on games left out of the fit. */
export const TYPICAL_ERROR = 490;
/** Shorter games were not part of the fit. */
export const FEWEST_MOVES = 10;

export interface PerformanceEstimate {
  /** Rounded to 50 points. More digits would claim a precision that is not there. */
  rating: number;
  low: number;
  high: number;
}

const toFifty = (value: number) => Math.round(value / 50) * 50;
const clamp = (value: number) => Math.min(3000, Math.max(400, value));

export function estimatePerformance({ moves, averageLoss }: Pick<SideStats, 'moves' | 'averageLoss'>): PerformanceEstimate | null {
  if (averageLoss === null || moves < FEWEST_MOVES) return null;
  const rating = BASE + LOSS_WEIGHT * Math.log(averageLoss + 5) + LENGTH_WEIGHT * Math.log(moves);
  return { rating: toFifty(clamp(rating)), low: toFifty(clamp(rating - TYPICAL_ERROR)), high: toFifty(clamp(rating + TYPICAL_ERROR)) };
}
