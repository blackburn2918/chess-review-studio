import { afterEach, describe, expect, it } from 'vitest';
import { applyLine, START_FEN } from '@/chess/position';
import { EngineClient, EngineError, type ClientOptions } from '@/engine/client';
import { EnginePool } from '@/engine/pool';
import type { EngineTransport } from '@/engine/transport';
import type { SearchRequest } from '@/engine/types';
import { BENCH_POSITIONS, BENCH_SIGNATURE } from '../support/benchPositions';
import { nodeEngine, processes } from '../support/nodeEngine';

const open: { dispose(): void }[] = [];
const client = (options?: ClientOptions, connect: () => EngineTransport = nodeEngine) => {
  const engine = new EngineClient(connect, options);
  open.push(engine);
  return engine;
};
const request = (fen: string, change: Partial<SearchRequest> = {}): SearchRequest => ({ fen, multiPv: 1, limit: { depth: 10 }, ...change });

afterEach(() => {
  for (const engine of open.splice(0)) engine.dispose();
  processes.length = 0;
});

describe('Stockfish 18 through the app client', () => {
  it('identifies itself and loads both official networks', async () => {
    const engine = client();
    await engine.start();
    expect(engine.name).toMatch(/^Stockfish 18\b/);
    expect(engine.options.get('EvalFile')?.default).toBe('nn-c288c895ea92.nnue');
    expect(engine.options.get('EvalFileSmall')?.default).toBe('nn-37f18f62d772.nnue');
    await engine.search(request(START_FEN));
    expect([...engine.notes].join('\n')).toContain('NNUE evaluation using nn-c288c895ea92.nnue');
  });

  it('visits exactly as many nodes as the official release on the official bench', async () => {
    const wire = nodeEngine();
    const reply = (last: RegExp, command: string) =>
      new Promise<string>((resolve) => {
        let info = '';
        wire.onLine = (line) => {
          if (/ nodes \d+/.test(line) && !/bound|currmove/.test(line)) info = line;
          if (last.test(line)) resolve(info);
        };
        wire.send(command);
      });
    await reply(/^uciok/, 'uci');
    wire.send('setoption name Threads value 1');
    wire.send('setoption name Hash value 16');
    wire.send('ucinewgame');
    await reply(/^readyok/, 'isready');
    let nodes = 0;
    for (const entry of BENCH_POSITIONS) {
      if (typeof entry === 'string') {
        wire.send(`position fen ${entry}`);
        nodes += Number(/ nodes (\d+)/.exec(await reply(/^bestmove/, 'go depth 13'))?.[1] ?? 0);
      } else {
        wire.send(`setoption name UCI_Chess960 value ${entry.chess960}`);
      }
    }
    wire.close();
    expect(nodes).toBe(BENCH_SIGNATURE);
  });

  it("finds mates and reports them from White's side", async () => {
    const engine = client();
    const white = await engine.search(request('6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1'));
    expect(white.lines[0]).toMatchObject({ score: { kind: 'mate', moves: 1 } });
    expect(white.lines[0]?.pv[0]).toBe('d1d8');
    const black = await engine.search(request('3r2k1/5ppp/8/8/8/8/5PPP/6K1 b - - 0 1'));
    expect(black.lines[0]).toMatchObject({ score: { kind: 'mate', moves: -1 } });
  });

  it('returns ranked, legal lines for MultiPV, and never more than there are legal moves', async () => {
    const engine = client();
    const result = await engine.search(request(START_FEN, { multiPv: 4, limit: { depth: 12 } }));
    expect(result.lines.map((line) => line.rank)).toEqual([1, 2, 3, 4]);
    expect(new Set(result.lines.map((line) => line.pv[0])).size).toBe(4);
    for (const line of result.lines) expect(applyLine(START_FEN, line.pv)).toHaveLength(line.pv.length);
    expect(result.depth).toBe(12);
    expect(result.bestByDepth).toHaveLength(12);
    expect(result.bestByDepth.at(-1)).toBe(result.lines[0]?.pv[0]);

    const only = await engine.search(request('k7/8/1K6/8/8/8/8/7R b - - 0 1', { multiPv: 4 }));
    expect(only.lines).toHaveLength(1);
  });

  it('gives the same answer every time for a fresh single-threaded search', async () => {
    const fen = 'r1bq1rk1/ppp1nppp/4n3/3p3Q/3P4/1BP1B3/PP1N2PP/R4RK1 w - - 1 16';
    const [a, b] = [client(), client()];
    await b.search(request(START_FEN, { limit: { depth: 14 } }));
    const search = request(fen, { multiPv: 3, limit: { depth: 13 }, fresh: true });
    const [first, second] = await Promise.all([a.search(search), b.search(search)]);
    expect(second.nodes).toBe(first.nodes);
    expect(second.lines).toEqual(first.lines);
  });

  it('sees a draw by repetition only when it is given the game history', async () => {
    // White wins easily, but Ra2 would repeat a position for the third time.
    const start = '7k/8/8/8/8/8/8/R5K1 w - - 0 1';
    const shuffle = ['a1a2', 'h8g8', 'a2a1', 'g8h8'];
    const moves = [...shuffle, ...shuffle];
    const fen = applyLine(start, moves).at(-1)!.after;
    const engine = client();
    const scoreOfRa2 = async (history?: SearchRequest['history']) => {
      const { lines } = await engine.search(request(fen, { multiPv: 30, fresh: true, ...(history ? { history } : {}) }));
      return lines.find((line) => line.pv[0] === 'a1a2')?.score;
    };
    expect(await scoreOfRa2({ fen: start, moves })).toEqual({ kind: 'cp', value: 0 });
    const unaware = await scoreOfRa2();
    expect(unaware?.kind === 'mate' ? unaware.moves : unaware?.kind === 'cp' ? unaware.value : 0).toBeGreaterThan(0);
  });
});

