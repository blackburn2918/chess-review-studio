import type { AppliedMove, Color } from '@/chess/position';
import type { Score } from '@/engine/types';

/**
 * What the engine said about a game, kept exactly as it was said. Classes, accuracy and explanations are
 * computed from this at any time, so changing a threshold never needs the engine again.
 */
export interface EvidenceLine {
  score: Score;
  /** UCI moves, starting with the move this line recommends. */
  pv: string[];
}

export interface PositionEvidence {
  /** Best first. Empty when the game is over in this position. */
  lines: EvidenceLine[];
  depth: number;
  nodes: number;
  /** The depth from which on the engine never changed its first choice. High means hard to find. */
  settledAt: number;
}

/** What happens when an offered piece is taken. */
export interface AcceptedOffer {
  /** The capture that accepts the offer, in UCI. */
  move: string;
  /** The engine's continuation after that capture. */
  line: EvidenceLine;
  depth: number;
}

export interface GameEvidence {
  /** Index 0 is the starting position. `null` has not been analysed. */
  positions: readonly (PositionEvidence | null)[];
  /** By ply of the move that made the offer. */
  accepted: Readonly<Record<number, AcceptedOffer>>;
}

export interface GameLine {
  startFen: string;
  moves: readonly AppliedMove[];
}

export const fenAt = ({ startFen, moves }: GameLine, ply: number): string => (ply === 0 ? startFen : moves[ply - 1]!.after);

/** The evaluation of a finished game, for positions that are not sent to the engine. */
export const finished = (winner: Color | null): PositionEvidence => ({
  lines: [{ score: { kind: 'over', winner }, pv: [] }],
  depth: 0,
  nodes: 0,
  settledAt: 0,
});
