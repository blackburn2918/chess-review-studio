import type { Opening } from '@/chess/openings';
import { phaseAt, PHASES, type Phase } from '@/chess/phases';
import { applyMove } from '@/chess/position';
import type { MoveVerdict } from '@/classification/classify';
import type { ClassificationConfig } from '@/classification/config';
import type { GameEvidence, GameLine } from '@/classification/evidence';
import { ERROR_CLASSES, explain, moveText } from '@/classification/explain';
import type { ErrorRecord, ReviewSummary } from '@/library/types';
import type { GameStats, SideStats } from './statistics';

/**
 * Goes up whenever the same evidence gives other figures than before. Figures from an older version are then
 * computed again when the app starts. Version 3 brought accuracy and Brilliant moves closer to Chess.com's,
 * version 4 Great and Book moves, and version 5 the level of a game and the rules for mates.
 */
export const FORMULAS = 5;

interface SummaryInput {
  line: GameLine;
  evidence: GameEvidence;
  verdicts: readonly (MoveVerdict | null)[];
  stats: GameStats;
  config: ClassificationConfig;
  opening: Opening | null;
  /** Seconds left after each move, where the PGN has them. */
  clocks: readonly (number | undefined)[];
  depth: number;
  now?: number;
}

/** Condenses a review into what the library needs for lists, search and recurring mistakes. */
export function summarize({ line, evidence, verdicts, stats, config, opening, clocks, depth, now = Date.now() }: SummaryInput): ReviewSummary {
  const errors = verdicts.flatMap((verdict): ErrorRecord[] => {
    if (!verdict || !ERROR_CLASSES.has(verdict.kind)) return [];
    const { move, ply } = verdict;
    const best = applyMove(move.before, verdict.bestMove);
    const clock = clocks[ply - 1];
    return [
      {
        ply,
        color: move.color,
        kind: verdict.kind,
        themes: explain(verdict, { line, evidence, config, opening }).themes,
        phase: phaseAt(stats.bounds, ply - 1),
        piece: move.piece,
        loss: verdict.loss,
        played: moveText(move),
        best: best ? moveText(best) : verdict.bestMove,
        ...(clock === undefined ? {} : { clock }),
      },
    ];
  });
  const phaseMoves = (side: SideStats) => Object.fromEntries(PHASES.map((phase) => [phase, side.phases[phase].moves])) as Record<Phase, number>;
  return {
    accuracy: { w: stats.w.accuracy, b: stats.b.accuracy },
    averageLoss: { w: stats.w.averageLoss, b: stats.b.averageLoss },
    counts: { w: stats.w.counts, b: stats.b.counts },
    moves: { w: phaseMoves(stats.w), b: phaseMoves(stats.b) },
    errors,
    depth,
    finishedAt: now,
    formulas: FORMULAS,
  };
}
