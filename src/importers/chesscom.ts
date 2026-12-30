import { ImportError, request } from './http';
import type { ChessComKind } from './source';

/**
 * Uses only Chess.com's documented Published-Data API. It lists games by player and month and has no lookup
 * by game id, so finding one game needs the name of either player.
 */
const SITE = 'Chess.com';
const API = 'https://api.chess.com/pub/player';

export interface ArchiveGame {
  url: string;
  pgn: string;
  uuid?: string;
  /** `chess` for standard games. Everything else is a variant. */
  rules: string;
  end_time: number;
}

const idOf = (game: ArchiveGame) => game.url.split('/').at(-1) ?? '';
const kindOf = (game: ArchiveGame): ChessComKind => (game.url.includes('/daily/') ? 'daily' : 'live');

async function json<T>(url: string, notFound: string, signal?: AbortSignal): Promise<T> {
  const response = await request(url, { site: SITE, accept: 'application/json', signal, notFound });
  return (await response.json()) as T;
}

/** Addresses of a player's monthly archives, oldest first. */
export async function fetchArchives(player: string, signal?: AbortSignal): Promise<string[]> {
  const name = encodeURIComponent(player.trim().toLowerCase());
  const { archives } = await json<{ archives?: string[] }>(`${API}/${name}/games/archives`, `There is no Chess.com player called "${player}".`, signal);
  return archives ?? [];
}

export async function fetchMonth(url: string, signal?: AbortSignal): Promise<ArchiveGame[]> {
  if (!url.startsWith(`${API}/`)) throw new ImportError('Chess.com returned an unexpected address.');
  const { games } = await json<{ games?: ArchiveGame[] }>(url, 'This month is not available on Chess.com.', signal);
  return games ?? [];
}

/** Months to look through after the first candidate: a daily game is filed under the month it ended. */
const REACH: Record<ChessComKind, number> = { live: 1, daily: 9 };
/** An address without a number cannot be searched for by order, so only recent months are checked. */
const RECENT_MONTHS = 12;

/**
 * Finds a game in a player's archives. Game numbers grow over time, so a binary search over the months needs
 * about eight requests even for a player with twenty years of games.
 */
export async function locateGame(
  months: readonly string[],
  load: (month: string) => Promise<ArchiveGame[]>,
  target: { id: string; kind: ChessComKind | null },
): Promise<ArchiveGame | null> {
  const cache = new Map<number, ArchiveGame[]>();
  const month = async (index: number) => {
    const known = cache.get(index);
    if (known) return known;
    const games = await load(months[index]!);
    cache.set(index, games);
    return games;
  };

  if (!/^\d+$/.test(target.id)) {
    for (let index = months.length - 1; index >= Math.max(0, months.length - RECENT_MONTHS); index--) {
      const match = (await month(index)).find((game) => game.uuid === target.id || idOf(game) === target.id);
      if (match) return match;
    }
    return null;
  }

  const wanted = Number(target.id);
  const exact = async (index: number) => (await month(index)).find((game) => idOf(game) === target.id);
  for (const kind of target.kind ? [target.kind] : (['live', 'daily'] as const)) {
    const highest = async (index: number) => {
      const ids = (await month(index)).filter((game) => kindOf(game) === kind).map((game) => Number(idOf(game)));
      return ids.length > 0 ? Math.max(...ids) : null;
    };
    let candidate = -1;
    let low = 0;
    let high = months.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      let probe = middle;
      let top = await highest(probe);
      while (top === null && probe + 1 < high) top = await highest(++probe);
      const lucky = await exact(probe);
      if (lucky) return lucky;
      if (top !== null && top < wanted) {
        low = probe + 1;
      } else {
        if (top !== null) candidate = probe;
        high = middle;
      }
    }
    if (candidate < 0) continue;
    for (let index = candidate; index <= Math.min(candidate + REACH[kind], months.length - 1); index++) {
      const match = await exact(index);
      if (match) return match;
    }
  }
  return null;
}

export async function fetchChessComGame(
  target: { id: string; kind: ChessComKind | null },
  player: string,
  onProgress?: (month: string) => void,
  signal?: AbortSignal,
): Promise<ArchiveGame> {
  const months = await fetchArchives(player, signal);
  const game = await locateGame(
    months,
    (url) => {
      onProgress?.(url.split('/').slice(-2).join('/'));
      return fetchMonth(url, signal);
    },
    target,
  );
  if (!game) {
    throw new ImportError(
      `This game is not in the public archive of "${player}". Check the username: it has to be one of the two players. Unfinished games and games against bots are not in the archive.`,
    );
  }
  return game;
}
