import { create } from 'zustand';

export type DialogName = 'import' | 'new-game' | 'details' | 'export' | 'shortcuts';

interface DialogStore {
  current: DialogName | null;
  /** Files that were dropped on the page, for the import dialog to read. */
  dropped: readonly File[];
  open: (name: DialogName, dropped?: readonly File[]) => void;
  close: () => void;
}

/** Which dialog is open. There is never more than one. */
export const useDialogs = create<DialogStore>()((set) => ({
  current: null,
  dropped: [],
  open: (current, dropped = []) => set({ current, dropped }),
  close: () => set({ current: null, dropped: [] }),
}));
