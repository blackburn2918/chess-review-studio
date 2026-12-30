import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { parsePgn } from '@/chess/pgn';
import { MOVE_CLASSES, type MoveClass } from '@/classification/classify';
import { Library } from '@/library/database';
import { findInsights, frequentPlayers, sidesOf } from '@/library/insights';
import { createRecord, dateOf, fingerprintOf, lineOfTree, readRecord, titleOf } from '@/library/record';
import { NO_FILTER, searchGames, sortGames } from '@/library/search';
import type { ErrorRecord, GameRecord, ReviewRecord, ReviewSummary } from '@/library/types';

const record = (pgn: string, options: Parameters<typeof createRecord>[2] = {}) => createRecord(parsePgn(pgn)[0]!, 'pgn', options);
const opera = '[White "Paul Morphy"]\n[Black "Duke Karl"]\n[Date "1858.11.02"]\n[Event "Paris"]\n\n1. e4 {[%clk 0:01:00] Best by test} e5 (1... c5 2. Nf3) 2. Nf3 d6 1-0';
const modern = '[White "Magnus Carlsen"]\n[Black "Sergey Karjakin"]\n[Date "2016.11.30"]\n[Event "Tie-break"]\n\n1. e4 c5 2. Nf3 1-0';

const counts = (change: Partial<Record<MoveClass, number>> = {}) => ({ ...(Object.fromEntries(MOVE_CLASSES.map((kind) => [kind, 0])) as Record<MoveClass, number>), ...change });
const summary = (change: Partial<ReviewSummary> = {}): ReviewSummary => ({
  accuracy: { w: 90, b: 70 },
  averageLoss: { w: 20, b: 60 },
  counts: { w: counts(), b: counts() },
  moves: { w: { opening: 10, middlegame: 20, endgame: 0 }, b: { opening: 10, middlegame: 20, endgame: 0 } },
  errors: [],
  depth: 16,
  finishedAt: 1,
  ...change,
});
const error = (change: Partial<ErrorRecord>): ErrorRecord => ({ ply: 30, color: 'w', kind: 'mistake', themes: ['hung-piece'], phase: 'middlegame', piece: 'n', loss: 0.15, played: '15.Nd4', best: '15.Nf3', ...change });

describe('Library', () => {
  let library: Library;
  let counter = 0;
  const open = () => (library = new Library(`test-${counter++}`));
  afterEach(() => library.close());

  it('stores games and gives them back complete', async () => {
    open();
    const game = record(opera, { url: 'https://example.org/1' });
    await library.addAll([game]);
    const stored = await library.get(game.id);
    expect(stored).toEqual(game);
    const { tree, headers } = readRecord(stored!);
    expect(headers.White).toBe('Paul Morphy');
    expect(tree.nodes.n1).toMatchObject({ clock: 60, comment: 'Best by test' });
    expect(tree.nodes.n1!.children).toHaveLength(2);
  });

  it('recognises a game that is already there', async () => {
    open();
    const [first] = await library.addAll([record(opera)]);
    const again = await library.addAll([record(opera), record(modern)]);
    expect(first?.isNew).toBe(true);
    expect(again.map((entry) => entry.isNew)).toEqual([false, true]);
    expect(again[0]!.record.id).toBe(first!.record.id);
    expect(await library.list()).toHaveLength(2);
  });

  it('lists the most recently opened game first', async () => {
    open();
    const [a, b] = [record(opera, { now: 1 }), record(modern, { now: 2 })];
    await library.addAll([a, b]);
    await library.update(a.id, { openedAt: 3 });
    expect((await library.list()).map((game) => game.id)).toEqual([a.id, b.id]);
  });

  it('keeps reviews with their game and removes them together', async () => {
    open();
    const game = record(opera);
    const review: ReviewRecord = {
      gameId: game.id,
      moves: ['e2e4'],
      startFen: '',
      engine: 'Stockfish 18',
      settings: { depth: 16, nodes: 1, multiPv: 3 },
      evidence: { positions: [], accepted: {} },
      complete: false,
      updatedAt: 1,
    };
    await library.saveReview(review);
    expect(await library.review(game.id)).toBeUndefined();
    await library.addAll([game]);
    await library.saveReview(review);
    expect(await library.review(game.id)).toEqual(review);
    await library.remove([game.id]);
    expect(await library.get(game.id)).toBeUndefined();
    expect(await library.review(game.id)).toBeUndefined();
    expect(await library.update(game.id, { plies: 1 })).toBeNull();
  });

  it('survives an edit that makes two games identical', async () => {
    open();
    const [a, b] = [record(opera), record(modern)];
    await library.addAll([a, b]);
    const edited = await library.update(b.id, { fingerprint: a.fingerprint });
    expect(edited?.fingerprint).not.toBe(a.fingerprint);
    expect(await library.list()).toHaveLength(2);
  });
});

describe('records', () => {
  it('tells games apart by players, date and moves, but not by event or comments', () => {
    const of = (pgn: string) => {
      const [game] = parsePgn(pgn);
      return fingerprintOf(game!.headers, lineOfTree(game!.tree));
    };
    expect(of(opera)).toBe(of(opera.replace('Paris', 'Opera house').replace('Best by test', '')));
    expect(of(opera)).not.toBe(of(opera.replace('1858', '1859')));
    expect(of(opera)).not.toBe(of(opera.replace('2. Nf3 d6', '2. Nf3 Nc6')));
  });

  it('writes titles and dates for people', () => {
    expect(titleOf(record(opera))).toBe('Paul Morphy – Duke Karl');
    expect(titleOf(record('1. e4 *'))).toBe('White – Black');
    expect(dateOf(record(opera))).toBe('2 Nov 1858');
    expect(dateOf(record('[Date "1852.??.??"]\n\n1. e4 *'))).toBe('1852');
    expect(dateOf(record('1. e4 *'))).toBe('');
  });

  it('keeps a game without moves', () => {
    const empty = createRecord({ headers: { White: 'A' }, result: '*', problems: [], tree: readRecord(record('1. e4 *')).tree }, 'manual');
    expect(readRecord({ ...empty, pgn: '[White "A"]\n\n*' }).headers).toEqual(empty.headers);
  });
});

