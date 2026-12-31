import { LICHESS_CURVE } from './expectedPoints';

/**
 * Every number the classification uses. The point limits are the ones Chess.com publishes; the conditions for
 * the special classes are this app's own reading of the published descriptions (see docs/CLASSIFICATION.md).
 */
export interface ClassificationConfig {
  /** Steepness of the curve from centipawns to expected points. */
  curve: number;

  /** A move that loses less than this is Excellent. */
  excellent: number;
  /** ... less than this is Good. */
  good: number;
  /** ... less than this is an Inaccuracy. */
  inaccuracy: number;
  /** ... less than this is a Mistake, and anything above is a Blunder. */
  mistake: number;

  /** A book move that loses this much or more is judged like any other move. */
  bookMaxLoss: number;

  /** A sacrifice may lose as much as a Good move, because two engines rarely agree more closely than that. */
  brilliantMaxLoss: number;
  /** Expected points the player must still have after the sacrifice. */
  brilliantMinAfter: number;
  /** With a quieter move that is already this good, the sacrifice was not needed. */
  brilliantMaxAlternative: number;

  /** How much worse the second-best move has to be. With 0.10, every other move would be a mistake. */
  greatMinGap: number;
  greatMaxAlternative: number;
  greatMinAfter: number;

  missMinLoss: number;
  /** How much the opponent's last move has to have given away for it to count as an opportunity. */
  missMinGift: number;

  /** What the natural reply to a trick has to cost the opponent. */
  trickyMinTrap: number;
  /** Search depth from which on the engine sees the right answer to a threat. */
  trickyMinDepth: number;
}

export const DEFAULT_CLASSIFICATION: ClassificationConfig = {
  curve: LICHESS_CURVE,
  excellent: 0.02,
  good: 0.05,
  inaccuracy: 0.1,
  mistake: 0.2,
  bookMaxLoss: 0.15,
  brilliantMaxLoss: 0.05,
  brilliantMinAfter: 0.45,
  brilliantMaxAlternative: 0.92,
  greatMinGap: 0.1,
  greatMaxAlternative: 0.88,
  greatMinAfter: 0.35,
  missMinLoss: 0.1,
  missMinGift: 0.1,
  trickyMinTrap: 0.1,
  trickyMinDepth: 7,
};

/** Puts the point limits back into rising order and inside sensible bounds, whatever was typed in. */
export function sanitizeConfig(input: Partial<ClassificationConfig>): ClassificationConfig {
  const merged = { ...DEFAULT_CLASSIFICATION, ...input };
  const result = { ...DEFAULT_CLASSIFICATION };
  for (const key of Object.keys(DEFAULT_CLASSIFICATION) as (keyof ClassificationConfig)[]) {
    const value = Number(merged[key]);
    if (Number.isFinite(value) && value >= 0) result[key] = value;
  }
  result.curve = Math.min(0.02, Math.max(0.0005, result.curve));
  result.trickyMinDepth = Math.round(Math.min(30, Math.max(1, result.trickyMinDepth)));
  const limits = [result.excellent, result.good, result.inaccuracy, result.mistake].map((limit) => Math.min(1, limit)).sort((a, b) => a - b);
  [result.excellent, result.good, result.inaccuracy, result.mistake] = limits as [number, number, number, number];
  return result;
}
