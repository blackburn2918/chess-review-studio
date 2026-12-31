import { androidApp } from './device';
import { useSettings } from './settings';

/**
 * Goes on with the small engine when the full one was too much for the phone. Returns what to tell the user, or null
 * when nothing has happened or there is nothing smaller to try.
 */
export function afterKill(): string | null {
  const { engine, updateGroup } = useSettings.getState();
  if (!androidApp()?.wasKilled() || engine.net === 'lite') return null;
  updateGroup('engine', { net: 'lite' });
  return 'Android had too little memory for the full engine. The small engine takes over. The settings can change that.';
}

/** Android's back gesture: closes the window on top. False when none is open, and then the app goes back a page. */
export function androidBack(): boolean {
  const dialog = [...document.querySelectorAll('dialog[open]')].at(-1);
  dialog?.dispatchEvent(new Event('cancel', { cancelable: true }));
  return dialog !== undefined;
}
