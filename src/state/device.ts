/**
 * A phone or a tablet. A page may use little memory there, and Safari does not even say how much. A laptop with a
 * touch screen does not count, because its main pointer is still a mouse.
 */
export const isHandheld = (): boolean => globalThis.matchMedia?.('(pointer: coarse)')?.matches ?? false;
