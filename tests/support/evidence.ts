import { applyMove, START_FEN, type AppliedMove } from '@/chess/position';
import type { GameEvidence, GameLine, PositionEvidence } from '@/classification/evidence';
import { LICHESS_CURVE } from '@/classification/expectedPoints';
import type { Score } from '@/engine/types';

export function lineOf(moves: string, startFen = START_FEN): GameLine {
  const line: AppliedMove[] = [];
  let fen = startFen;
  for (const san of moves.split(/\s+/).filter((word) => word && !/^\d+\.+$/.test(word))) {
    const move = applyMove(fen, san);
    if (!move) throw new Error(`Illegal test move ${san} in ${fen}`);
    line.push(move);
    fen = move.after;
  }
  return { startFen, moves: line };
}

export const cp = (value: number): Score => ({ kind: 'cp', value });
export const mate = (moves: number): Score => ({ kind: 'mate', moves });
export const over = (winner: 'w' | 'b' | null): Score => ({ kind: 'over', winner });

/** The centipawn score at which White has this many expected points. */
export const worth = (points: number): Score => cp(Math.round(Math.log(points / (1 - points)) / LICHESS_CURVE));

export interface Spec {
  /** Best first: a SAN line and its score from White's side. */
  lines: [moves: string, score: Score][];
  settledAt?: number;
}

/** Builds evidence from what the engine is supposed to have said about some of the positions. */
export function evidenceFor(line: GameLine, specs: Record<number, Spec>, accepted: Record<number, [moves: string, score: Score]> = {}): GameEvidence {
  const fen = (ply: number) => (ply === 0 ? line.startFen : line.moves[ply - 1]!.after);
  const uci = (from: string, sans: string) => lineOf(sans, from).moves.map((move) => move.uci);
  const positions: (PositionEvidence | null)[] = Array.from({ length: line.moves.length + 1 }, (_, ply) => {
    const spec = specs[ply];
    if (!spec) return null;
    return { depth: 16, nodes: 1, settledAt: spec.settledAt ?? 10, lines: spec.lines.map(([sans, score]) => ({ score, pv: uci(fen(ply), sans) })) };
  });
  return {
    positions,
    accepted: Object.fromEntries(
      Object.entries(accepted).map(([ply, [sans, score]]) => {
        const [move, ...pv] = uci(fen(Number(ply)), sans);
        return [ply, { move: move!, line: { score, pv }, depth: 16 }];
      }),
    ),
  };
}