describe('interruptions', () => {
  it('stops an endless search at once and is ready for the next one', async () => {
    const engine = client();
    await engine.start();
    const controller = new AbortController();
    const endless = engine.search(request(START_FEN, { limit: {} }), { signal: controller.signal });
    setTimeout(() => controller.abort(), 400);
    const stopped = Date.now() + 400;
    await expect(endless).rejects.toMatchObject({ name: 'AbortError' });
    expect(Date.now() - stopped).toBeLessThan(1500);
    const next = await engine.search(request('6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1'));
    expect(next.lines[0]?.pv[0]).toBe('d1d8');
    expect(engine.restarts).toBe(0);
  });

  it('skips a queued search that was cancelled before it began', async () => {
    const engine = client();
    const controller = new AbortController();
    const first = engine.search(request(START_FEN));
    const second = engine.search(request(START_FEN), { signal: controller.signal });
    controller.abort();
    await expect(second).rejects.toMatchObject({ name: 'AbortError' });
    await expect(first).resolves.toMatchObject({ depth: 10 });
  });

  it('restarts after a crash in the middle of a search and still delivers the result', async () => {
    const engine = client();
    await engine.start();
    // Killed as soon as it is visibly at work, long before it could be done.
    const search = engine.search(request(START_FEN, { limit: { depth: 18 } }), {
      onProgress: ({ depth }) => {
        if (depth === 5) processes[0]?.kill('SIGKILL');
      },
    });
    await expect(search).resolves.toMatchObject({ depth: 18 });
    expect(engine.restarts).toBe(1);
    expect(processes).toHaveLength(2);
  });

  it('restarts an engine that has gone silent', async () => {
    let started = 0;
    const engine = client({ stallMs: 500 }, () => {
      const wire = nodeEngine();
      if (++started > 1) return wire;
      const send = wire.send;
      // The first engine accepts "go" but never hears it, like a process that hangs.
      wire.send = (command) => {
        if (!command.startsWith('go')) send(command);
        if (command.startsWith('go')) wire.send = () => undefined;
      };
      return wire;
    });
    await expect(engine.search(request(START_FEN))).resolves.toMatchObject({ depth: 10 });
    expect(started).toBe(2);
  });

  it('restarts an engine that still answers while its search hangs', async () => {
    let started = 0;
    const engine = client({ stallMs: 300 }, () => {
      const wire = nodeEngine();
      if (++started > 1) return wire;
      const send = wire.send;
      // The first engine never begins the search, but goes on answering "isready".
      wire.send = (command) => {
        if (!command.startsWith('go')) send(command);
      };
      return wire;
    });
    await expect(engine.search(request(START_FEN, { limit: { depth: 10, timeMs: 1000 } }))).resolves.toMatchObject({ depth: 10 });
    expect(started).toBe(2);
  }, 15_000);

  it('keeps waiting for a quiet but healthy search', async () => {
    const engine = client({ stallMs: 150 });
    const result = await engine.search(request('r1bq1rk1/ppp1nppp/4n3/3p3Q/3P4/1BP1B3/PP1N2PP/R4RK1 w - - 1 16', { limit: { depth: 19 }, multiPv: 2 }));
    expect(result.depth).toBe(19);
    expect(engine.restarts).toBe(0);
  });

  it('gives up with a clear error when the engine cannot start', async () => {
    const engine = client({ attempts: 2, startTimeoutMs: 3000 }, () => nodeEngine('no-such-engine'));
    const failure = await engine.search(request(START_FEN)).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(EngineError);
    expect(failure).toMatchObject({ kind: 'start' });
  });

  it('rejects pending work when it is shut down', async () => {
    const engine = client();
    await engine.start();
    const search = engine.search(request(START_FEN, { limit: {} }));
    setTimeout(() => engine.dispose(), 200);
    await expect(search).rejects.toMatchObject({ kind: 'closed' });
  });
});

describe('engine pool', () => {
  const fens = applyLine(START_FEN, ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5', 'a7a6', 'b5a4', 'g8f6']).map((move) => move.after);

  it('returns every result under its own index, even when an engine is killed on the way', async () => {
    const pool = new EnginePool(nodeEngine, 3);
    open.push(pool);
    const results = new Map<number, string[]>();
    let killed = false;
    await pool.run(fens.map((fen) => request(fen, { limit: { depth: 13 }, fresh: true })), {
      onResult: (index, result) => {
        results.set(index, result.lines[0]!.pv);
        if (!killed) {
          killed = true;
          processes[0]?.kill('SIGKILL');
        }
      },
      onFailure: (_, error) => {
        throw error;
      },
    });
    expect([...results.keys()].sort((a, b) => a - b)).toEqual(fens.map((_, index) => index));
    for (const [index, pv] of results) expect(applyLine(fens[index]!, pv).length).toBe(pv.length);
  });

  it('stops all engines when it is cancelled', async () => {
    const pool = new EnginePool(nodeEngine, 2);
    open.push(pool);
    const controller = new AbortController();
    setTimeout(() => controller.abort(), 900);
    const run = pool.run(fens.map((fen) => request(fen, { limit: { depth: 40 } })), {
      signal: controller.signal,
      onResult: () => undefined,
      onFailure: () => undefined,
    });
    await expect(run).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('rejects when no engine can be started at all', async () => {
    const pool = new EnginePool(() => nodeEngine('no-such-engine'), 2, { attempts: 1, startTimeoutMs: 3000 });
    open.push(pool);
    await expect(pool.run([request(START_FEN)], { onResult: () => undefined, onFailure: () => undefined })).rejects.toMatchObject({ kind: 'start' });
  });
});
