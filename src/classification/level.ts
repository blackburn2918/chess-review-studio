import type { ClassificationConfig } from './config';

/**
 * Chess.com lets the same evaluation count for more in games between stronger players. The two ends come from games
 * whose labels are known, the line between them is a guess (docs/CLASSIFICATION.md, section 2).
 */
const WEAK = { level: 750, steepness: 0.9 };
const STRONG = { level: 1900, steepness: 1.75 };

/** The level of a game: the average rating of its players, or the only one that is known. */
export function levelOf(headers: Readonly<Record<string, string | undefined>>): number | null {
  // Anything outside of these bounds is a typing error or stands for "not known".
  const ratings = [headers.WhiteElo, headers.BlackElo].map(Number).filter((rating) => rating >= 100 && rating <= 4000);
  return ratings.length === 0 ? null : ratings.reduce((sum, rating) => sum + rating, 0) / ratings.length;
}

/** The limits for a game of this level. Without a level they stay as they are. */
export function atLevel(config: ClassificationConfig, level: number | null): ClassificationConfig {
  if (level === null) return config;
  const share = Math.min(1, Math.max(0, (level - WEAK.level) / (STRONG.level - WEAK.level)));
  return { ...config, curve: config.curve * (WEAK.steepness + share * (STRONG.steepness - WEAK.steepness)) };
}
