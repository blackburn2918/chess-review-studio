import type { GameResult } from '@/chess/pgn';
import type { MoveClass } from '@/classification/classify';
import type { GameRecord, GameSite } from './types';

export interface LibraryFilter {
  /** Words that all have to match. `white:`, `black:`, `eco:`, `opening:`, `event:` and `date:` limit a word to one field. */
  text: string;
  result: GameResult | 'any';
  reviewed: 'any' | 'yes' | 'no';
  /** Only games in which this class of move was played. */
  contains: MoveClass | 'any';
  site: GameSite | 'any';
}

export const NO_FILTER: LibraryFilter = { text: '', result: 'any', reviewed: 'any', contains: 'any', site: 'any' };

export type SortOrder = 'recent' | 'date' | 'players' | 'accuracy';

/** Lower case without accents, so that "Caissa" finds "Caïssa". */
export const fold = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

const FIELDS: Record<string, (game: GameRecord) => string> = {
  white: (game) => game.headers.White ?? '',
  black: (game) => game.headers.Black ?? '',
  player: (game) => `${game.headers.White ?? ''} ${game.headers.Black ?? ''}`,
  eco: (game) => game.opening?.eco ?? game.headers.ECO ?? '',
  opening: (game) => game.opening?.name ?? game.headers.Opening ?? '',
  event: (game) => `${game.headers.Event ?? ''} ${game.headers.Site ?? ''}`,
  date: (game) => game.headers.Date ?? game.headers.UTCDate ?? '',
};

/** Splits a query into words. Quotes keep a phrase together: white:"de la bourdonnais". */
function words(query: string): { field: string | null; text: string }[] {
  return [...query.matchAll(/(?:(\w+):)?(?:"([^"]*)"|(\S+))/g)].flatMap(([whole, field, quoted, plain]) => {
    const known = field !== undefined && field.toLowerCase() in FIELDS;
    const text = fold(known ? (quoted ?? plain ?? '') : (quoted ?? whole));
    return text ? [{ field: known ? field.toLowerCase() : null, text }] : [];
  });
}

export function searchGames(games: readonly GameRecord[], filter: LibraryFilter): GameRecord[] {
  const wanted = words(filter.text);
  return games.filter((game) => {
    if (filter.result !== 'any' && game.result !== filter.result) return false;
    if (filter.site !== 'any' && game.site !== filter.site) return false;
    if (filter.reviewed !== 'any' && (game.review !== null) !== (filter.reviewed === 'yes')) return false;
    if (filter.contains !== 'any' && !(game.review && game.review.counts.w[filter.contains] + game.review.counts.b[filter.contains] > 0)) return false;
    return wanted.every(({ field, text }) =>
      field ? fold(FIELDS[field]!(game)).includes(text) : Object.values(FIELDS).some((read) => fold(read(game)).includes(text)),
    );
  });
}

const bestAccuracy = (game: GameRecord) => Math.max(game.review?.accuracy.w ?? -1, game.review?.accuracy.b ?? -1);

export function sortGames(games: readonly GameRecord[], order: SortOrder): GameRecord[] {
  const compare: Record<SortOrder, (a: GameRecord, b: GameRecord) => number> = {
    recent: (a, b) => b.openedAt - a.openedAt,
    // Unknown parts of a date sort last within their year.
    date: (a, b) => FIELDS.date!(b).replace(/\?/g, '0').localeCompare(FIELDS.date!(a).replace(/\?/g, '0')),
    players: (a, b) => FIELDS.player!(a).localeCompare(FIELDS.player!(b)),
    accuracy: (a, b) => bestAccuracy(b) - bestAccuracy(a),
  };
  return [...games].sort(compare[order]);
}
