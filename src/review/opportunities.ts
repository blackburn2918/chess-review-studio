import { applyLine, applyMove, type AppliedMove, type Color } from '@/chess/position';
import { describeMaterial, findTactics, materialOutcome, type Tactic } from '@/chess/tactics';
import type { MoveClass, MoveVerdict } from '@/classification/classify';
import type { GameEvidence, GameLine } from '@/classification/evidence';

export interface Opportunity {
  ply: number;
  color: Color;
  /** The strong move that was available. */
  move: AppliedMove;
  /** "forks the king and the queen and wins a knight", "forces mate in 3". */
  text: string;
  tactic: Tactic | null;
  found: boolean;
}

const mateIn = (verdict: MoveVerdict): number | null => {
  const { scoreBefore, move } = verdict;
  if (scoreBefore.kind !== 'mate') return null;
  const moves = move.color === 'w' ? scoreBefore.moves : -scoreBefore.moves;
  return moves > 0 ? moves : null;
};

/** Gains smaller than this are part of normal play rather than a tactic. */
const WORTHWHILE = 2;
const TAKEN: ReadonlySet<MoveClass> = new Set(['brilliant', 'great', 'best', 'excellent']);

/**
 * Positions in which the player to move could win material or force mate, and whether they did. Taking back
 * a piece does not count, and neither do the later moves of a combination that has already begun.
 */
export function findOpportunities(line: GameLine, evidence: GameEvidence, verdicts: readonly (MoveVerdict | null)[]): Opportunity[] {
  const chances: Opportunity[] = [];
  const running: Record<Color, number> = { w: -10, b: -10 };
  for (const verdict of verdicts) {
    if (!verdict || verdict.isOnlyLegal) continue;
    const { ply, move } = verdict;
    const found = TAKEN.has(verdict.kind);
    // A player who found something just as good is shown with their own move, not with the engine's.
    const strong = found ? move : applyMove(move.before, verdict.bestMove);
    const pv = found ? evidence.positions[ply]?.lines[0]?.pv : evidence.positions[ply - 1]?.lines[0]?.pv.slice(1);
    if (!strong) continue;
    const rest = applyLine(strong.after, pv ?? []);

    const mate = strong.mate ? 1 : mateIn(verdict);
    const outcome = materialOutcome([strong, ...rest], move.color, 8);
    if (mate === null) {
      const previous = line.moves[ply - 2];
      // Seen together with the opponent's last capture, taking back wins nothing.
      const net = previous?.captured ? materialOutcome([previous, strong, ...rest], move.color, 9).value : outcome.value;
      if (outcome.value < WORTHWHILE || net < WORTHWHILE) continue;
    }

    const isContinuation = ply - running[move.color] <= 2;
    running[move.color] = ply;
    if (isContinuation) continue;

    const [tactic] = findTactics(strong, rest);
    const prize = mate !== null ? (mate === 1 ? 'is mate' : `forces mate in ${mate}`) : `wins ${describeMaterial(outcome)}`;
    const idea = tactic && tactic.motif !== 'undefended-piece' && mate !== 1 ? `${tactic.text} and ` : '';
    chances.push({ ply, color: move.color, move: strong, text: `${idea}${prize}`, tactic: tactic ?? null, found });
  }
  return chances;
}
