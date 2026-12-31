import { createContext, use, useEffect, useMemo, useState, type ReactNode } from 'react';
import { followBook, loadBook, type Opening, type OpeningBook } from '@/chess/openings';
import { positionStatus } from '@/chess/position';
import { isInGame, nodeOf, type GameNode } from '@/chess/tree';
import { classifyGame, type MoveVerdict } from '@/classification/classify';
import type { ClassificationConfig } from '@/classification/config';
import { fenAt, type EvidenceLine, type GameEvidence, type GameLine, type PositionEvidence } from '@/classification/evidence';
import { explain, type Explanation } from '@/classification/explain';
import { atLevel, levelOf } from '@/classification/level';
import { lineOfTree } from '@/library/record';
import type { ReviewRecord } from '@/library/types';
import type { ReviewProgress } from '@/review/run';
import { gameStatistics, type GameStats } from '@/review/statistics';
import { currentNode, useGame } from './game';
import { useLive } from './live';
import { storedReview, useReviews } from './reviews';
import { useSettings } from './settings';

export type ReviewState = 'none' | 'waiting' | 'running' | 'partial' | 'done';

/** The review of the open game: one source for the board, the move list, the graph and the statistics. */
export interface GameAnalysis {
  line: GameLine;
  /** The limits from the settings, at the level of this game. */
  config: ClassificationConfig;
  evidence: GameEvidence | null;
  /** Entry 0 is the first move. */
  verdicts: readonly (MoveVerdict | null)[];
  stats: GameStats | null;
  opening: Opening | null;
  state: ReviewState;
  progress: ReviewProgress | null;
  remaining: number | null;
  failure: string | null;
  /** What produced the evidence. */
  source: { engine: string; depth: number } | null;
  explainMove: (verdict: MoveVerdict) => Explanation;
}

const AnalysisContext = createContext<GameAnalysis | null>(null);

/** Keeps the same object as long as the moves are the same: exploring side lines changes the tree, not the game. */
function useGameLine(): GameLine {
  const tree = useGame((state) => state.tree);
  const fresh = useMemo(() => lineOfTree(tree), [tree]);
  const key = `${fresh.startFen}|${fresh.moves.map((move) => move.uci).join(' ')}`;
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the key stands for everything in the line
  return useMemo(() => fresh, [key]);
}

function useOpeningBook(): OpeningBook | null {
  const [book, setBook] = useState<OpeningBook | null>(null);
  useEffect(() => {
    let active = true;
    void loadBook().then((loaded) => active && setBook(loaded));
    return () => {
      active = false;
    };
  }, []);
  return book;
}

export function AnalysisProvider({ children }: { children: ReactNode }) {
  const line = useGameLine();
  const recordId = useGame((state) => state.info.recordId);
  const level = useGame((state) => levelOf(state.info.headers));
  const limits = useSettings((state) => state.classification);
  const config = useMemo(() => atLevel(limits, level), [limits, level]);
  const { job, queue, failures, revision } = useReviews();
  const book = useOpeningBook();

  const [stored, setStored] = useState<{ gameId: string; line: GameLine; review: ReviewRecord | null } | null>(null);
  useEffect(() => {
    if (!recordId) return;
    let active = true;
    void storedReview(recordId, line)
      .then((review) => active && setStored({ gameId: recordId, line, review }))
      .catch(() => active && setStored(null));
    return () => {
      active = false;
    };
  }, [recordId, line, revision]);

  const running = recordId !== null && job?.gameId === recordId ? job : null;
  const saved = stored?.gameId === recordId && stored?.line === line ? stored.review : null;
  const evidence = running && running.line.moves.length === line.moves.length ? running.evidence : (saved?.evidence ?? null);

  const path = useMemo(() => (book ? followBook(book, Array.from({ length: line.moves.length + 1 }, (_, ply) => fenAt(line, ply))) : null), [book, line]);
  const opening = path?.opening ?? null;
  const verdicts = useMemo(
    () => (evidence && path ? classifyGame({ line, evidence, bookPlies: path.bookPlies, config }) : []),
    [line, evidence, path, config],
  );
  const stats = useMemo(() => (evidence && verdicts.some(Boolean) ? gameStatistics(line, evidence, verdicts) : null), [line, evidence, verdicts]);

  const value = useMemo((): GameAnalysis => {
    const state: ReviewState = running ? 'running' : recordId && queue.includes(recordId) ? 'waiting' : saved?.complete ? 'done' : saved ? 'partial' : 'none';
    return {
      line,
      config,
      evidence,
      verdicts,
      stats,
      opening,
      state,
      progress: running?.progress ?? null,
      remaining: running?.remaining ?? null,
      failure: recordId ? (failures[recordId] ?? null) : null,
      source: saved ? { engine: saved.engine, depth: saved.settings.depth } : null,
      explainMove: (verdict) => explain(verdict, { line, evidence: evidence ?? { positions: [], accepted: {} }, config, opening }),
    };
  }, [line, evidence, verdicts, stats, opening, running, recordId, queue, saved, failures, config]);

  return <AnalysisContext value={value}>{children}</AnalysisContext>;
}

