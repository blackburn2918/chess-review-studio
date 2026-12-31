/**
 * A phone or a tablet. A page may use little memory there, and Safari does not even say how much. A laptop with a
 * touch screen does not count, because its main pointer is still a mouse.
 */
export const isHandheld = (): boolean => globalThis.matchMedia?.('(pointer: coarse)')?.matches ?? false;

/** Opened from the Home Screen, as an app of its own instead of a page in the browser. */
export const isOnHomeScreen = (): boolean => globalThis.matchMedia?.('(display-mode: standalone)')?.matches ?? false;
