import { request } from './http';

const SITE = 'Lichess';
const PGN = 'application/x-chess-pgn';
const OPTIONS = 'clocks=true&evals=false&opening=true&literate=false';

export async function fetchLichessGame(id: string, signal?: AbortSignal): Promise<string> {
  const response = await request(`https://lichess.org/game/export/${encodeURIComponent(id)}?${OPTIONS}`, {
    site: SITE,
    accept: PGN,
    signal,
    notFound: `There is no Lichess game with the id "${id}".`,
  });
  return response.text();
}

export async function fetchLichessStudy(id: string, chapter: string | null, signal?: AbortSignal): Promise<string> {
  const path = chapter ? `${encodeURIComponent(id)}/${encodeURIComponent(chapter)}` : encodeURIComponent(id);
  const response = await request(`https://lichess.org/api/study/${path}.pgn?clocks=true&comments=true&variations=true`, {
    site: SITE,
    accept: PGN,
    signal,
    notFound: 'This Lichess study does not exist or is private.',
  });
  return response.text();
}

/** The latest games of a player, newest first, as one PGN text. */
export async function fetchLichessPlayer(name: string, count: number, signal?: AbortSignal): Promise<string> {
  const query = `max=${count}&perfType=ultraBullet,bullet,blitz,rapid,classical,correspondence&${OPTIONS}`;
  const response = await request(`https://lichess.org/api/games/user/${encodeURIComponent(name)}?${query}`, {
    site: SITE,
    accept: PGN,
    signal,
    notFound: `There is no Lichess player called "${name}".`,
  });
  return response.text();
}
