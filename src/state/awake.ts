import { androidApp } from './device';
import { useReviews } from './reviews';

/** Keeps the screen on while a review runs, because the engines stop when the device goes to sleep. */
export function keepScreenOn(): () => void {
  let held: Promise<WakeLockSentinel | undefined> | null = null;

  const hold = () => {
    const app = androidApp();
    if (app) app.keepAwake(true);
    // A browser may refuse, for example when the battery is low. The review runs all the same.
    else held = navigator.wakeLock?.request('screen').catch(() => undefined) ?? null;
  };
  const letGo = () => {
    androidApp()?.keepAwake(false);
    void held?.then((lock) => lock?.release());
    held = null;
  };
  const unsubscribe = useReviews.subscribe(({ job }, before) => {
    if ((job === null) === (before.job === null)) return;
    if (job) hold();
    else letGo();
  });
  // A browser lets the screen go when the page is hidden, and does not take it back by itself.
  const again = () => {
    if (document.visibilityState === 'visible' && useReviews.getState().job !== null && !androidApp()) hold();
  };
  document.addEventListener('visibilitychange', again);
  return () => {
    unsubscribe();
    document.removeEventListener('visibilitychange', again);
  };
}
