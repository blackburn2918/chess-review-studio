import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const sent: unknown[][] = [];
const compileStreaming = vi.fn();

/** A fresh copy of the module, as after loading the page. */
async function load() {
  vi.resetModules();
  return import('@/engine/transport');
}
const objectsSent = () => sent.map((messages) => messages.filter((message) => typeof message === 'object'));

describe('loading the engine file', () => {
  beforeEach(() => {
    sent.length = 0;
    compileStreaming.mockReset();
    vi.stubGlobal('location', { href: 'http://localhost/', hostname: 'localhost' });
    vi.stubGlobal('fetch', vi.fn((address: string) => Promise.resolve(address)));
    vi.stubGlobal('WebAssembly', { compileStreaming });
    vi.stubGlobal('Worker', class {
      private readonly messages: unknown[] = [];
      constructor() {
        sent.push(this.messages);
      }
      postMessage(message: unknown) {
        this.messages.push(message);
      }
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('happens once, however many engines need it', async () => {
    const { workerTransport } = await load();
    const module = { name: 'compiled engine' };
    compileStreaming.mockResolvedValue(module);
    for (let engine = 0; engine < 4; engine++) workerTransport('single', '/');
    await vi.waitFor(() => expect(objectsSent()).toEqual(Array(4).fill([{ module }])));
    expect(fetch).toHaveBeenCalledTimes(1);

    workerTransport('multi', '/');
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('leaves it to the engine when it fails, and is tried again for the next one', async () => {
    const { workerTransport } = await load();
    compileStreaming.mockRejectedValueOnce(new Error('network')).mockResolvedValue('module');
    workerTransport('single', '/');
    await vi.waitFor(() => expect(objectsSent()).toEqual([[{ module: null }]]));
    workerTransport('single', '/');
    await vi.waitFor(() => expect(objectsSent()[1]).toEqual([{ module: 'module' }]));
  });

  it('asks for the version that the app was built with, so that a kept file is never an old one', async () => {
    const { workerTransport } = await load();
    compileStreaming.mockResolvedValue('module');
    workerTransport('lite', '/');
    expect(fetch).toHaveBeenCalledWith(expect.stringMatching(/\/engine\/stockfish-18-lite-single\.wasm\?v=18\.\d+\.\d+$/));
  });

  it('tells the client when the file is there, whether or not it could be used', async () => {
    const { workerTransport } = await load();
    let finish: (module: string) => void = () => undefined;
    compileStreaming.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    let there = false;
    void workerTransport('single', '/').loaded!.then(() => (there = true));
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(there).toBe(false);
    finish('module');
    await vi.waitFor(() => expect(there).toBe(true));

    compileStreaming.mockRejectedValueOnce(new Error('network'));
    await expect(workerTransport('multi', '/').loaded).resolves.toBeUndefined();
  });
});
