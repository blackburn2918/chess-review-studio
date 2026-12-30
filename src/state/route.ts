import { create } from 'zustand';

export type Page = 'analysis' | 'library' | 'insights' | 'settings';
const PAGES: readonly Page[] = ['analysis', 'library', 'insights', 'settings'];

export interface Route {
  page: Page;
  /** Only on the analysis page: the open library game and the half-move that is shown. */
  gameId: string | null;
  ply: number | null;
}

export function parseRoute(hash: string): Route {
  const [page, gameId, ply] = hash.replace(/^#\/?/, '').split('/');
  const known = PAGES.find((name) => name === page) ?? 'analysis';
  const number = Number(ply);
  return {
    page: known,
    gameId: known === 'analysis' && gameId ? decodeURIComponent(gameId) : null,
    ply: known === 'analysis' && ply && Number.isInteger(number) && number >= 0 ? number : null,
  };
}

export const useRoute = create<Route>()(() => parseRoute(window.location.hash));
window.addEventListener('hashchange', () => useRoute.setState(parseRoute(window.location.hash)));

export function openPage(page: Page): void {
  window.location.hash = `#/${page}`;
}

/** Keeps the address in step with the board without filling the browser history. */
export function showInAddress(gameId: string | null, ply: number): void {
  const hash = gameId ? `#/analysis/${encodeURIComponent(gameId)}/${ply}` : '#/analysis';
  if (window.location.hash === hash) return;
  window.history.replaceState(null, '', hash);
  useRoute.setState(parseRoute(hash));
}
