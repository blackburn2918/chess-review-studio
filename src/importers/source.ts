export type ChessComKind = 'live' | 'daily';

export type Source =
  | { site: 'lichess'; what: 'game'; id: string }
  | { site: 'lichess'; what: 'study'; id: string; chapter: string | null }
  | { site: 'lichess'; what: 'player'; name: string }
  | { site: 'chess.com'; what: 'game'; id: string; kind: ChessComKind | null }
  | { site: 'chess.com'; what: 'player'; name: string };

/** Eight-letter pages of lichess.org that would otherwise look like game ids. */
const LICHESS_PAGES = new Set(['analysis', 'training', 'practice', 'streamer', 'features', 'timeline', 'variants', 'insights']);

/** Recognises a link to a game, a study or a player. Returns null for anything else. */
export function recogniseLink(text: string): Source | null {
  let url: URL;
  try {
    const trimmed = text.trim();
    url = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  const path = url.pathname.split('/').filter(Boolean);

  if (host === 'lichess.org') {
    if (path[0] === '@' && path[1]) return { site: 'lichess', what: 'player', name: path[1] };
    if (path[0] === 'study' && /^\w{8}$/.test(path[1] ?? '')) {
      return { site: 'lichess', what: 'study', id: path[1]!, chapter: /^\w{8}$/.test(path[2] ?? '') ? path[2]! : null };
    }
    const id = path[0] === 'game' || path[0] === 'embed' ? path.at(-1) : path[0];
    // A player's own link has four extra characters after the id.
    if (id && /^[A-Za-z0-9]{8}([A-Za-z0-9]{4})?$/.test(id) && !LICHESS_PAGES.has(id)) return { site: 'lichess', what: 'game', id: id.slice(0, 8) };
    return null;
  }

  if (host === 'chess.com' || host.endsWith('.chess.com')) {
    if (path[0] === 'member' && path[1]) return { site: 'chess.com', what: 'player', name: path[1] };
    if (path[0] === 'games' && path[1] === 'archive' && path[2]) return { site: 'chess.com', what: 'player', name: path[2] };
    if (path.includes('game')) {
      const id = path.findLast((part) => /^\d+$/.test(part) || /^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(part));
      const kind = path.includes('live') ? 'live' : path.includes('daily') ? 'daily' : null;
      if (id) return { site: 'chess.com', what: 'game', id, kind };
    }
  }
  return null;
}