describe('search', () => {
  const games: GameRecord[] = [
    { ...record(opera, { opening: { eco: 'C41', name: 'Philidor Defense' }, now: 1 }), review: summary({ counts: { w: counts({ brilliant: 2 }), b: counts() } }) },
    { ...record(modern, { opening: { eco: 'B54', name: 'Sicilian Defense: Prins Variation' }, now: 2 }), site: 'lichess' },
    record('[White "José Raúl Capablanca"]\n[Black "S. Tartakower"]\n[Date "1924.03.23"]\n\n1. d4 e6 1/2-1/2', { now: 3 }),
  ];
  const find = (change: Partial<typeof NO_FILTER>) => searchGames(games, { ...NO_FILTER, ...change }).map((game) => game.headers.White);

  it.each([
    ['morphy', ['Paul Morphy']],
    ['CARLSEN karjakin', ['Magnus Carlsen']],
    ['jose', ['José Raúl Capablanca']],
    ['sicilian', ['Magnus Carlsen']],
    ['eco:C4', ['Paul Morphy']],
    ['white:karjakin', []],
    ['black:karjakin', ['Magnus Carlsen']],
    ['date:1924', ['José Raúl Capablanca']],
    ['white:"paul morphy"', ['Paul Morphy']],
    ['morphy carlsen', []],
    ['', ['Paul Morphy', 'Magnus Carlsen', 'José Raúl Capablanca']],
    ['http://x', []],
  ])('%j', (text, expected) => expect(find({ text })).toEqual(expected));

  it('filters by result, review, site and move class', () => {
    expect(find({ result: '1/2-1/2' })).toEqual(['José Raúl Capablanca']);
    expect(find({ reviewed: 'yes' })).toEqual(['Paul Morphy']);
    expect(find({ site: 'lichess' })).toEqual(['Magnus Carlsen']);
    expect(find({ contains: 'brilliant' })).toEqual(['Paul Morphy']);
    expect(find({ contains: 'blunder' })).toEqual([]);
  });

  it('sorts', () => {
    expect(sortGames(games, 'date').map((game) => game.headers.Date)).toEqual(['2016.11.30', '1924.03.23', '1858.11.02']);
    expect(sortGames(games, 'recent')[0]!.headers.White).toBe('José Raúl Capablanca');
    expect(sortGames(games, 'accuracy')[0]!.headers.White).toBe('Paul Morphy');
  });
});

describe('recurring mistakes', () => {
  const reviewed = (white: string, black: string, errors: ErrorRecord[], result = '1-0') => ({
    ...record(`[White "${white}"]\n[Black "${black}"]\n[Date "2026.01.0${errors.length + 1}"]\n\n1. e4 e5 ${result}`, { opening: { eco: 'C20', name: "King's Pawn Game: Test" } }),
    review: summary({ errors }),
  });
  const games = [
    reviewed('Sam', 'Rival', [error({ ply: 31, loss: 0.3 }), error({ ply: 33, color: 'b', loss: 0.9 })]),
    reviewed('Other', 'sam', [error({ color: 'b', loss: 0.1 }), error({ color: 'b', themes: ['allowed-fork', 'lost-pawn'], loss: 0.25, clock: 12 }), error({ color: 'w' })]),
    reviewed('Sam', 'Third', []),
    record(modern),
  ];

  it("counts only one player's errors, whatever colour they had", () => {
    const insights = findInsights(games, ['Sam']);
    expect(insights.games).toBe(3);
    expect(insights.errors).toBe(3);
    expect(insights.recurring.map(({ theme, count, games: inGames }) => [theme, count, inGames])).toEqual([
      ['hung-piece', 2, 2],
      ['allowed-fork', 1, 1],
    ]);
    expect(insights.recurring[0]!.examples[0]).toMatchObject({ ply: 31, played: '15.Nd4', best: '15.Nf3' });
  });

  it('turns counts into rates per phase and per opening', () => {
    const { phases, openings, pieces } = findInsights(games, ['Sam']);
    expect(phases.middlegame).toEqual({ moves: 60, errors: 3, rate: 5 });
    expect(phases.endgame).toEqual({ moves: 0, errors: 0, rate: 0 });
    // Sam won with White twice and lost with Black once.
    expect(openings).toEqual([{ name: "King's Pawn Game", games: 3, accuracy: (90 + 70 + 90) / 3, score: 2 / 3 }]);
    expect(pieces).toEqual([{ piece: 'n', errors: 3 }]);
  });

  it('notices time pressure only where clocks are known', () => {
    expect(findInsights(games, ['Sam']).timePressure).toEqual({ share: 1, known: 1 });
    expect(findInsights([games[0]!], ['Sam']).timePressure).toBeNull();
  });

  it('looks at both sides when no name is given, and copes with an empty library', () => {
    expect(findInsights(games, []).errors).toBe(5);
    expect(findInsights([], ['Sam'])).toMatchObject({ games: 0, accuracy: null, recurring: [], openings: [] });
    expect(sidesOf(games[3]!, ['Sam'])).toEqual([]);
  });

  it('suggests the most frequent players', () => {
    expect(frequentPlayers(games)[0]).toEqual({ name: 'Sam', games: 3 });
  });
});
