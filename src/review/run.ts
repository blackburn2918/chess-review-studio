import { applyMove, positionStatus, type AppliedMove } from '@/chess/position';
import { fenAt, finished, type AcceptedOffer, type GameEvidence, type GameLine, type PositionEvidence } from '@/classification/evidence';
import { expectedPoints } from '@/classification/expectedPoints';
import { acceptedLine, findOffer, type Offer } from '@/classification/offer';
import type { SearchRequest, SearchResult } from '@/engine/types';
import { secondLook, type ReviewSettings, type SearchDepth } from './settings';

/** The part of the engine pool that a review needs. */
export interface Searcher {
  run(
    requests: readonly SearchRequest[],
    hooks: {
      signal?: AbortSignal | undefined;
      onResult: (index: number, result: SearchResult) => void;
      onFailure: (index: number, error: Error) => void;
    },
  ): Promise<void>;
}

export type ReviewStage = 'survey' | 'second-look' | 'offers';

export interface ReviewProgress {
  stage: ReviewStage;
  done: number;
  total: number;
}

export interface ReviewOptions {
  line: GameLine;
  settings: ReviewSettings;
  /** Evidence from an earlier, interrupted run. Positions that are already there are not searched again. */
  previous?: GameEvidence | null;
  searcher: Searcher;
  signal?: AbortSignal | undefined;
  /** Called after every finished search with everything known so far. */
  onUpdate?: ((evidence: GameEvidence, progress: ReviewProgress) => void) | undefined;
}

export interface ReviewOutcome {
  evidence: GameEvidence;
  /** Plies of positions that the engine could not analyse. */
  failed: number[];
}

/** Moves kept per line. Longer lines are mostly noise and take up space in the library. */
const KEEP_MOVES = 18;
/** Two searches that disagree by more than this about the same move are both repeated at greater depth. */
const DISAGREEMENT = 0.04;
/** A sacrifice that gives away more than this is a mistake, whatever a second look would say. */
const SOUND_ENOUGH = 0.05;
/** Moves that give away this much may still be good tricks, so it matters what happens to a bait. */
const TRICK_RANGE = [0.015, 0.13] as const;

export function toEvidence({ lines, depth, nodes, bestByDepth }: SearchResult): PositionEvidence {
  const best = lines[0]?.pv[0];
  let settledAt = bestByDepth.length;
  while (settledAt > 1 && bestByDepth[settledAt - 2] === best) settledAt--;
  return { lines: lines.map(({ score, pv }) => ({ score, pv: pv.slice(0, KEEP_MOVES) })), depth, nodes, settledAt };
}

function searchAt(line: GameLine, ply: number, limit: SearchDepth, multiPv: number): SearchRequest {
  return {
    fen: fenAt(line, ply),
    history: { fen: line.startFen, moves: line.moves.slice(0, ply).map((move) => move.uci) },
    multiPv,
    limit: { depth: limit.depth, nodes: limit.nodes },
    fresh: true,
  };
}

/** The result of a position that needs no engine, or null when it does. */
function decided(fen: string): PositionEvidence | null {
  const { end } = positionStatus(fen);
  if (end?.kind === 'checkmate') return finished(end.winner);
  if (end?.kind === 'stalemate' || end?.kind === 'insufficient-material') return finished(null);
  return null;
}

interface MoveView {
  ply: number;
  before: PositionEvidence;
  after: PositionEvidence;
}

function analysedMoves(line: GameLine, positions: GameEvidence['positions']): MoveView[] {
  return line.moves.flatMap((_, index) => {
    const [before, after] = [positions[index], positions[index + 1]];
    return before?.lines[0] && after?.lines[0] ? [{ ply: index + 1, before, after }] : [];
  });
}

/** Expected points that a move gave away. Negative when it turned out better than the engine's own choice. */
function lossOf(line: GameLine, { ply, before, after }: MoveView): number {
  const { color } = line.moves[ply - 1]!;
  return expectedPoints(before.lines[0]!.score, color) - expectedPoints(after.lines[0]!.score, color);
}

/**
 * Positions where one more, deeper search can change the verdict: the engine contradicts itself from one
 * move to the next, or a piece was offered and the offer may be sound.
 */
