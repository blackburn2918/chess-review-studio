// @vitest-environment happy-dom
import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AndroidApp } from '@/state/device';

/** What the Android app offers to the page, for a phone with this much memory. */
const phone = (memory: number, killed = false): AndroidApp => ({
  memoryMb: () => memory, wasKilled: () => killed, keepAwake: vi.fn(), colourBars: vi.fn(), shareStart: vi.fn(), sharePart: vi.fn(), shareEnd: vi.fn(),
});

/** The page as it starts inside of the app. */
async function start(app: AndroidApp) {
  vi.resetModules();
  vi.stubGlobal('AndroidApp', app);
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(pointer: coarse)' }));
  const { useSettings } = await import('@/state/settings');
  const { autoEngines } = await import('@/state/reviews');
  const { afterKill, androidBack } = await import('@/state/android');
  return { settings: useSettings, autoEngines, afterKill, androidBack };
}

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
  document.body.innerHTML = '';
});

describe('the engine in the Android app', () => {
  it('is the full one where there is memory for it, because its file does not have to be loaded', async () => {
    const net = async (memory: number) => (await start(phone(memory))).settings.getState().engine.net;
    expect([await net(3_700), await net(5_500), await net(7_400), await net(11_300)]).toEqual(['lite', 'full', 'full', 'full']);
  });

  it('runs as often at the same time as the memory allows', async () => {
    const engines = async (memory: number) => {
      const { autoEngines } = await start(phone(memory));
      return [autoEngines('lite'), autoEngines('full')];
    };
    expect([await engines(3_700), await engines(5_500), await engines(7_400)]).toEqual([[2, 1], [2, 1], [2, 2]]);
  });
});

describe('a page that Android has ended for lack of memory', () => {
  it('goes on with the small engine and says so', async () => {
    const { settings, afterKill } = await start(phone(5_500, true));
    expect(afterKill()).toMatch(/small engine/);
    expect(settings.getState().engine.net).toBe('lite');
    // With the small engine there is nothing smaller left to try.
    expect(afterKill()).toBeNull();
  });

  it('changes nothing when it was not ended', async () => {
    const { settings, afterKill } = await start(phone(5_500));
    expect(afterKill()).toBeNull();
    expect(settings.getState().engine.net).toBe('full');
  });
});

describe('the back gesture', () => {
  it('closes the window that is on top, and leaves everything else to the app', async () => {
    const { androidBack } = await start(phone(5_500));
    expect(androidBack()).toBe(false);
    document.body.innerHTML = '<dialog open id="below"></dialog><dialog open id="top"></dialog>';
    const closed: string[] = [];
    for (const dialog of document.querySelectorAll('dialog')) dialog.addEventListener('cancel', () => closed.push(dialog.id));
    expect(androidBack()).toBe(true);
    expect(closed).toEqual(['top']);
  });
});
