import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { engineFile, forgetEngineFile, type Download } from '@/engine/file';

const ADDRESS = 'https://someone.github.io/app/engine/stockfish.wasm?v=2';
const FILE = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0]);
const answer = (init: ResponseInit = {}) => new Response(FILE, { headers: { 'Content-Type': 'application/wasm', 'Content-Length': String(FILE.length) }, ...init });

/** What the page has stored, and a storage that behaves like the browser's. */
let kept: Map<string, { body: ArrayBuffer; headers: [string, string][] }>;
const storage = {
  match: (address: string) => {
    const entry = kept.get(address);
    return Promise.resolve(entry && new Response(entry.body, { headers: entry.headers }));
  },
  put: async (address: string, response: Response) => void kept.set(address, { body: await response.arrayBuffer(), headers: [...response.headers] }),
  delete: (request: Request | string) => Promise.resolve(kept.delete(typeof request === 'string' ? request : request.url)),
  keys: () => Promise.resolve([...kept.keys()].map((address) => new Request(address))),
};
const network = vi.fn(() => Promise.resolve(answer()));
const bytes = async (response: Response) => new Uint8Array(await response.arrayBuffer());

beforeEach(() => {
  kept = new Map();
  network.mockReset().mockImplementation(() => Promise.resolve(answer()));
  vi.stubGlobal('fetch', network);
  vi.stubGlobal('location', { hostname: 'someone.github.io' });
  vi.stubGlobal('caches', { open: vi.fn(() => Promise.resolve(storage)) });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('the engine file on a website', () => {
  it('comes from the network once, and from then on from the page itself', async () => {
    const first = await engineFile(ADDRESS);
    expect(await bytes(first)).toEqual(FILE);
    const second = await engineFile(ADDRESS);
    expect(await bytes(second)).toEqual(FILE);
    // Without this type the browser does not compile the file while it reads it.
    expect(second.headers.get('Content-Type')).toBe('application/wasm');
    expect(network).toHaveBeenCalledTimes(1);
  });

  it('replaces the file of an older version', async () => {
    await engineFile(ADDRESS.replace('v=2', 'v=1'));
    await engineFile(ADDRESS.replace('stockfish', 'other'));
    await engineFile(ADDRESS);
    expect([...kept.keys()]).toEqual([ADDRESS.replace('stockfish', 'other'), ADDRESS]);
  });

  it('is loaded again after it has been forgotten', async () => {
    await engineFile(ADDRESS);
    await forgetEngineFile(ADDRESS);
    await engineFile(ADDRESS);
    expect(network).toHaveBeenCalledTimes(2);
  });

  it('is used without being kept when the browser refuses to store it', async () => {
    vi.stubGlobal('caches', { open: () => Promise.reject(new Error('private window')) });
    expect(await bytes(await engineFile(ADDRESS))).toEqual(FILE);
    vi.stubGlobal('caches', { open: () => Promise.resolve({ ...storage, put: () => Promise.reject(new DOMException('no room', 'QuotaExceededError')) }) });
    expect(await bytes(await engineFile(ADDRESS))).toEqual(FILE);
    vi.stubGlobal('caches', undefined);
    expect(await bytes(await engineFile(ADDRESS))).toEqual(FILE);
  });

  it('is not kept when it is not there', async () => {
    network.mockImplementation(() => Promise.resolve(answer({ status: 404 })));
    expect((await engineFile(ADDRESS)).status).toBe(404);
    expect(kept.size).toBe(0);
  });

  it('says how far it is, and when it is done', async () => {
    const seen: (Download | null)[] = [];
    await engineFile(ADDRESS, (download) => seen.push(download));
    expect(seen).toEqual([{ received: 0, total: 8 }, { received: 8, total: 8 }, null]);
    seen.length = 0;
    await engineFile(ADDRESS, (download) => seen.push(download));
    expect(seen).toEqual([]);
  });

  it('does not take the size of a packed file for that of the file', async () => {
    network.mockImplementation(() => Promise.resolve(answer({ headers: { 'Content-Type': 'application/wasm', 'Content-Encoding': 'gzip', 'Content-Length': '3' } })));
    const seen: (Download | null)[] = [];
    await engineFile(ADDRESS, (download) => seen.push(download));
    expect(seen[1]).toEqual({ received: 8, total: null });
  });

  it('is given up when nothing arrives for a while, but not because it takes long', async () => {
    vi.useFakeTimers();
    let send: ReadableStreamDefaultController<Uint8Array> | undefined;
    network.mockImplementation(() => Promise.resolve(new Response(new ReadableStream<Uint8Array>({ start: (controller) => void (send = controller) }), { headers: { 'Content-Type': 'application/wasm' } })));
    const seen: (Download | null)[] = [];
    let result = 'loading';
    void engineFile(ADDRESS, (download) => seen.push(download)).then(() => (result = 'there'), () => (result = 'failed'));
    for (let minute = 0; minute < 6; minute++) {
      await vi.advanceTimersByTimeAsync(20_000);
      send!.enqueue(FILE);
      await vi.advanceTimersByTimeAsync(20_000);
    }
    expect(result).toBe('loading');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(result).toBe('failed');
    expect(seen.at(-1)).toBeNull();
    expect(kept.size).toBe(0);
  });
});

describe('the engine file on the own computer, or inside of the Android app', () => {
  it.each(['localhost', 'appassets.androidplatform.net'])('is read from there every time, without a copy in the browser (%s)', async (hostname) => {
    vi.stubGlobal('location', { hostname });
    const seen: (Download | null)[] = [];
    for (let visit = 0; visit < 2; visit++) expect(await bytes(await engineFile(ADDRESS, (download) => seen.push(download)))).toEqual(FILE);
    expect(network).toHaveBeenCalledTimes(2);
    expect(kept.size).toBe(0);
    expect(seen).toEqual([]);
  });
});
