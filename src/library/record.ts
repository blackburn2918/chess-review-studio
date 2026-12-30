import type { Opening } from '@/chess/openings';
import { parsePgn, writePgn, type PgnGame } from '@/chess/pgn';
import { START_FEN } from '@/chess/position';
import { createTree, gameNodes, type GameTree } from '@/chess/tree';
import type { GameLine } from '@/classification/evidence';
import type { GameRecord, GameSite } from './types';

/** The moves that were played, without anything that was added while analysing. */
export function lineOfTree(tree: GameTree): GameLine {
  const [root, ...nodes] = gameNodes(tree);
  return { startFen: root!.fen, moves: nodes.map((node) => node.move!) };
}

/** FNV-1a, twice with different seeds. Enough to tell games apart; nothing here is a secret. */
function hash(text: string): string {
  const run = (seed: number) => {
    let value = seed;
    for (let i = 0; i < text.length; i++) value = Math.imul(value ^ text.charCodeAt(i), 0x01000193) >>> 0;
    return value.toString(36).padStart(7, '0');
  };
  return run(0x811c9dc5) + run(0x1b873593);
}

export function fingerprintOf(headers: PgnGame['headers'], { startFen, moves }: GameLine): string {
  const known = (value: string | undefined) => (value && !/^[?.\s-]*$/.test(value) ? value.trim().toLowerCase() : '');
  return hash([known(headers.White), known(headers.Black), known(headers.UTCDate ?? headers.Date), startFen, ...moves.map((move) => move.uci)].join('|'));
}

export function createRecord(game: PgnGame, site: GameSite, options: { url?: string | undefined; opening?: Opening | null; now?: number } = {}): GameRecord {
  const line = lineOfTree(game.tree);
  const now = options.now ?? Date.now();
  return {
    id: crypto.randomUUID(),
    fingerprint: fingerprintOf(game.headers, line),
    headers: game.headers,
    result: game.result,
    pgn: writePgn(game.headers, game.tree, game.result),
    plies: line.moves.length,
    opening: options.opening ?? null,
    site,
    ...(options.url ? { url: options.url } : {}),
    addedAt: now,
    openedAt: now,
    review: null,
    progress: 0,
  };
}

/** Reads a stored game back. An imported game is over: moves added to it later are analysis. */
export function readRecord(record: GameRecord): PgnGame {
  const [game] = parsePgn(record.pgn);
  // A game without moves is valid in the library, but the reader does not see a game in it.
  if (!game) return { ...emptyGame(record.headers.FEN), headers: record.headers, result: record.result };
  if (record.site === 'manual') return game;
  return { ...game, tree: { ...game.tree, gameEnd: game.tree.gameEnd ?? gameNodes(game.tree).length - 1 } };
}

export const emptyGame = (fen = START_FEN): PgnGame => ({ headers: {}, result: '*', problems: [], tree: createTree(fen) });

/** "Morphy – Duke Karl", with sensible words for missing names. */
export function titleOf({ headers }: Pick<GameRecord, 'headers'>): string {
  const name = (value: string | undefined, fallback: string) => (value && !/^\?*$/.test(value.trim()) ? value.trim() : fallback);
  return `${name(headers.White, 'White')} – ${name(headers.Black, 'Black')}`;
}

/** "2016.11.30" as "30 Nov 2016"; partial dates keep what is known. */
export function dateOf({ headers }: Pick<GameRecord, 'headers'>): string {
  const [year, month, day] = (headers.Date ?? headers.UTCDate ?? '').split('.');
  if (!year || !/^\d{4}$/.test(year)) return '';
  const names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const monthName = names[Number(month) - 1];
  if (!monthName) return year;
  return /^\d+$/.test(day ?? '') ? `${Number(day)} ${monthName} ${year}` : `${monthName} ${year}`;
}
