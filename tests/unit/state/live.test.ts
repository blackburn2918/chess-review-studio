// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { liveLimit } from '@/state/live';
import { DEFAULT_SETTINGS } from '@/state/settings';

describe('limits of the live engine', () => {
  it('never relies on depth alone, because some positions take minutes for the last few plies', () => {
    expect(liveLimit(DEFAULT_SETTINGS.live)).toEqual({ depth: 24, timeMs: 60_000 });
  });

  it('searches without an end when the depth is 0', () => {
    expect(liveLimit({ depth: 0, seconds: 60 })).toEqual({});
  });

  it('leaves out the time when the user does not want that limit', () => {
    expect(liveLimit({ depth: 30, seconds: 0 })).toEqual({ depth: 30 });
  });

  it('applies to settings that were saved before the time limit existed', async () => {
    localStorage.setItem('crs-settings', JSON.stringify({ state: { live: { enabled: false, depth: 30, lines: 2, arrow: true } }, version: 2 }));
    vi.resetModules();
    const { useSettings } = await import('@/state/settings');
    expect(useSettings.getState().live).toEqual({ enabled: false, depth: 30, seconds: 60, lines: 2, arrow: true });
  });
});
