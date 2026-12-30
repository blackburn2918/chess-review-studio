import { create } from 'zustand';
import { followBook, loadBook } from '@/chess/openings';
import type { PgnGame } from '@/chess/pgn';
import { mainline } from '@/chess/tree';
import { Library, type AddResult } from '@/library/database';
import { createRecord } from '@/library/record';
import type { GameRecord, GameSite } from '@/library/types';
import { describeError } from './errors';

export const library = new Library();

interface LibraryStore {
  /** `null` until the library has been read for the first time. */
  games: GameRecord[] | null;
  error: string | null;
  refresh: () => Promise<void>;
  add: (games: readonly { game: PgnGame; site: GameSite; url?: string }[]) => Promise<AddResult[]>;
  update: (id: string, change: Partial<Omit<GameRecord, 'id'>>) => Promise<void>;
  remove: (ids: readonly string[]) => Promise<void>;
}

export const useLibrary = create<LibraryStore>()((set, get) => ({
  games: null,
  error: null,

  refresh: async () => {
    try {
      set({ games: await library.list(), error: null });
    } catch (error) {
      // Private windows and full disks can make IndexedDB unavailable. The rest of the app still works.
      set({ games: get().games ?? [], error: `The game library is not available: ${describeError(error)}` });
    }
  },

  add: async (games) => {
    const book = await loadBook();
    const now = Date.now();
    const records = games.map(({ game, site, url }, index) => {
      const { opening } = followBook(book, mainline(game.tree).map((node) => node.fen));
      // The first game of a file should come first in the list as well.
      return createRecord(game, site, { url, opening, now: now - index });
    });
    const results = await library.addAll(records);
    await get().refresh();
    return results;
  },

  update: async (id, change) => {
    const next = await library.update(id, change);
    if (next) set((state) => ({ games: state.games?.map((game) => (game.id === id ? next : game)) ?? null }));
  },

  remove: async (ids) => {
    await library.remove(ids);
    const gone = new Set(ids);
    set((state) => ({ games: state.games?.filter((game) => !gone.has(game.id)) ?? null }));
  },
}));
