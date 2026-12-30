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

  it('keep a limit that was chosen on purpose', async () => {
    const chosen = { ...DEFAULT_CLASSIFICATION, brilliantMaxLoss: 0.01 };
    expect((await startWith({ classification: chosen }, 2)).classification.brilliantMaxLoss).toBe(0.01);
    expect((await startWith({ classification: { ...chosen, brilliantMaxLoss: 0.02 } }, 3)).classification.brilliantMaxLoss).toBe(0.02);
  });
});