export function needSecondLook(line: GameLine, positions: GameEvidence['positions']): number[] {
  const wanted = new Set<number>();
  for (const view of analysedMoves(line, positions)) {
    const move = line.moves[view.ply - 1]!;
    const loss = lossOf(line, view);
    const wasFirstChoice = view.before.lines[0]!.pv[0] === move.uci;
    const contradicts = loss < -DISAGREEMENT || (wasFirstChoice && loss > DISAGREEMENT);
    if (contradicts || (loss <= SOUND_ENOUGH && findOffer(move)?.isSacrifice)) {
      wanted.add(view.ply - 1);
      wanted.add(view.ply);
    }
  }
  return [...wanted].sort((a, b) => a - b);
}

interface OpenOffer {
  ply: number;
  offer: Offer;
  taken: AppliedMove;
}

/** Offers that could decide a verdict and for which nothing is known yet about what happens when they are taken. */
function openOffers(line: GameLine, evidence: GameEvidence): OpenOffer[] {
  return analysedMoves(line, evidence.positions).flatMap((view) => {
    const move = line.moves[view.ply - 1]!;
    const loss = lossOf(line, view);
    const isTrickLike = loss >= TRICK_RANGE[0] && loss <= TRICK_RANGE[1];
    if (loss > SOUND_ENOUGH && !isTrickLike) return [];
    const offer = findOffer(move);
    if (!offer || !(offer.isSacrifice || isTrickLike) || acceptedLine(evidence, view.ply, offer, line.moves[view.ply])) return [];
    const taken = applyMove(move.after, offer.acceptance);
    return taken ? [{ ply: view.ply, offer, taken }] : [];
  });
}

/**
 * Analyses a game in three stages: every position once, doubtful positions again and deeper, and finally
 * the lines after an accepted sacrifice. Every search starts with an empty hash on a single thread, so the
 * same game and settings always give the same evidence.
 */
export async function runReview({ line, settings, previous, searcher, signal, onUpdate }: ReviewOptions): Promise<ReviewOutcome> {
  const count = line.moves.length + 1;
  const positions: (PositionEvidence | null)[] = Array.from({ length: count }, (_, ply) => previous?.positions[ply] ?? decided(fenAt(line, ply)));
  const accepted: Record<number, AcceptedOffer> = { ...previous?.accepted };
  const failed = new Set<number>();
  const snapshot = (): GameEvidence => ({ positions: [...positions], accepted: { ...accepted } });

  const stage = async (name: ReviewStage, requests: SearchRequest[], store: (index: number, result: SearchResult) => void, onLoss?: (index: number) => void) => {
    let done = 0;
    const report = () => onUpdate?.(snapshot(), { stage: name, done, total: requests.length });
    signal?.throwIfAborted();
    if (requests.length === 0) return;
    report();
    await searcher.run(requests, {
      signal,
      onResult: (index, result) => {
        store(index, result);
        done++;
        report();
      },
      onFailure: (index) => {
        onLoss?.(index);
        done++;
        report();
      },
    });
  };

  const missing = positions.flatMap((evidence, ply) => (evidence ? [] : [ply]));
  await stage(
    'survey',
    missing.map((ply) => searchAt(line, ply, settings, settings.multiPv)),
    (index, result) => {
      positions[missing[index]!] = toEvidence(result);
    },
    (index) => failed.add(missing[index]!),
  );

  const deeper = secondLook(settings);
  const isDecided = (ply: number) => positions[ply]?.lines[0]?.score.kind === 'over';
  const doubtful = needSecondLook(line, positions).filter((ply) => !isDecided(ply) && positions[ply]!.depth <= settings.depth);
  await stage(
    'second-look',
    doubtful.map((ply) => searchAt(line, ply, deeper, settings.multiPv)),
    (index, result) => {
      positions[doubtful[index]!] = toEvidence(result);
    },
  );

  const offers = openOffers(line, snapshot()).filter(({ ply, taken }) => {
    const ended = decided(taken.after);
    if (ended) accepted[ply] = { move: taken.uci, line: ended.lines[0]!, depth: 0 };
    return !ended;
  });
  await stage(
    'offers',
    offers.map(({ ply, taken }) => ({
      fen: taken.after,
      history: { fen: line.startFen, moves: [...line.moves.slice(0, ply).map((move) => move.uci), taken.uci] },
      multiPv: 1,
      limit: { depth: settings.depth, nodes: settings.nodes },
      fresh: true,
    })),
    (index, result) => {
      const { ply, taken } = offers[index]!;
      const { lines, depth } = toEvidence(result);
      if (lines[0]) accepted[ply] = { move: taken.uci, line: lines[0], depth };
    },
  );

  return { evidence: snapshot(), failed: [...failed] };
}
