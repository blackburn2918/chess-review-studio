import { create } from 'zustand';
import { followBook, loadBook } from '@/chess/openings';
import { gameNodes } from '@/chess/tree';
import { classifyGame } from '@/classification/classify';
import { fenAt, type GameEvidence, type GameLine } from '@/classification/evidence';
import { atLevel, levelOf } from '@/classification/level';
import { EnginePool } from '@/engine/pool';
import { workerTransport } from '@/engine/transport';
import { lineOfTree, readRecord } from '@/library/record';
import type { GameRecord, ReviewRecord, ReviewSummary } from '@/library/types';
import { stageClock } from '@/review/pace';
import { runReview, type ReviewProgress } from '@/review/run';
import type { ReviewSettings } from '@/review/settings';
import { gameStatistics } from '@/review/statistics';
import { FORMULAS, summarize } from '@/review/summary';
import { fullEnginesOnPhone, isHandheld } from './device';
import { describeError } from './errors';
import { library, useLibrary } from './library';
import { ENGINE_BASE } from './live';
import { reviewSettings, useSettings, type EngineSettings } from './settings';

/** A review in progress. Finished ones are read from the library. */
export interface ReviewJob {
  gameId: string;
  line: GameLine;
  evidence: GameEvidence;
  progress: ReviewProgress | null;
  /** Milliseconds left, estimated from the speed so far. */
  remaining: number | null;
}

interface ReviewStore {
  job: ReviewJob | null;
  /** Games waiting for their turn. */
  queue: string[];
  /** Why the last review of a game failed. */
  failures: Record<string, string>;
  /** Goes up when a stored review changes, so that open views read it again. */
  revision: number;
  /** Games whose reviews were running or waiting when the page was closed. */
  interrupted: string[];
}

const QUEUE_KEY = 'crs-review-queue';
/** Every open page remembers its own list, so that two tabs do not overwrite each other's. */
const ownKey = `${QUEUE_KEY}:${crypto.randomUUID()}`;

