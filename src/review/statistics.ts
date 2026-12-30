import { dividePhases, phaseAt, PHASES, type Phase, type PhaseBounds } from '@/chess/phases';
import type { Color } from '@/chess/position';
import { MOVE_CLASSES, type MoveClass, type MoveVerdict } from '@/classification/classify';
import { fenAt, type GameEvidence, type GameLine } from '@/classification/evidence';
import { boundedCp } from '@/classification/expectedPoints';
import { ERROR_CLASSES } from '@/classification/explain';
import { averageScore, moveScore } from './accuracy';

export interface PhaseStats {
  moves: number;
  accuracy: number | null;
  averageLoss: number | null;
  /** Inaccuracies, mistakes, misses and blunders. */
  errors: number;
}

export interface SideStats {
  /** Moves that could be judged. */
  moves: number;
  accuracy: number | null;
  /** Average centipawn loss. A single move counts for at most 1000. */
  averageLoss: number | null;
  counts: Record<MoveClass, number>;
  phases: Record<Phase, PhaseStats>;
}

export interface GameStats {
  bounds: PhaseBounds;
  w: SideStats;
  b: SideStats;
  /** True when every position of the game has been analysed. */
  complete: boolean;
}

/** Centipawn loss of one move. The engine's own choice loses nothing. */
function centipawnLoss({ move, loss, scoreBefore, scoreAfter }: MoveVerdict): number {
  if (loss === 0) return 0;
  const sign = move.color === 'w' ? 1 : -1;
  return Math.max(0, sign * (boundedCp(scoreBefore) - boundedCp(scoreAfter)));
}

const average = (values: number[]) => (values.length > 0 ? values.reduce((sum, value) => sum + value, 0) / values.length : null);

export function gameStatistics(line: GameLine, evidence: GameEvidence, verdicts: readonly (MoveVerdict | null)[]): GameStats {
  const bounds = dividePhases(Array.from({ length: line.moves.length + 1 }, (_, ply) => fenAt(line, ply)));
  const grades = verdicts
    .filter((verdict) => verdict !== null)
    .map((verdict) => ({ score: moveScore(verdict), cpLoss: centipawnLoss(verdict), color: verdict.move.color, kind: verdict.kind, phase: phaseAt(bounds, verdict.ply - 1) }));
  const accuracyOf = (moves: typeof grades) => averageScore(moves.map((grade) => grade.score));

  const side = (color: Color): SideStats => {
    const own = grades.filter((grade) => grade.color === color);
    const counts = Object.fromEntries(MOVE_CLASSES.map((kind) => [kind, own.filter((grade) => grade.kind === kind).length])) as Record<MoveClass, number>;

    const phase = (name: Phase): PhaseStats => {
      const inPhase = own.filter((grade) => grade.phase === name);
      return {
        moves: inPhase.length,
        accuracy: accuracyOf(inPhase),
        averageLoss: average(inPhase.map((grade) => grade.cpLoss)),
        errors: inPhase.filter((grade) => ERROR_CLASSES.has(grade.kind)).length,
      };
    };

    return {
      moves: own.length,
      accuracy: accuracyOf(own),
      averageLoss: average(own.map((grade) => grade.cpLoss)),
      counts,
      phases: Object.fromEntries(PHASES.map((name) => [name, phase(name)])) as Record<Phase, PhaseStats>,
    };
  };
  return { bounds, w: side('w'), b: side('b'), complete: evidence.positions.every((position) => position !== null) };
}

/** How much a move is worth looking at again. Errors that cost a lot come before good moves that were expected. */
function importance({ kind, loss, bestPoints, alternative }: MoveVerdict): number {
  switch (kind) {
    case 'brilliant': return 1.5;
    case 'blunder': return 0.7 + loss;
    case 'miss': return 0.55 + loss;
    case 'mistake': return 0.4 + loss;
    case 'great': return 0.3 + 0.4 * (bestPoints - (alternative?.points ?? 0));
    case 'tricky': return 0.3;
    case 'inaccuracy': return loss;
    default: return 0;
  }
}

/** The moves that decided the game, in the order they were played. */
export function keyMoments(verdicts: readonly (MoveVerdict | null)[], limit = 8): MoveVerdict[] {
  return verdicts
    .filter((verdict) => verdict !== null)
    .filter((verdict) => importance(verdict) > 0)
    .sort((a, b) => importance(b) - importance(a))
    .slice(0, limit)
    .sort((a, b) => a.ply - b.ply);
}
