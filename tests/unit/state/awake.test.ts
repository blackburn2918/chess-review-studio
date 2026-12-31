// @vitest-environment happy-dom
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { keepScreenOn } from '@/state/awake';
import { useReviews } from '@/state/reviews';

const job = { gameId: 'a', line: { startFen: '', moves: [] }, evidence: { positions: [], accepted: {} }, progress: null, remaining: null };
let stop: () => void = () => undefined;
beforeEach(() => useReviews.setState({ job: null }));
afterEach(() => {
  stop();
  vi.unstubAllGlobals();
});

describe('the screen', () => {
  it('stays on while a review runs in the Android app', () => {
    const keepAwake = vi.fn();
    vi.stubGlobal('AndroidApp', { keepAwake });
    stop = keepScreenOn();
    expect(keepAwake).not.toHaveBeenCalled();
    useReviews.setState({ job });
    useReviews.setState({ job: { ...job, remaining: 5 } });
    expect(keepAwake.mock.calls).toEqual([[true]]);
    useReviews.setState({ job: null });
    expect(keepAwake.mock.calls).toEqual([[true], [false]]);
  });

  it('stays on in a browser, too, and again after the page was hidden for a while', async () => {
    const release = vi.fn(() => Promise.resolve());
    const request = vi.fn(() => Promise.resolve({ release }));
    vi.stubGlobal('navigator', { wakeLock: { request } });
    stop = keepScreenOn();
    useReviews.setState({ job });
    expect(request).toHaveBeenCalledTimes(1);
    // The browser lets the screen go when the page is hidden, and does not take it back by itself.
    document.dispatchEvent(new Event('visibilitychange'));
    expect(request).toHaveBeenCalledTimes(2);
    await Promise.resolve();
    useReviews.setState({ job: null });
    await vi.waitFor(() => expect(release).toHaveBeenCalled());
    document.dispatchEvent(new Event('visibilitychange'));
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('is left alone by a browser that cannot do it, or does not want to', async () => {
    vi.stubGlobal('navigator', {});
    stop = keepScreenOn();
    expect(() => useReviews.setState({ job })).not.toThrow();
    stop();
    useReviews.setState({ job: null });
    vi.stubGlobal('navigator', { wakeLock: { request: () => Promise.reject(new Error('battery is low')) } });
    stop = keepScreenOn();
    useReviews.setState({ job });
    await new Promise((resolve) => setTimeout(resolve, 5));
    useReviews.setState({ job: null });
  });
});
