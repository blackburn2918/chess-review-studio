import { afterEach, describe, expect, it, vi } from 'vitest';
import { importLink, MAX_GAMES, PlayerNeeded, readFileText, readPgnText } from '@/importers';
import { locateGame, type ArchiveGame } from '@/importers/chesscom';
import { recogniseLink } from '@/importers/source';

describe('recogniseLink', () => {
  it.each([
    ['https://lichess.org/q7ZvsdUF', { site: 'lichess', what: 'game', id: 'q7ZvsdUF' }],
    ['lichess.org/q7ZvsdUF/black#23', { site: 'lichess', what: 'game', id: 'q7ZvsdUF' }],
    ['https://lichess.org/q7ZvsdUFabcd', { site: 'lichess', what: 'game', id: 'q7ZvsdUF' }],
    ['https://lichess.org/game/export/q7ZvsdUF?clocks=1', { site: 'lichess', what: 'game', id: 'q7ZvsdUF' }],
    ['https://lichess.org/study/abcdEFGH/ijklMNOP', { site: 'lichess', what: 'study', id: 'abcdEFGH', chapter: 'ijklMNOP' }],
    ['https://lichess.org/@/DrNykterstein/all', { site: 'lichess', what: 'player', name: 'DrNykterstein' }],
    ['https://www.chess.com/game/live/97872578329', { site: 'chess.com', what: 'game', id: '97872578329', kind: 'live' }],
    ['https://www.chess.com/analysis/game/live/97872578329?tab=review', { site: 'chess.com', what: 'game', id: '97872578329', kind: 'live' }],
    ['chess.com/game/daily/387001122', { site: 'chess.com', what: 'game', id: '387001122', kind: 'daily' }],
    ['https://www.chess.com/game/123456', { site: 'chess.com', what: 'game', id: '123456', kind: null }],
    ['https://www.chess.com/game/live/e800f78e-a8d2-11ee-8c7e-6cfe544c0428', { site: 'chess.com', what: 'game', id: 'e800f78e-a8d2-11ee-8c7e-6cfe544c0428', kind: 'live' }],
    ['https://www.chess.com/member/hikaru', { site: 'chess.com', what: 'player', name: 'hikaru' }],
  ])('%s', (link, expected) => expect(recogniseLink(link)).toEqual(expected));

  it.each([
    'https://lichess.org/analysis',
    'https://lichess.org/training',
    'https://www.chess.com/play/online',
    'https://example.org/game/live/123',
    'https://lichess.org.evil.example/q7ZvsdUF',
    '1. e4 e5',
    '',
  ])('does not take %j for a game', (link) => expect(recogniseLink(link)).toBeNull());
});

describe('locateGame', () => {
  const game = (id: number, kind = 'live'): ArchiveGame => ({ url: `https://www.chess.com/game/${kind}/${id}`, pgn: '', rules: 'chess', end_time: id });
  /** 120 months with 5 live games each. Month n holds ids n*100 to n*100+4. */
  const months = Array.from({ length: 120 }, (_, index) => String(index));
  const archive = (extra: Record<number, ArchiveGame[]> = {}, empty: number[] = []) => {
    const load = vi.fn(async (month: string) => {
      const index = Number(month);
      if (extra[index]) return extra[index];
      return empty.includes(index) ? [] : [0, 1, 2, 3, 4].map((offset) => game(index * 100 + offset));
    });
    return load;
  };

  it('finds any game with few requests', async () => {
    for (const id of [0, 3704, 7702, 11904]) {
      const load = archive();
      expect((await locateGame(months, load, { id: String(id), kind: 'live' }))?.url).toContain(`/${id}`);
      expect(load.mock.calls.length).toBeLessThanOrEqual(10);
    }
  });

  it('copes with months without games', async () => {
    const empty = Array.from({ length: 60 }, (_, index) => index + 30);
    for (const id of [2903, 9001]) {
      expect((await locateGame(months, archive({}, empty), { id: String(id), kind: 'live' }))?.url).toContain(`/${id}`);
    }
  });

  it('finds a daily game that ended months after it started', async () => {
    const extra = { 40: [game(5000, 'daily')], 41: [game(5010, 'daily')], 45: [game(4990, 'daily'), game(5400, 'daily')] };
    expect((await locateGame(months, archive(extra), { id: '4990', kind: 'daily' }))?.url).toContain('/4990');
  });

  it('returns null for a game that is not there, and for an empty archive', async () => {
    expect(await locateGame(months, archive(), { id: '3750', kind: 'live' })).toBeNull();
    expect(await locateGame(months, archive(), { id: '999999', kind: null })).toBeNull();
    expect(await locateGame([], archive(), { id: '1', kind: 'live' })).toBeNull();
  });
});

