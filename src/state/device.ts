/** What the Android app offers to the page it shows. PageBridge.java in the folder `android` is the other side. */
export interface AndroidApp {
  /** Memory of the phone in MB. */
  memoryMb: () => number;
  /** True when Android has ended the page before this one, which it does when memory runs out. */
  wasKilled: () => boolean;
  keepAwake: (on: boolean) => void;
  /** Gives the bars of the system above and below the page this colour. */
  colourBars: (colour: string, light: boolean) => void;
  /** A file for Android's Share window comes in parts, because there is a limit to how much gets through at a time. */
  shareStart: (name: string, type: string) => void;
  sharePart: (base64: string) => void;
  shareEnd: () => void;
}

/** The Android app around the page, or null in a browser. */
export const androidApp = (): AndroidApp | null => (globalThis as { AndroidApp?: AndroidApp }).AndroidApp ?? null;

/**
 * A phone or a tablet. A page may use little memory there, and Safari does not even say how much. A laptop with a
 * touch screen does not count, because its main pointer is still a mouse.
 */
export const isHandheld = (): boolean => globalThis.matchMedia?.('(pointer: coarse)')?.matches ?? false;

/** Opened from the Home Screen, as an app of its own instead of a page in the browser. */
export const isOnHomeScreen = (): boolean => globalThis.matchMedia?.('(display-mode: standalone)')?.matches ?? false;

/** Memory in MB that the full engine needs a phone to have. One that is sold with 6 GB reports about 5,500. */
const FULL_ENGINE_MB = 5_000;
/** The same for two of them side by side. A phone with 8 GB reports about 7,400. */
const TWO_FULL_ENGINES_MB = 7_000;

/** Whether to start with the small engine: on phones, unless the Android app knows that there is enough memory. */
export function startsSmall(): boolean {
  const memory = androidApp()?.memoryMb();
  return memory === undefined ? isHandheld() : memory < FULL_ENGINE_MB;
}

/** How many full engines a phone can run side by side. */
export const fullEnginesOnPhone = (): number => ((androidApp()?.memoryMb() ?? 0) >= TWO_FULL_ENGINES_MB ? 2 : 1);