/** Reads a remembered list. Anything unexpected in it counts as an empty list. */
function readQueue(key: string): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(saved) ? saved.filter((id) => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

export const useReviews = create<ReviewStore>()(() => ({ job: null, queue: [], failures: {}, revision: 0, interrupted: [] }));

/** Keeps the list of unfinished reviews, so that closing the page does not silently drop them. */
useReviews.subscribe(({ job, queue, interrupted }, previous) => {
  if (job?.gameId === previous.job?.gameId && queue === previous.queue && interrupted === previous.interrupted) return;
  const open = [...new Set([...(job ? [job.gameId] : []), ...queue, ...interrupted])];
  try {
    if (open.length > 0) localStorage.setItem(ownKey, JSON.stringify(open));
    else localStorage.removeItem(ownKey);
  } catch {
    // Without storage the reviews still run; they are only not remembered.
  }
});

/** Browsers offer locks only on secure pages, which includes localhost. */
const locks = (navigator as { locks?: LockManager }).locks;
// Held until this page is gone, whichever way that happens. It tells other pages whose list is still in use.
void locks?.request(ownKey, () => new Promise(() => undefined));

/** Takes over the lists of pages that were closed before their reviews were done. */
export async function collectInterrupted(): Promise<void> {
  try {
    const inUse = new Set((await locks?.query())?.held?.map((lock) => lock.name));
    const abandoned = Object.keys(localStorage).filter((key) => key.startsWith(QUEUE_KEY) && key !== ownKey && !inUse.has(key));
    const found = abandoned.flatMap(readQueue);
    for (const key of abandoned) localStorage.removeItem(key);
    if (found.length > 0) useReviews.setState(({ interrupted }) => ({ interrupted: [...new Set([...interrupted, ...found])] }));
  } catch {
    // Without storage there is nothing to take over.
  }
}

/** Goes on with the reviews that were cut off by closing the page. */
export function continueInterrupted(): void {
  const { interrupted } = useReviews.getState();
  useReviews.setState({ interrupted: [] });
  requestReview(interrupted);
}

export const forgetInterrupted = (): void => useReviews.setState({ interrupted: [] });

/** Engines that run side by side. A full one needs about 600 MB and a small one 200 MB, so memory matters as much as cores. */
export function autoEngines(net: EngineSettings['net']): number {
  const cores = navigator.hardwareConcurrency || 2;
  if (isHandheld()) return Math.min(net === 'lite' ? 2 : fullEnginesOnPhone(), Math.max(1, Math.floor(cores / 2)));
  // Browsers report at most 8 GB, and Firefox and Safari report nothing.
  const memory = (navigator as { deviceMemory?: number }).deviceMemory ?? 8;
  if (memory < 4) return 1;
  return Math.max(1, Math.min(memory < 8 ? 2 : 4, Math.floor(cores / 2)));
}

const SAVE_EVERY_MS = 2500;
/** Often enough to look alive, rarely enough to leave the page free. */
const PUBLISH_EVERY_MS = 400;

/**
 * Reads a stored review and fits it to the moves the game has now. A game entered by hand can have grown
 * or changed since then: the evidence stays valid up to the first different move.
 */
export async function storedReview(gameId: string, line: GameLine): Promise<ReviewRecord | null> {
  const review = await library.review(gameId);
  if (review?.startFen !== line.startFen) return null;
  let same = 0;
  while (same < review.moves.length && same < line.moves.length && review.moves[same] === line.moves[same]!.uci) same++;
  if (same === review.moves.length && same === line.moves.length) return review;
  return {
    ...review,
    moves: line.moves.map((move) => move.uci),
    complete: false,
    evidence: {
      positions: Array.from({ length: line.moves.length + 1 }, (_, ply) => (ply <= same ? (review.evidence.positions[ply] ?? null) : null)),
      accepted: Object.fromEntries(Object.entries(review.evidence.accepted).filter(([ply]) => Number(ply) <= same)),
    },
  };
}

let controller: AbortController | null = null;
let working = false;

const analysedShare = ({ positions }: GameEvidence) => positions.filter((position) => position !== null).length / Math.max(1, positions.length);

/** Turns evidence into the figures the library lists, with the classification limits that apply to the game now. */
async function summaryFor(record: GameRecord, review: Pick<ReviewRecord, 'evidence' | 'settings'>): Promise<ReviewSummary> {
  const { tree } = readRecord(record);
  const line = lineOfTree(tree);
  const { evidence } = review;
  const { bookPlies, opening } = followBook(await loadBook(), Array.from({ length: line.moves.length + 1 }, (_, ply) => fenAt(line, ply)));
  const config = atLevel(useSettings.getState().classification, levelOf(record.headers));
  const verdicts = classifyGame({ line, evidence, bookPlies, config });
  return summarize({
    line,
    evidence,
    verdicts,
    stats: gameStatistics(line, evidence, verdicts),
    config,
    opening,
    clocks: gameNodes(tree).slice(1).map((node) => node.clock),
    depth: review.settings.depth,
    now: record.review?.finishedAt ?? Date.now(),
  });
}

/** Computes the stored figures of a reviewed game again. False when there is nothing to compute them from. */
export async function refreshFigures(game: GameRecord): Promise<boolean> {
  const review = await library.review(game.id);
  if (!review) return false;
  await useLibrary.getState().update(game.id, { review: await summaryFor(game, review) });
  return true;
}

/**
 * Recomputes the stored figures of reviewed games, after the classification limits or the formulas have
 * changed. The engine is not needed for this. Games are done one by one, so the page stays responsive.
 */
async function refreshSummaries(isOutdated: (summary: ReviewSummary) => boolean, signal?: AbortSignal): Promise<number> {
  let refreshed = 0;
  for (const game of useLibrary.getState().games ?? []) {
    if (signal?.aborted) break;
    if (!game.review || !isOutdated(game.review)) continue;
    if (await refreshFigures(game)) refreshed++;
    await new Promise((resolve) => setTimeout(resolve));
  }
  return refreshed;
}

/** Brings figures up to date that an earlier version of the app has stored. */
export const refreshOldFigures = (): Promise<number> => refreshSummaries(({ formulas }) => formulas !== FORMULAS);

const REFRESH_DELAY_MS = 900;

/** Keeps the stored figures in step with the classification limits, a moment after the last change. */
export function watchClassification(onRefreshed: (games: number) => void): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let running: AbortController | null = null;
  const unsubscribe = useSettings.subscribe((state, previous) => {
    if (state.classification === previous.classification) return;
    if (timer !== null) clearTimeout(timer);
    running?.abort();
    const controller = new AbortController();
    running = controller;
    timer = setTimeout(() => {
      void refreshSummaries(() => true, controller.signal).then((games) => {
        if (games > 0 && !controller.signal.aborted) onRefreshed(games);
      });
    }, REFRESH_DELAY_MS);
  });
  return () => {
    unsubscribe();
    if (timer !== null) clearTimeout(timer);
    running?.abort();
  };
}

