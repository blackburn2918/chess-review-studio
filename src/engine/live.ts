import { EngineClient, EngineError } from './client';
import type { EngineBuild, EngineTransport } from './transport';
import type { SearchProgress, SearchRequest } from './types';

export type LiveStatus = 'idle' | 'starting' | 'thinking' | 'done' | 'failed';

export interface LiveState {
  status: LiveStatus;
  /** The position that `progress` belongs to. */
  fen: string | null;
  progress: SearchProgress | null;
  /** The search was ended by its time limit, before it reached the depth that was asked for. */
  cutShort: boolean;
  engineName: string;
  build: EngineBuild;
  threads: number;
  /** Why a smaller build is running than the one that was asked for. */
  notice: string | null;
  error: string | null;
}

export interface LiveConfig {
  build: EngineBuild;
  threads: number;
  hashMb: number;
}

const PUBLISH_EVERY_MS = 90;

/**
 * Analyses whatever position is on the board. Asking for a new position stops the search of the old one.
 * Falls back from the multi-threaded to the single-threaded full build when the browser cannot run threads.
 */
export class LiveAnalysis {
  private state: LiveState;
  private config: LiveConfig;
  private client: EngineClient | null = null;
  private current: AbortController | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private pending: Partial<LiveState> = {};
  private lastPublished = 0;
  private readonly connect: (build: EngineBuild) => EngineTransport;
  private publishState: (state: LiveState) => void;

  constructor(connect: (build: EngineBuild) => EngineTransport, config: LiveConfig, publish: (state: LiveState) => void) {
    this.connect = connect;
    this.config = config;
    this.publishState = publish;
    this.state = { status: 'idle', fen: null, progress: null, cutShort: false, engineName: '', build: config.build, threads: config.threads, notice: null, error: null };
  }

  /** Applies new engine settings. The engine restarts only when they really changed. */
  configure(config: LiveConfig): void {
    const same = config.build === this.config.build && config.threads === this.config.threads && config.hashMb === this.config.hashMb;
    if (same) return;
    this.config = config;
    this.shutDown();
    this.publish({ status: 'idle', progress: null, fen: null, notice: null, build: config.build, threads: config.threads });
  }

  async analyse(request: SearchRequest): Promise<void> {
    this.current?.abort();
    const controller = new AbortController();
    this.current = controller;
    const { signal } = controller;

    this.publish({ status: this.client ? 'thinking' : 'starting', fen: request.fen, progress: null, cutShort: false, error: null });
    try {
      const client = await this.ready();
      if (signal.aborted) return;
      this.publish({ status: 'thinking' });
      const result = await client.search(request, {
        signal,
        onProgress: (progress) => {
          if (!signal.aborted) this.publishSoon({ progress });
        },
      });
      this.publish({ status: 'done', progress: result, cutShort: result.depth < (request.limit.depth ?? 0) });
    } catch (error) {
      if (signal.aborted) return;
      this.publish({ status: 'failed', error: error instanceof Error ? error.message : String(error) });
    }
  }

  stop(): void {
    this.current?.abort();
    this.current = null;
    this.publish({ status: 'idle' });
  }

  /** Stops, and lets the engine go so that its memory is free. The next position starts a new one. */
  rest(): void {
    this.shutDown();
    this.publish({ status: 'idle' });
  }

  dispose(): void {
    this.shutDown();
    this.publishState = () => undefined;
  }

  private shutDown(): void {
    this.current?.abort();
    this.current = null;
    this.client?.dispose();
    this.client = null;
  }

  private async ready(): Promise<EngineClient> {
    if (this.client) {
      await this.client.start();
      return this.client;
    }
    const { build, threads, hashMb } = this.config;
    const client = new EngineClient(() => this.connect(build), { threads: build === 'multi' ? threads : 1, hashMb });
    this.client = client;
    try {
      await client.start();
    } catch (error) {
      client.dispose();
      if (this.client !== client) throw error;
      this.client = null;
      if (build !== 'multi' || !(error instanceof EngineError) || error.kind !== 'start') throw error;
      this.config = { ...this.config, build: 'single', threads: 1 };
      this.publish({ notice: `This browser could not start the multi-threaded engine (${error.message}). Using one thread instead.` });
      return this.ready();
    }
    this.publish({ engineName: client.name, build, threads: build === 'multi' ? threads : 1 });
    return client;
  }

  /** Engines report many times per second; the page does not need to redraw that often. */
  private publishSoon(change: Partial<LiveState>): void {
    this.pending = { ...this.pending, ...change };
    if (this.timer !== null) return;
    const wait = Math.max(0, PUBLISH_EVERY_MS - (performance.now() - this.lastPublished));
    this.timer = setTimeout(() => this.publish({}), wait);
  }

  private publish(change: Partial<LiveState>): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    this.lastPublished = performance.now();
    this.state = { ...this.state, ...this.pending, ...change };
    this.pending = {};
    this.publishState(this.state);
  }
}