export function useAnalysis(): GameAnalysis {
  const analysis = use(AnalysisContext);
  if (!analysis) throw new Error('useAnalysis needs an AnalysisProvider');
  return analysis;
}

/* ------------------------------------------------------------ the position on the board */

export interface PositionView {
  node: GameNode;
  /** Whether the position occurred in the game, as opposed to a side line. */
  inGame: boolean;
  lines: readonly EvidenceLine[];
  depth: number;
  /** Where the evaluation comes from. */
  source: 'review' | 'live' | 'rules' | null;
}

/** Live results worth keeping: enough depth to compare a move with its alternatives. */
const USEFUL_DEPTH = 12;
const liveMemory = new Map<string, PositionEvidence>();
const MEMORY_LIMIT = 400;

useLive.subscribe(({ fen, progress }) => {
  if (!fen || !progress || progress.depth < USEFUL_DEPTH || progress.lines.length === 0) return;
  if (liveMemory.size >= MEMORY_LIMIT && !liveMemory.has(fen)) liveMemory.delete(liveMemory.keys().next().value!);
  liveMemory.set(fen, { lines: progress.lines.map(({ score, pv }) => ({ score, pv })), depth: progress.depth, nodes: progress.nodes, settledAt: progress.depth });
});

/** The best evaluation known for the position on the board: the review at once, the live engine when it is deeper. */
export function usePositionView(): PositionView {
  const { evidence } = useAnalysis();
  const node = useGame(currentNode);
  const inGame = useGame((state) => isInGame(state.tree, state.currentId));
  const live = useLive();

  return useMemo((): PositionView => {
    const { end } = positionStatus(node.fen);
    if (end && end.kind !== 'fifty-moves') {
      return { node, inGame, lines: [{ score: { kind: 'over', winner: end.kind === 'checkmate' ? end.winner : null }, pv: [] }], depth: 0, source: 'rules' };
    }
    const reviewed = inGame ? evidence?.positions[node.ply] : null;
    const current = live.fen === node.fen && live.progress && live.progress.lines.length > 0 ? live.progress : null;
    const remembered = liveMemory.get(node.fen);
    const best = [reviewed && { ...reviewed, source: 'review' as const }, current && { ...current, source: 'live' as const }, remembered && { ...remembered, source: 'live' as const }]
      .filter((entry) => entry !== null && entry !== undefined)
      .sort((a, b) => b.depth - a.depth)[0];
    return best ? { node, inGame, lines: best.lines, depth: best.depth, source: best.source } : { node, inGame, lines: [], depth: 0, source: null };
  }, [node, inGame, evidence, live]);
}

export interface CurrentVerdict {
  verdict: MoveVerdict;
  explanation: Explanation;
  /** `live` verdicts belong to side lines and get better while the engine is running. */
  source: 'review' | 'live';
}

/** The verdict for the move that led to the current position. Moves in side lines are judged from live analysis. */
export function useCurrentVerdict(): CurrentVerdict | null {
  const { verdicts, explainMove, evidence, config } = useAnalysis();
  const { node, inGame, lines, depth } = usePositionView();
  const tree = useGame((state) => state.tree);

  const reviewed = useMemo((): CurrentVerdict | null => {
    const verdict = node.move && inGame ? verdicts[node.ply - 1] : null;
    return verdict ? { verdict, explanation: explainMove(verdict), source: 'review' } : null;
  }, [node, inGame, verdicts, explainMove]);

  const live = useMemo((): CurrentVerdict | null => {
    if (reviewed || !node.move || node.parent === null || lines.length === 0) return null;
    const parent = nodeOf(tree, node.parent);
    const known = isInGame(tree, parent.id) ? evidence?.positions[parent.ply] : null;
    const before = [known, liveMemory.get(parent.fen)].filter((entry) => entry !== null && entry !== undefined).sort((a, b) => b.depth - a.depth)[0];
    if (!before) return null;
    const line: GameLine = { startFen: parent.fen, moves: [node.move] };
    const facts: GameEvidence = { positions: [before, { lines: [...lines], depth, nodes: 0, settledAt: depth }], accepted: {} };
    const [verdict] = classifyGame({ line, evidence: facts, bookPlies: 0, config });
    return verdict ? { verdict, explanation: explain(verdict, { line, evidence: facts, config, opening: null }), source: 'live' } : null;
  }, [reviewed, node, tree, evidence, lines, depth, config]);

  return reviewed ?? live;
}
