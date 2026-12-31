// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_CLASSIFICATION } from '@/classification/config';

/** The settings as the app finds them after a start with these saved ones. */
async function startWith(state: object, version: number) {
  localStorage.setItem('crs-settings', JSON.stringify({ state, version }));
  vi.resetModules();
  return (await import('@/state/settings')).useSettings.getState();
}

describe('settings saved by an earlier version', () => {
  beforeEach(() => localStorage.clear());

  it('get the new limit for Brilliant moves and keep everything else', async () => {
    const settings = await startWith({ theme: 'light', names: ['Sam'], classification: { ...DEFAULT_CLASSIFICATION, brilliantMaxLoss: 0.02, good: 0.06 } }, 2);
    expect(settings).toMatchObject({ theme: 'light', names: ['Sam'], classification: { brilliantMaxLoss: 0.05, good: 0.06 } });
  });

  it('get the new limit for Great moves, from either earlier version', async () => {
    const old = { ...DEFAULT_CLASSIFICATION, greatMinGap: 0.15 };
    expect((await startWith({ theme: 'light', classification: old }, 3))).toMatchObject({ theme: 'light', classification: { greatMinGap: 0.1 } });
    expect((await startWith({ classification: { ...old, brilliantMaxLoss: 0.02 } }, 2)).classification).toMatchObject({ greatMinGap: 0.1, brilliantMaxLoss: 0.05 });
  });

  it('keep a limit that was chosen on purpose', async () => {
    const chosen = { ...DEFAULT_CLASSIFICATION, brilliantMaxLoss: 0.01, greatMinGap: 0.2 };
    expect((await startWith({ classification: chosen }, 2)).classification).toMatchObject({ brilliantMaxLoss: 0.01, greatMinGap: 0.2 });
    expect((await startWith({ classification: { ...chosen, brilliantMaxLoss: 0.02 } }, 3)).classification).toMatchObject({ brilliantMaxLoss: 0.02, greatMinGap: 0.2 });
    expect((await startWith({ classification: { ...chosen, greatMinGap: 0.15 } }, 4)).classification.greatMinGap).toBe(0.15);
  });
});
