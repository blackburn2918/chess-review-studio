import { positionKey } from './position';

export interface Opening {
  eco: string;
  name: string;
}

export interface OpeningBook {
  /** Whether a position belongs to any line in the openings table. */
  has: (fen: string) => boolean;
  /** The opening that is named exactly at this position. */
  nameAt: (fen: string) => Opening | null;
}

interface OpeningData {
  names: [eco: string, name: string][];
  positions: Record<string, number>;
}

export function createBook({ names, positions }: OpeningData): OpeningBook {
  const table = new Map(Object.entries(positions));
  return {
    has: (fen) => table.has(positionKey(fen)),
    nameAt: (fen) => {
      const entry = names[table.get(positionKey(fen)) ?? -1];
      return entry ? { eco: entry[0], name: entry[1] } : null;
    },
  };
}

let loading: Promise<OpeningBook> | null = null;

/** Loads the table on first use. It is too large to be part of the first page load. */
export function loadBook(): Promise<OpeningBook> {
  loading ??= import('@/assets/openings.json').then((module) => createBook(module.default as unknown as OpeningData));
  return loading;
}

export interface OpeningPath {
  /** The most specific name reached during the game. */
  opening: Opening | null;
  /** Number of half-moves from the start up to the last position that the book knows, across short gaps. */
  bookPlies: number;
}

/** The table knows a line by one order of moves. When another order leads there, up to this many positions on the way are missing. */
const MAX_GAP = 2;

/** Follows a game through the book. `fens` starts with the starting position. */
export function followBook(book: OpeningBook, fens: readonly string[]): OpeningPath {
  let opening: Opening | null = null;
  let bookPlies = 0;
  for (let ply = 1; ply < fens.length; ply++) {
    // Names may come back much later by transposition, but book moves may not: a longer gap means the game left theory.
    opening = book.nameAt(fens[ply]!) ?? opening;
    if (ply <= bookPlies + MAX_GAP + 1 && book.has(fens[ply]!)) bookPlies = ply;
    if (ply > 60) break;
  }
  return { opening, bookPlies };
}
