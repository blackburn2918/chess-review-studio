import { EngineClient, EngineError, type ClientOptions } from './client';
import type { TransportFactory } from './transport';
import type { SearchRequest, SearchResult } from './types';

export interface PoolHooks {
  signal?: AbortSignal | undefined;
  onResult: (index: number, result: SearchResult) => void;
  /** One search could not be completed. The others carry on. */
  onFailure: (index: number, error: EngineError) => void;
}

/**
 * Several engines that share a list of searches. Used for reviews, where every position is a separate
 * search: this is about four times faster than one engine with many threads (see docs/ARCHITECTURE.md).
 */
export class EnginePool {
  private readonly clients: EngineClient[];

  constructor(connect: TransportFactory, size: number, options: ClientOptions = {}) {
    this.clients = Array.from({ length: Math.max(1, size) }, () => new EngineClient(connect, options));
  }

  get restarts(): number {
    return this.clients.reduce((total, client) => total + client.restarts, 0);
  }

  /** Runs every search, starting them in order. Rejects when it is aborted or when no engine can be started. */
  async run(requests: readonly SearchRequest[], { signal, onResult, onFailure }: PoolHooks): Promise<void> {
    const waiting = requests.map((_, index) => index);
    let open = requests.length;
    let startError: EngineError | null = null;
    let finish: () => void = () => undefined;
    const finished = new Promise<void>((resolve) => (finish = resolve));
    const close = () => {
      if (--open === 0) finish();
    };

    /** Lets one engine take searches until none is left. False when the engine cannot be started. */
    const work = async (client: EngineClient): Promise<boolean> => {
      let index: number | undefined;
      try {
        // Without this, an engine that never starts would hold a search back until everyone else has gone home.
        await client.ready(signal);
        for (index = waiting.shift(); index !== undefined; index = waiting.shift()) {
          try {
            onResult(index, await client.search(requests[index]!, { signal }));
          } catch (error) {
            if (!(error instanceof EngineError) || error.kind === 'closed' || error.kind === 'start') throw error;
            onFailure(index, error);
          }
          close();
        }
        return true;
      } catch (error) {
        if (!(error instanceof EngineError) || error.kind !== 'start') throw error;
        // This engine is out, for example for lack of memory. Leave its work to the others.
        if (index !== undefined) waiting.unshift(index);
        startError = error;
        return false;
      }
    };

    // No more engines than there are searches, and those that run already first. The others step in when these fail.
    const reserve = [...this.clients].sort((a, b) => Number(b.isRunning) - Number(a.isRunning));
    let team = reserve.splice(0, Math.max(1, requests.length));
    while (open > 0 && team.length > 0) {
      const usable = await Promise.race([finished.then(() => null), Promise.all(team.map(work))]);
      if (usable) team = team.filter((_, index) => usable[index]);
      if (team.length === 0) team = reserve.splice(0, waiting.length);
    }
    signal?.throwIfAborted();
    if (open > 0) throw startError ?? new EngineError('start', 'No engine could be started');
  }

  dispose(): void {
    for (const client of this.clients) client.dispose();
  }
}
