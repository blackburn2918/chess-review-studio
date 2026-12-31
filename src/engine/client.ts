import { sideToMove, type Color } from '@/chess/position';
import type { EngineTransport, TransportFactory } from './transport';
import type { EngineLine, SearchProgress, SearchRequest, SearchResult } from './types';
import { goCommand, parseUciLine, positionCommand, type UciMessage, type UciOption } from './uci';

export type EngineErrorKind =
  /** The engine never became ready. */
  | 'start'
  /** It died while working. */
  | 'crash'
  /** It stopped answering. */
  | 'stalled'
  /** It was shut down on purpose. */
  | 'closed';

export class EngineError extends Error {
  readonly kind: EngineErrorKind;
  constructor(kind: EngineErrorKind, message: string) {
    super(message);
    this.name = 'EngineError';
    this.kind = kind;
  }
}

export interface ClientOptions {
  threads?: number;
  hashMb?: number;
  /** How long the engine may take to get ready once its file is there. */
  startTimeoutMs?: number;
  /**
   * Silence after which the engine is asked whether it is still there. As much silence again means it is not.
   * A search with a time limit may also run over by this much and no longer.
   */
  stallMs?: number;
  /** How often one search is tried before it is given up. */
  attempts?: number;
}

export interface SearchHooks {
  signal?: AbortSignal | undefined;
  onProgress?: ((progress: SearchProgress) => void) | undefined;
}

const DEFAULTS: Required<ClientOptions> = { threads: 1, hashMb: 16, startTimeoutMs: 60_000, stallMs: 20_000, attempts: 3 };
/** A search that was told to stop has to finish within this time. */
const STOP_TIMEOUT_MS = 4_000;

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Waits for something no longer than until the signal says stop. What was waited for goes on. */
function until<T>(promise: Promise<T>, signal: AbortSignal | undefined): Promise<T> {
  if (!signal) return promise;
  return new Promise((resolve, reject) => {
    const stop = () => reject(signal.reason as Error);
    signal.addEventListener('abort', stop, { once: true });
    void promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', stop));
  });
}

/**
 * One Stockfish process. Searches are queued: a new one never starts before the engine has reported the end
 * of the last one. After a crash or a stall the engine is restarted and the search is repeated.
 */
export class EngineClient {
  name = '';
  readonly options = new Map<string, UciOption>();
  /** Distinct "info string" lines. This is where the engine names the networks it loaded. */
  readonly notes = new Set<string>();
  restarts = 0;

  private readonly config: Required<ClientOptions>;
  private readonly connect: TransportFactory;
  private transport: EngineTransport | null = null;
  private starting: Promise<void> | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private listener: ((message: UciMessage) => void) | null = null;
  private onDeath: ((error: EngineError) => void) | null = null;
  private turn: Color = 'w';
  private multiPv = 1;
  private closed = false;
  private running = false;

  constructor(connect: TransportFactory, options: ClientOptions = {}) {
    this.connect = connect;
    this.config = { ...DEFAULTS, ...options };
  }

  /** Whether the engine is loaded and has not failed since. */
  get isRunning(): boolean {
    return this.running;
  }

  /** Loads the engine. Searching does this by itself; call it to load early or to test a build. */
  start(): Promise<void> {
    if (this.closed) return Promise.reject(new EngineError('closed', 'The engine was shut down'));
    this.starting ??= this.launch().catch((error: unknown) => {
      this.discard();
      const message = error instanceof Error ? error.message : String(error);
      throw error instanceof EngineError && error.kind === 'closed' ? error : new EngineError('start', message);
    });
    return this.starting;
  }

  search(request: SearchRequest, hooks: SearchHooks = {}): Promise<SearchResult> {
    const run = this.queue.then(() => this.searchPersistently(request, hooks));
    this.queue = run.catch(() => undefined);
    return run;
  }

  dispose(): void {
    this.closed = true;
    const { onDeath } = this;
    this.discard();
    onDeath?.(new EngineError('closed', 'The engine was shut down'));
  }

  private async launch(): Promise<void> {
    const transport = this.connect();
    this.transport = transport;
    transport.onLine = (text) => this.listener?.(parseUciLine(text, this.turn));
    transport.onFailure = (error) => this.onDeath?.(new EngineError('crash', error.message));

    if (transport.loaded) await this.arrival(transport.loaded);
    await this.exchange('uci', this.config.startTimeoutMs, (message) => {
      if (message.type === 'id' && message.field === 'name') this.name = message.value;
      if (message.type === 'option') this.options.set(message.option.name, message.option);
      return message.type === 'uciok';
    });
    const maxThreads = this.options.get('Threads')?.max ?? 1;
    transport.send(`setoption name Threads value ${Math.max(1, Math.min(this.config.threads, maxThreads))}`);
    transport.send(`setoption name Hash value ${this.config.hashMb}`);
    this.multiPv = 1;
    await this.exchange('isready', this.config.startTimeoutMs, (message) => message.type === 'readyok');
    this.running = true;
  }

  /** Waits for the engine's file, however long that takes. The engine can die or be shut down in the meantime. */
  private arrival(loaded: Promise<void>): Promise<void> {
    return new Promise((resolve, reject) => {
      const died = (error: EngineError) => reject(error);
      this.onDeath = died;
      void loaded.then(() => {
        // By now, another engine may have taken the place of this one.
        if (this.onDeath === died) this.onDeath = null;
        resolve();
      });
    });
  }

