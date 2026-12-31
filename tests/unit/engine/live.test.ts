import { describe, expect, it, vi } from 'vitest';
import { START_FEN } from '@/chess/position';
import { LiveAnalysis, type LiveState } from '@/engine/live';
import type { EngineTransport } from '@/engine/transport';

/** Engines that answer at once and count how many of them are running. */
function engines() {
  const running = new Set<EngineTransport>();
  const connect = (): EngineTransport => {
    const transport: EngineTransport = {
      onLine: null,
      onFailure: null,
      send: (command) => {
        const reply = (line: string) => setTimeout(() => transport.onLine?.(line));
        if (command === 'uci') reply('uciok');
        if (command === 'isready') reply('readyok');
        if (command.startsWith('go')) {
          reply('info depth 1 seldepth 1 multipv 1 score cp 20 nodes 20 nps 1000 time 1 pv e2e4');
          reply('bestmove e2e4');
        }
      },
      close: () => void running.delete(transport),
    };
    running.add(transport);
    return transport;
  };
  return { running, connect };
}

describe('a live engine that has to make room', () => {
  it('is gone after a rest, and a new one looks at the next position', async () => {
    const { running, connect } = engines();
    const states: LiveState[] = [];
    const live = new LiveAnalysis(connect, { build: 'lite', threads: 1, hashMb: 16 }, (state) => states.push(state));
    const request = { fen: START_FEN, multiPv: 1, limit: { depth: 1 } };
    const isDone = () => expect(states.at(-1)?.status).toBe('done');

    void live.analyse(request);
    await vi.waitFor(isDone);
    // Stopping alone keeps the engine, so that it is there at once for the next position.
    live.stop();
    expect(running.size).toBe(1);
    live.rest();
    expect(running.size).toBe(0);
    expect(states.at(-1)?.status).toBe('idle');

    void live.analyse(request);
    await vi.waitFor(isDone);
    expect(running.size).toBe(1);
    // In the middle of its start, too.
    live.rest();
    void live.analyse(request);
    live.rest();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(running.size).toBe(0);
    expect(states.at(-1)).toMatchObject({ status: 'idle', error: null });
  });
});
