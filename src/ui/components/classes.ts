import type { MoveClass } from '@/classification/classify';

/** The symbol inside each badge. Colour alone would not do: eleven classes cannot be told apart by hue. */
export const CLASS_SYMBOL: Record<MoveClass, { text: string } | { path: string }> = {
  brilliant: { text: '!!' },
  great: { text: '!' },
  best: { path: 'M12 5.6l1.95 3.95 4.36.63-3.15 3.07.74 4.34L12 15.54l-3.9 2.05.74-4.34-3.15-3.07 4.36-.63z' },
  excellent: { path: 'M5.6 12.5l2.9 2.9 5.4-6.1M11.4 14.6l.9.8 5.9-6.1' },
  good: { path: 'M7.2 12.6l3.3 3.2 6.4-7' },
  book: { path: 'M12 8.2c-1.6-1-3.4-1.4-5.6-1.3v8.6c2.2-.1 4 .3 5.600 1.300 1.600-1 3.400-1.400 5.600-1.300V6.900c-2.200-.1-4 .3-5.600 1.300zM12 8.200v8.600' },
  tricky: { text: '!?' },
  inaccuracy: { text: '?!' },
  mistake: { text: '?' },
  miss: { path: 'M8.200 8.200l7.600 7.600M15.800 8.200l-7.600 7.600' },
  blunder: { text: '??' },
};

/** Badges on the board sit on the board's own colours, so they keep one look in both themes. */
export const BOARD_CLASS_COLOR: Record<MoveClass, string> = {
  brilliant: '#22c3ae',
  great: '#6a9fe0',
  best: '#8bbd4f',
  excellent: '#a3c26a',
  good: '#93ab85',
  book: '#c39a6b',
  tricky: '#b58ae0',
  inaccuracy: '#f2c14a',
  mistake: '#f3974a',
  miss: '#f0767a',
  blunder: '#ea4335',
};

export const classColor = (kind: MoveClass): string => `var(--c-${kind})`;

/** Classes that say something about the game. The others are the normal case and stay in the background. */
export const NOTABLE: ReadonlySet<MoveClass> = new Set(['brilliant', 'great', 'tricky', 'inaccuracy', 'mistake', 'miss', 'blunder']);
