import { describe, expect, it } from 'vitest';
import { START_FEN } from '@/chess/position';
import { EnginePool } from '@/engine/pool';
import type { EngineTransport } from '@/engine/transport';

type Behaviour = 'works' | 'never starts' | 'dies in its first search';

function fakeEngine(behaviour: Behaviour): EngineTransport {
  const transport: EngineTransport = {
    onLine: null,
    onFailure: null,
    send: (command) => {
      if (behaviour === 'never starts') return;
      const reply = (line: string) => setTimeout(() => transport.onLine?.(line));
      if (command === 'uci') reply('uciok');
      if (command === 'isready') reply('readyok');
      if (!command.startsWith('go')) return;
      if (behaviour === 'dies in its first search') setTimeout(() => transport.onFailure?.(new Error('out of memory')), 60);
      else {
        reply('info depth 1 seldepth 1 multipv 1 score cp 20 nodes 20 nps 1000 time 1 pv e2e4');
        reply('bestmove e2e4');
      }
    },
    close: () => {
      transport.onLine = null;
      transport.onFailure = null;
    },
  };
  return transport;
}

/** A pool whose engines behave as listed, in the order in which they are started. The last entry repeats. */
function poolOf(behaviours: Behaviour[], size: number, options: ConstructorParameters<typeof EnginePool>[2] = {}) {
  let started = 0;
  return new EnginePool(() => fakeEngine(behaviours[Math.min(started++, behaviours.length - 1)]!), size, options);
}

const requests = Array.from({ length: 6 }, () => ({ fen: START_FEN, multiPv: 1, limit: { depth: 1 } }));

async function run(pool: EnginePool) {
  const done: number[] = [];
  const failed: number[] = [];
  try {
    await pool.run(requests, { onResult: (index) => done.push(index), onFailure: (index) => failed.push(index) });
  } finally {
    pool.dispose();
  }
  return { done: done.sort(), failed };
}

describe('a pool with an engine that fails', () => {
  it('does not wait for an engine that never starts', async () => {
    const pool = poolOf(['works', 'never starts', 'works'], 3, { startTimeoutMs: 60_000 });
    expect(await run(pool)).toEqual({ done: [0, 1, 2, 3, 4, 5], failed: [] });
  }, 2000);

  it('gives the search of an engine that is lost for good to the others, even when they are done', async () => {
    const pool = poolOf(['works', 'dies in its first search', 'works', 'never starts'], 3, { startTimeoutMs: 30, attempts: 2 });
    expect(await run(pool)).toEqual({ done: [0, 1, 2, 3, 4, 5], failed: [] });
  }, 2000);

  it('calls in the others when the first engines fail', async () => {
    const pool = poolOf(['never starts', 'works'], 2, { startTimeoutMs: 30, attempts: 1 });
    const done: number[] = [];
    await pool.run(requests.slice(0, 1), { onResult: (index) => done.push(index), onFailure: () => undefined });
    pool.dispose();
    expect(done).toEqual([0]);
  }, 2000);
});