describe('importLink', () => {
  afterEach(() => vi.unstubAllGlobals());
  const answer = (body: string, status = 200) => vi.stubGlobal('fetch', vi.fn(async () => new Response(body, { status })));

  it('imports a Lichess game', async () => {
    answer('[Site "https://lichess.org/q7ZvsdUF"]\n[White "A"]\n\n1. e4 e5 1-0');
    const [entry] = await importLink({ site: 'lichess', what: 'game', id: 'q7ZvsdUF' });
    expect(entry).toMatchObject({ site: 'lichess', url: 'https://lichess.org/q7ZvsdUF' });
    expect(entry!.game.headers.White).toBe('A');
  });

  it.each([
    [404, 'There is no Lichess game'],
    [429, 'too many requests'],
    [500, 'HTTP 500'],
  ])('explains HTTP %i', async (status, text) => {
    answer('', status);
    await expect(importLink({ site: 'lichess', what: 'game', id: 'q7ZvsdUF' })).rejects.toThrow(text);
  });

  it('explains a missing connection', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))));
    await expect(importLink({ site: 'lichess', what: 'game', id: 'q7ZvsdUF' })).rejects.toThrow('Could not reach Lichess');
  });

  it('asks for a username before looking up a Chess.com game', async () => {
    await expect(importLink({ site: 'chess.com', what: 'game', id: '1', kind: 'live' })).rejects.toBeInstanceOf(PlayerNeeded);
  });
});

describe('text and files', () => {
  const file = (content: BlobPart, name = 'games.pgn') => new File([content], name);

  it('reads old Windows-1252 files as well as UTF-8', async () => {
    const latin = new Uint8Array([...'[White "M'].map((c) => c.charCodeAt(0)).concat([0xfc], [...'ller"]'].map((c) => c.charCodeAt(0))));
    expect(await readFileText(file(latin))).toBe('[White "Müller"]');
    expect(await readFileText(file('[White "Müller"]'))).toBe('[White "Müller"]');
  });

  it('reads files that Windows saved as "Unicode"', async () => {
    const units = Uint16Array.from('\uFEFF[White "Müller"]', (c) => c.charCodeAt(0));
    expect((await readFileText(file(units))).replace('\uFEFF', '')).toBe('[White "Müller"]');
  });

  it('names the file when it is not text, a folder or far too large', async () => {
    await expect(readFileText(file(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 13]), 'photo.png'))).rejects.toThrow('"photo.png" is not a text file');
    const folder = Object.assign(file('', 'My games'), { arrayBuffer: () => Promise.reject(new DOMException('gone', 'NotFoundError')) });
    await expect(readFileText(folder)).rejects.toThrow('"My games" could not be read. If it is a folder');
    const huge = Object.defineProperty(file('', 'database.pgn'), 'size', { value: 3e9 });
    await expect(readFileText(huge)).rejects.toThrow('"database.pgn" is larger than 200 MB');
  });

  it('stops at the largest number of games it can hold', async () => {
    const games = await readPgnText('1. e4 *\n\n'.repeat(MAX_GAMES + 5), 'pgn');
    expect(games).toHaveLength(MAX_GAMES);
  });

  it('can be cancelled between two games', async () => {
    const controller = new AbortController();
    const reading = readPgnText('1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 *\n\n'.repeat(4000), 'pgn', () => controller.abort(), controller.signal);
    await expect(reading).rejects.toThrow('aborted');
  });

  it('reads several games and skips text that is not a game', async () => {
    expect(await readPgnText('1. e4 e5 1-0\n\n1. d4 d5 0-1', 'pgn')).toHaveLength(2);
    expect(await readPgnText('hello there', 'pgn')).toHaveLength(0);
  });
});