  /** Starts the engine if it is not running, with as many attempts as a search gets. */
  ready(signal?: AbortSignal): Promise<void> {
    return this.persist(signal, () => Promise.resolve());
  }

  private searchPersistently(request: SearchRequest, hooks: SearchHooks): Promise<SearchResult> {
    return this.persist(hooks.signal, () => this.searchOnce(request, hooks));
  }

  /** Does something with a running engine. When the engine fails, it is restarted and the work repeated. */
  private async persist<T>(signal: AbortSignal | undefined, work: () => Promise<T>): Promise<T> {
    for (let attempt = 1; ; attempt++) {
      signal?.throwIfAborted();
      try {
        // On a website the engine can still be on its way, which nobody has to wait for.
        await until(this.start(), signal);
        return await work();
      } catch (error) {
        if (!(error instanceof EngineError)) throw error;
        this.discard();
        signal?.throwIfAborted();
        if (this.closed || attempt >= this.config.attempts) throw error;
        this.restarts++;
        await pause(120 * attempt);
      }
    }
  }

  private async searchOnce(request: SearchRequest, { signal, onProgress }: SearchHooks): Promise<SearchResult> {
    const transport = this.transport;
    if (!transport) throw new EngineError('crash', 'The engine is not running');

    if (request.multiPv !== this.multiPv) {
      transport.send(`setoption name MultiPV value ${request.multiPv}`);
      this.multiPv = request.multiPv;
    }
    if (request.fresh) {
      transport.send('ucinewgame');
      await this.exchange('isready', this.config.stallMs, (message) => message.type === 'readyok');
    }
    signal?.throwIfAborted();

    this.turn = sideToMove(request.fen);
    transport.send(positionCommand(request));

    const lines = new Map<number, EngineLine>();
    const bestByDepth: string[] = [];
    let progress: SearchProgress = { lines: [], depth: 0, nodes: 0, nps: 0, timeMs: 0 };
    const stop = () => transport.send('stop');
    signal?.addEventListener('abort', stop, { once: true });
    // The part of the engine that answers questions can be alive while its search hangs. Only a search with a time
    // limit gives that away, because it has to end by itself.
    const { timeMs: allowed } = request.limit;
    const { stallMs } = this.config;
    const late = () => this.onDeath?.(new EngineError('stalled', `The search did not end at its limit of ${Math.round((allowed ?? 0) / 1000)} seconds`));
    const overdue = allowed === undefined ? undefined : setTimeout(late, allowed + stallMs);
    try {
      await this.exchange(
        goCommand(request.limit),
        stallMs,
        (message) => {
          if (message.type === 'info') {
            const { line, bound, nodes, nps, timeMs } = message;
            // A bound is an unfinished score. The exact one for the same depth follows.
            if (bound === null) {
              lines.set(line.rank, line);
              const best = line.pv[0];
              if (line.rank === 1 && best && line.depth > 0) {
                while (bestByDepth.length < line.depth - 1) bestByDepth.push(bestByDepth.at(-1) ?? best);
                bestByDepth[line.depth - 1] = best;
              }
            }
            progress = {
              lines: [...lines.values()].sort((a, b) => a.rank - b.rank),
              depth: lines.get(1)?.depth ?? 0,
              nodes: Math.max(nodes, progress.nodes),
              nps,
              timeMs,
            };
            if (bound === null) onProgress?.(progress);
          }
          return message.type === 'bestmove';
        },
        { signal },
      );
    } finally {
      clearTimeout(overdue);
      signal?.removeEventListener('abort', stop);
    }
    signal?.throwIfAborted();
    return { ...progress, bestByDepth };
  }

  /**
   * Sends a command and waits until `isLast` accepts a reply. Fails when the engine dies or goes silent.
   * A search can be silent for good reasons, so during one the engine is first asked whether it is alive.
   */
  private exchange(command: string, silenceMs: number, isLast: (message: UciMessage) => boolean, search?: { signal: AbortSignal | undefined }): Promise<void> {
    const stopSignal = search?.signal;
    return new Promise((resolve, reject) => {
      const { transport } = this;
      if (!transport) {
        reject(new EngineError('crash', 'The engine is not running'));
        return;
      }
      let timer: ReturnType<typeof setTimeout>;
      let asked = false;

      const settle = (action: () => void) => {
        clearTimeout(timer);
        stopSignal?.removeEventListener('abort', hurry);
        this.listener = null;
        this.onDeath = null;
        action();
      };
      const watch = (ms: number) => {
        clearTimeout(timer);
        timer = setTimeout(() => {
          if (search && !asked && !stopSignal?.aborted) {
            asked = true;
            transport.send('isready');
            watch(ms);
          } else {
            settle(() => reject(new EngineError('stalled', `No answer from the engine for ${Math.round(ms / 1000)} seconds`)));
          }
        }, ms);
      };
      const hurry = () => watch(STOP_TIMEOUT_MS);

      this.onDeath = (error) => settle(() => reject(error));
      this.listener = (message) => {
        asked = false;
        if (message.type === 'string') this.notes.add(message.text);
        if (isLast(message)) settle(resolve);
        else if (!stopSignal?.aborted) watch(silenceMs);
      };
      stopSignal?.addEventListener('abort', hurry, { once: true });
      watch(silenceMs);
      transport.send(command);
    });
  }

  private discard(): void {
    this.running = false;
    this.transport?.close();
    this.transport = null;
    this.starting = null;
    this.listener = null;
    this.onDeath = null;
  }
}