async function reviewGame(gameId: string, signal: AbortSignal): Promise<void> {
  const record = await library.get(gameId);
  if (!record) return;
  const { tree } = readRecord(record);
  const line = lineOfTree(tree);
  const { review: preferences, engine } = useSettings.getState();
  const settings: ReviewSettings = reviewSettings(preferences);
  const known = await storedReview(gameId, line);
  // Evidence from a weaker setting is not mixed with stronger evidence.
  const previous = known && known.settings.depth >= settings.depth && known.settings.multiPv >= settings.multiPv ? known : null;
  if (previous?.complete) return;

  const size = Math.min(preferences.engines || autoEngines(engine.net), line.moves.length + 1);
  const pool = new EnginePool(() => workerTransport(engine.net === 'lite' ? 'lite' : 'single', ENGINE_BASE), size, { hashMb: 16 });
  const engineName = engine.net === 'lite' ? 'Stockfish 18 lite' : 'Stockfish 18';
  const save = async (evidence: GameEvidence, complete: boolean): Promise<void> => {
    // A finished review is only replaced by another finished one.
    if (!complete && known?.complete) return;
    await library.saveReview({
      gameId,
      moves: line.moves.map((move) => move.uci),
      startFen: line.startFen,
      engine: engineName,
      settings: previous?.settings ?? settings,
      evidence,
      complete,
      updatedAt: Date.now(),
    });
  };

  const empty: GameEvidence = { positions: Array<null>(line.moves.length + 1).fill(null), accepted: {} };
  let latest = previous?.evidence ?? empty;
  let lastSave = performance.now();
  let lastPublish = 0;
  const timeLeft = stageClock();
  useReviews.setState({ job: { gameId, line, evidence: latest, progress: null, remaining: null } });

  try {
    const { evidence, failed } = await runReview({
      line,
      settings,
      previous: previous?.evidence ?? null,
      searcher: pool,
      signal,
      onUpdate: (found, progress) => {
        latest = found;
        const now = performance.now();
        const remaining = timeLeft(progress, now);
        if (now - lastPublish > PUBLISH_EVERY_MS || progress.done === progress.total) {
          lastPublish = now;
          useReviews.setState({ job: { gameId, line, evidence: found, progress, remaining } });
        }
        if (now - lastSave > SAVE_EVERY_MS) {
          lastSave = now;
          void save(found, false);
          // Closing the page runs no clean-up, so the library learns about the progress on the way.
          if (!known?.complete) void useLibrary.getState().update(gameId, { progress: analysedShare(found) });
        }
      },
    });
    const complete = failed.length === 0;
    await save(evidence, complete);

    const summary = await summaryFor({ ...record, review: null }, { evidence, settings: previous?.settings ?? settings });
    await useLibrary.getState().update(gameId, { review: summary, progress: analysedShare(evidence) });
    if (!complete) throw new Error(`${failed.length} of ${line.moves.length + 1} positions could not be analysed. Start the review again to retry them.`);
  } catch (error) {
    await save(latest, false);
    if (!known?.complete) await useLibrary.getState().update(gameId, { progress: analysedShare(latest) });
    throw error;
  } finally {
    pool.dispose();
  }
}

async function work(): Promise<void> {
  if (working) return;
  working = true;
  try {
    for (let [gameId] = useReviews.getState().queue; gameId !== undefined; [gameId] = useReviews.getState().queue) {
      const current = gameId;
      controller = new AbortController();
      const { signal } = controller;
      useReviews.setState((state) => ({ queue: state.queue.slice(1), failures: Object.fromEntries(Object.entries(state.failures).filter(([id]) => id !== current)) }));
      try {
        await reviewGame(current, signal);
      } catch (error) {
        if (!signal.aborted) {
          useReviews.setState((state) => ({ failures: { ...state.failures, [current]: describeError(error) } }));
        }
      }
      useReviews.setState((state) => ({ job: null, revision: state.revision + 1 }));
    }
  } finally {
    working = false;
    controller = null;
  }
}

/** Puts games in line for a review. Games that are already waiting or running are not added twice. */
export function requestReview(gameIds: readonly string[]): void {
  useReviews.setState((state) => {
    const taken = new Set([...state.queue, state.job?.gameId]);
    const requested = new Set(gameIds);
    return {
      queue: [...state.queue, ...[...requested].filter((id) => !taken.has(id))],
      interrupted: state.interrupted.filter((id) => !requested.has(id)),
    };
  });
  void work();
}

/** Stops a review. What has been found so far is kept, and the review can be continued later. */
export function cancelReview(gameId: string): void {
  useReviews.setState((state) => ({ queue: state.queue.filter((id) => id !== gameId), interrupted: state.interrupted.filter((id) => id !== gameId) }));
  if (useReviews.getState().job?.gameId === gameId) controller?.abort();
}

export function cancelAllReviews(): void {
  useReviews.setState({ queue: [] });
  controller?.abort();
}
