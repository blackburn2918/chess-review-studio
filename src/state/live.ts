import { create } from 'zustand';
import { positionStatus } from '@/chess/position';
import type { Download } from '@/engine/file';
import { LiveAnalysis, type LiveConfig, type LiveState } from '@/engine/live';
import { canUseThreads, watchDownloads, workerTransport } from '@/engine/transport';
import type { SearchLimit, SearchRequest } from '@/engine/types';
import { isHandheld } from './device';
import type { EngineSettings, LiveSettings } from './settings';

export const ENGINE_BASE = import.meta.env.BASE_URL;

/** Half the logical cores: the other half is mostly hyper-threads, and the page needs some as well. */
export const autoThreads = (): number => Math.max(1, Math.min(8, Math.floor((navigator.hardwareConcurrency || 2) / 2)));

export function liveConfig({ net, threads, hashMb }: EngineSettings): LiveConfig {
  if (net === 'lite') return { build: 'lite', threads: 1, hashMb };
  return canUseThreads() ? { build: 'multi', threads: threads || autoThreads(), hashMb } : { build: 'single', threads: 1, hashMb };
}

/**
 * How long to look at one position. The depth alone is no limit: when a long forced line turns up, the last few
 * plies can take minutes on all threads. With depth 0 the user has asked for a search without an end.
 */
export function liveLimit({ depth, seconds }: Pick<LiveSettings, 'depth' | 'seconds'>): SearchLimit {
  if (depth === 0) return {};
  return seconds > 0 ? { depth, timeMs: seconds * 1000 } : { depth };
}

const initial: LiveState = {
  status: 'idle',
  fen: null,
  progress: null,
  cutShort: false,
  engineName: '',
  build: 'single',
  threads: 1,
  notice: null,
  error: null,
};

export const useLive = create<LiveState>()(() => initial);

/** The engine's file while it is on its way from a website. All engines of the page share it, those of a review as well. */
export const useDownload = create<{ download: Download | null }>()(() => ({ download: null }));
watchDownloads((download) => useDownload.setState({ download }));

let analysis: LiveAnalysis | null = null;

/** Analyses a position with the current settings. Finished games are not sent to the engine. */
export function analyseLive(engine: EngineSettings, live: LiveSettings, position: Pick<SearchRequest, 'fen' | 'history'>): void {
  const config = liveConfig(engine);
  analysis ??= new LiveAnalysis((build) => workerTransport(build, ENGINE_BASE), config, (state) => useLive.setState(state, true));
  analysis.configure(config);
  const { end } = positionStatus(position.fen);
  if (end && end.kind !== 'fifty-moves') {
    analysis.stop();
    return;
  }
  void analysis.analyse({ ...position, multiPv: live.lines, limit: liveLimit(live) });
}

/** On a phone the engine also gives its memory back: a review, which is the usual reason to stop, needs it. */
export function stopLive(): void {
  if (isHandheld()) analysis?.rest();
  else analysis?.stop();
}
