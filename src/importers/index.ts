import { hasContent, readPgn, type PgnGame } from '@/chess/pgn';
import { fetchArchives, fetchChessComGame, fetchMonth, type ArchiveGame } from './chesscom';
import { ImportError } from './http';
import { fetchLichessGame, fetchLichessPlayer, fetchLichessStudy } from './lichess';
import type { Source } from './source';

export { ImportError } from './http';
export { recogniseLink, type Source } from './source';

export type SourceSite = 'pgn' | 'lichess' | 'chess.com' | 'manual' | 'sample';

export interface ImportedGame {
  game: PgnGame;
  site: SourceSite;
  url?: string;
}

/** Every game takes about 50 kB of memory until it is chosen, so a huge database could bring the page down. */
export const MAX_GAMES = 10_000;
const MAX_FILE_MB = 200;

/**
 * Reads a PGN text without freezing the page: it pauses whenever a slice of work has taken too long.
 * It stops after `MAX_GAMES` games.
 */
export async function readPgnText(text: string, site: SourceSite, onCount?: (count: number) => void, signal?: AbortSignal): Promise<ImportedGame[]> {
  const games: ImportedGame[] = [];
  let sliceStart = performance.now();
  let reported = sliceStart;
  for (const game of readPgn(text)) {
    if (hasContent(game)) {
      const url = [game.headers.Link, game.headers.GameUrl, game.headers.ChapterURL, game.headers.Site].find((value) => /^https?:\/\//.test(value ?? ''));
      games.push({ game, site, ...(url ? { url } : {}) });
      if (games.length === MAX_GAMES) break;
    }
    const now = performance.now();
    if (now - sliceStart > 14) {
      if (now - reported > 100) {
        onCount?.(games.length);
        reported = now;
      }
      await new Promise((resolve) => setTimeout(resolve));
      signal?.throwIfAborted();
      sliceStart = performance.now();
    }
  }
  return games;
}

/** Reads a file as text. PGN files are UTF-8 by convention, but many older ones use Windows-1252. */
export async function readFileText(file: File): Promise<string> {
  if (file.size > MAX_FILE_MB * 1_000_000) throw new ImportError(`"${file.name}" is larger than ${MAX_FILE_MB} MB. Please split it into smaller files.`);
  let bytes: Uint8Array<ArrayBuffer>;
  try {
    bytes = new Uint8Array(await file.arrayBuffer());
  } catch {
    // This is also what happens with a folder: browsers list it like a file, but it has no content.
    throw new ImportError(`"${file.name}" could not be read. If it is a folder, choose the PGN files inside it.`);
  }
  // The mark at the start of files that Windows calls "Unicode".
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes.includes(0)) throw new ImportError(`"${file.name}" is not a text file. Games are read from PGN files.`);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

function fromArchive({ pgn, url, rules }: ArchiveGame): Promise<ImportedGame[]> {
  if (rules !== 'chess') throw new ImportError(`This is a "${rules}" game. Only standard chess is supported.`);
  return readPgnText(pgn, 'chess.com').then((games) => games.map((entry) => ({ ...entry, url })));
}

export interface LinkOptions {
  /** Chess.com usernames to look the game up under, tried in order. */
  players?: readonly string[];
  /** How many recent games to list for a player. */
  count?: number;
  onProgress?: (message: string) => void;
  signal?: AbortSignal | undefined;
}

/** Thrown when a Chess.com link needs a username that is not known yet. */
export class PlayerNeeded extends ImportError {
  constructor() {
    super("Chess.com's public API finds games by player, not by link. Enter the username of either player.");
    this.name = 'PlayerNeeded';
  }
}

export async function importLink(source: Source, { players = [], count = 20, onProgress, signal }: LinkOptions = {}): Promise<ImportedGame[]> {
  if (source.site === 'lichess') {
    onProgress?.('Asking Lichess');
    const text =
      source.what === 'game'
        ? await fetchLichessGame(source.id, signal)
        : source.what === 'study'
          ? await fetchLichessStudy(source.id, source.chapter, signal)
          : await fetchLichessPlayer(source.name, count, signal);
    const games = await readPgnText(text, 'lichess', undefined, signal);
    if (games.length === 0) throw new ImportError('Lichess returned no games.');
    return games;
  }

  if (source.what === 'player') {
    onProgress?.('Asking Chess.com');
    const months = await fetchArchives(source.name, signal);
    const games: ArchiveGame[] = [];
    // The newest month can be almost empty, so look back a little until there is enough to choose from.
    for (const month of months.toReversed().slice(0, 4)) {
      const played = await fetchMonth(month, signal);
      games.push(...played.filter((game) => game.rules === 'chess').sort((a, b) => b.end_time - a.end_time));
      if (games.length >= count) break;
    }
    if (games.length === 0) throw new ImportError(`"${source.name}" has no recent standard games on Chess.com.`);
    return (await Promise.all(games.slice(0, count).map(fromArchive))).flat();
  }

  const names = players.map((name) => name.trim()).filter(Boolean);
  if (names.length === 0) throw new PlayerNeeded();
  let failure: unknown = null;
  for (const name of names) {
    try {
      const game = await fetchChessComGame(source, name, (month) => onProgress?.(`Searching ${name}, ${month}`), signal);
      return await fromArchive(game);
    } catch (error) {
      signal?.throwIfAborted();
      failure = error;
    }
  }
  throw failure;
}
