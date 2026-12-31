import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { START_FEN } from '@/chess/position';
import { EngineClient } from '@/engine/client';
import { EnginePool } from '@/engine/pool';
import type { EngineTransport } from '@/engine/transport';

/** An engine that answers at once, but only when its file is there. */
function engineWithFile() {
  let arrive: () => void = () => undefined;
  let there = false;
  const transport: EngineTransport = {
    onLine: null,
    onFailure: null,
    loaded: new Promise<void>((resolve) => {
      arrive = () => {
        there = true;
        resolve();
      };
    }),
    send: (command) => {
      const reply = { uci: 'uciok', isready: 'readyok' }[command];
      if (there && reply) setTimeout(() => transport.onLine?.(reply));
    },
    close: vi.fn(() => {
      transport.onLine = null;
      transport.onFailure = null;
    }),
  };
  return { transport, arrive };
}

/** Follows a start to its end. */
function outcomeOf(start: Promise<void>) {
  const outcome = { is: 'loading' };
  start.then(() => (outcome.is = 'running'), (error: unknown) => (outcome.is = String(error)));
  return outcome;
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe('an engine whose file is still on its way', () => {
  it('has all the time it needs, because the time for starting counts from when the file is there', async () => {
    const { transport, arrive } = engineWithFile();
    const outcome = outcomeOf(new EngineClient(() => transport, { startTimeoutMs: 1_000 }).start());
    await vi.advanceTimersByTimeAsync(600_000);
    expect(outcome.is).toBe('loading');
    arrive();
    await vi.advanceTimersByTimeAsync(10);
    expect(outcome.is).toBe('running');
  });

  it('is noticed when it dies, or is shut down, while it waits', async () => {
    const dying = engineWithFile();
    const died = outcomeOf(new EngineClient(() => dying.transport).start());
    await vi.advanceTimersByTimeAsync(10);
    dying.transport.onFailure!(new Error('out of memory'));
    await vi.advanceTimersByTimeAsync(10);
    expect(died.is).toBe('EngineError: out of memory');

    const client = new EngineClient(() => engineWithFile().transport);
    const closed = outcomeOf(client.start());
    await vi.advanceTimersByTimeAsync(10);
    client.dispose();
    await vi.advanceTimersByTimeAsync(10);
    expect(closed.is).toBe('EngineError: The engine was shut down');
  });

  it('does not keep a review from stopping', async () => {
    const pool = new EnginePool(() => engineWithFile().transport, 2);
    const controller = new AbortController();
    const requests = [1, 2, 3].map(() => ({ fen: START_FEN, multiPv: 1, limit: { depth: 1 } }));
    const outcome = outcomeOf(pool.run(requests, { signal: controller.signal, onResult: () => undefined, onFailure: () => undefined }));
    await vi.advanceTimersByTimeAsync(1_000);
    expect(outcome.is).toBe('loading');
    controller.abort();
    await vi.advanceTimersByTimeAsync(10);
    expect(outcome.is).toContain('AbortError');
    pool.dispose();
  });

  it('goes on loading for the next search when only one search was given up', async () => {
    const { transport, arrive } = engineWithFile();
    const client = new EngineClient(() => transport);
    const controller = new AbortController();
    const first = outcomeOf(client.ready(controller.signal));
    await vi.advanceTimersByTimeAsync(10);
    controller.abort();
    const second = outcomeOf(client.ready());
    await vi.advanceTimersByTimeAsync(10);
    expect(first.is).toContain('AbortError');
    expect(second.is).toBe('loading');
    arrive();
    await vi.advanceTimersByTimeAsync(10);
    expect(second.is).toBe('running');
  });

  it('does not disturb the next one when its file comes after all', async () => {
    const engines = [engineWithFile(), engineWithFile()];
    let started = 0;
    const client = new EngineClient(() => engines[started++]!.transport, { attempts: 2, startTimeoutMs: 1_000 });
    const outcome = outcomeOf(client.ready());
    await vi.advanceTimersByTimeAsync(10);
    engines[0]!.transport.onFailure!(new Error('crash'));
    await vi.advanceTimersByTimeAsync(500);
    expect(started).toBe(2);
    engines[0]!.arrive();
    await vi.advanceTimersByTimeAsync(10);
    // The second engine still has to be able to say that it died.
    engines[1]!.transport.onFailure!(new Error('second crash'));
    await vi.advanceTimersByTimeAsync(10);
    expect(outcome.is).toBe('EngineError: second crash');
  });
});
