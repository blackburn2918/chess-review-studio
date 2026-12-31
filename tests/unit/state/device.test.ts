// @vitest-environment happy-dom
import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';

/** The app as it starts on a device whose main pointer is a finger, or a mouse. */
async function on(pointer: 'finger' | 'mouse', { memory, cores = 8 }: { memory?: number; cores?: number } = {}) {
  vi.resetModules();
  localStorage.clear();
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(pointer: coarse)' && pointer === 'finger' }));
  vi.stubGlobal('navigator', { hardwareConcurrency: cores, ...(memory === undefined ? {} : { deviceMemory: memory }) });
  const { useSettings } = await import('@/state/settings');
  const { autoEngines } = await import('@/state/reviews');
  return { settings: useSettings, autoEngines };
}
afterEach(() => vi.unstubAllGlobals());

describe('a phone or a tablet', () => {
  it('starts with the small engine, and can be switched to the full one', async () => {
    const { settings } = await on('finger');
    expect(settings.getState().engine).toEqual({ net: 'lite', threads: 0, hashMb: 32 });
    settings.getState().updateGroup('engine', { net: 'full' });
    expect(settings.getState().engine.net).toBe('full');
    settings.getState().reset();
    expect(settings.getState().engine.net).toBe('lite');
  });

  it('runs few engines side by side, because it does not say how little memory a page may use', async () => {
    const { autoEngines } = await on('finger');
    expect([autoEngines('lite'), autoEngines('full')]).toEqual([2, 1]);
    const large = await on('finger', { memory: 8 });
    expect([large.autoEngines('lite'), large.autoEngines('full')]).toEqual([2, 1]);
    const single = await on('finger', { cores: 2 });
    expect(single.autoEngines('lite')).toBe(1);
  });
});

describe('a computer', () => {
  it('keeps the full engine, and as many of them as before', async () => {
    const { settings, autoEngines } = await on('mouse');
    expect(settings.getState().engine).toEqual({ net: 'full', threads: 0, hashMb: 128 });
    expect([autoEngines('full'), autoEngines('lite')]).toEqual([4, 4]);
    expect((await on('mouse', { memory: 4 })).autoEngines('full')).toBe(2);
    expect((await on('mouse', { memory: 2 })).autoEngines('full')).toBe(1);
  });
});
