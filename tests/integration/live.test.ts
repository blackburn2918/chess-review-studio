import { afterEach, describe, expect, it } from 'vitest';
import { applyLine, START_FEN } from '@/chess/position';
import { LiveAnalysis, type LiveConfig, type LiveState } from '@/engine/live';
import type { EngineBuild } from '@/engine/transport';
import { liveLimit } from '@/state/live';
import { nodeEngine } from '../support/nodeEngine';

const FILES: Record<EngineBuild, string> = { multi: 'stockfish-18', single: 'stockfish-18-single', lite: 'stockfish-18-lite-single' };
const AFTER_E4 = applyLine(START_FEN, ['e2e4'])[0]!.after;
let live: LiveAnalysis | null = null;
afterEach(() => live?.dispose());

function setup(config: LiveConfig, connect = (build: EngineBuild) => nodeEngine(FILES[build])) {
  const states: LiveState[] = [];
  const analysis = new LiveAnalysis(connect, config, (state) => states.push(state));
  live = analysis;
  const until = async (accept: (state: LiveState) => boolean) => {
    const started = Date.now();
    while (!states.some(accept)) {
      if (Date.now() - started > 45_000) throw new Error(`Timed out. Last state: ${JSON.stringify(states.at(-1))}`);
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    return states.find(accept)!;
  };
  return { analysis, states, until };
}

describe('live analysis', () => {
  it('uses several threads and reports rising depth', async () => {
    const { analysis, states, until } = setup({ build: 'multi', threads: 2, hashMb: 16 });
    void analysis.analyse({ fen: START_FEN, multiPv: 3, limit: { depth: 14 } });
    const done = await until((state) => state.status === 'done');
    expect(done).toMatchObject({ build: 'multi', threads: 2, notice: null, error: null });
    expect(done.engineName).toContain('Multithreaded');
    expect(done.progress!.lines).toHaveLength(3);
    const depths = states.flatMap((state) => state.progress?.depth ?? []);
    expect(depths).toEqual([...depths].sort((a, b) => a - b));
  });

  it('falls back to one thread when the threaded build cannot start, and says so', async () => {
    const { analysis, until } = setup({ build: 'multi', threads: 4, hashMb: 16 }, (build) => nodeEngine(build === 'multi' ? 'no-such-engine' : FILES[build]));
    void analysis.analyse({ fen: START_FEN, multiPv: 1, limit: { depth: 10 } });
    const done = await until((state) => state.status === 'done');
    expect(done).toMatchObject({ build: 'single', threads: 1, error: null });
    expect(done.notice).toContain('one thread');
    expect(done.progress!.depth).toBe(10);
  });

  it('never shows results of the previous position after switching to a new one', async () => {
    const { analysis, states, until } = setup({ build: 'single', threads: 1, hashMb: 16 });
    void analysis.analyse({ fen: START_FEN, multiPv: 1, limit: {} });
    await until((state) => (state.progress?.depth ?? 0) >= 8);
    const switched = states.length;
    void analysis.analyse({ fen: AFTER_E4, multiPv: 2, limit: { depth: 11 } });
    await until((state) => state.status === 'done');
    for (const state of states.slice(switched)) {
      expect(state.fen).toBe(AFTER_E4);
      for (const line of state.progress?.lines ?? []) expect(applyLine(AFTER_E4, line.pv.slice(0, 3)).length).toBe(Math.min(3, line.pv.length));
    }
  });

  it('stops on request and can go on afterwards', async () => {
    const { analysis, states, until } = setup({ build: 'single', threads: 1, hashMb: 16 });
    void analysis.analyse({ fen: START_FEN, multiPv: 1, limit: {} });
    await until((state) => (state.progress?.depth ?? 0) >= 6);
    analysis.stop();
    const count = states.length;
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(states).toHaveLength(count);
    expect(states.at(-1)!.status).toBe('idle');
    void analysis.analyse({ fen: AFTER_E4, multiPv: 1, limit: { depth: 9 } });
    await until((state) => state.status === 'done');
  });

  it('ends a search that would take minutes to reach its depth', async () => {
    const { analysis, until } = setup({ build: 'multi', threads: 4, hashMb: 64 });
    // Kasparov – Topalov 1999 after 26.Qxd4+. Two legal moves, but depth 24 can take ten minutes on eight threads.
    const kingHunt = 'b2r3r/4Rp1p/pk1q1np1/Np1P4/3Q4/P4PPB/1PP4P/1K6 b - - 0 26';
    const started = Date.now();
    void analysis.analyse({ fen: kingHunt, multiPv: 3, limit: liveLimit({ depth: 24, seconds: 2 }) });
    const done = await until((state) => state.status === 'done');
    expect(Date.now() - started).toBeLessThan(15_000);
    expect(done.cutShort).toBe(true);
    expect(done.progress!.depth).toBeGreaterThan(8);
    expect(done.progress!.depth).toBeLessThan(24);
    expect(done.progress!.lines).toHaveLength(2);

    void analysis.analyse({ fen: START_FEN, multiPv: 1, limit: liveLimit({ depth: 10, seconds: 20 }) });
    expect(await until((state) => state.status === 'done' && state.fen === START_FEN)).toMatchObject({ cutShort: false });
  });

  it('reports a failure instead of waiting forever', async () => {
    const { analysis, until } = setup({ build: 'single', threads: 1, hashMb: 16 }, () => nodeEngine('no-such-engine'));
    void analysis.analyse({ fen: START_FEN, multiPv: 1, limit: { depth: 5 } });
    expect((await until((state) => state.status === 'failed')).error).toBeTruthy();
  });
});
