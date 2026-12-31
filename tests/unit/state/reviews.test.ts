// @vitest-environment happy-dom
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parsePgn } from '@/chess/pgn';
import { START_FEN } from '@/chess/position';
import type { ReviewSummary } from '@/library/types';
import { cp, evidenceFor, lineOf } from '../../support/evidence';

const KEY = 'crs-review-queue';
/** A fresh copy of the module, as after loading the page. */
async function load() {
  vi.resetModules();
  const page = await import('@/state/reviews');
  await page.collectInterrupted();
  return page;
}
const remembered = () => Object.keys(localStorage).filter((key) => key.startsWith(KEY)).flatMap((key) => JSON.parse(localStorage.getItem(key)!) as string[]);
const job = (gameId: string) => ({ gameId, line: { startFen: '', moves: [] }, evidence: { positions: [], accepted: {} }, progress: null, remaining: null });

describe('interrupted reviews', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.unstubAllGlobals());

  it('remembers what was running and waiting', async () => {
    const { useReviews } = await load();
    useReviews.setState({ job: job('a'), queue: ['b', 'c'] });
    expect(remembered()).toEqual(['a', 'b', 'c']);
    const again = await load();
    expect(again.useReviews.getState().interrupted).toEqual(['a', 'b', 'c']);
    // The list has moved to the new page. It must not be there twice, or it would come back later.
    expect(remembered()).toEqual(['a', 'b', 'c']);
  });

  it('forgets reviews that are finished, stopped or no longer wanted', async () => {
    const { useReviews, cancelReview, forgetInterrupted } = await load();
    useReviews.setState({ queue: ['a', 'b'] });
    cancelReview('a');
    expect(remembered()).toEqual(['b']);
    useReviews.setState({ queue: [] });
    expect(remembered()).toEqual([]);
    useReviews.setState({ interrupted: ['x'] });
    forgetInterrupted();
    expect(remembered()).toEqual([]);
  });

  it('leaves the reviews of another open page alone', async () => {
    const held = new Set<string>();
    vi.stubGlobal('navigator', {
      locks: {
        request: (name: string) => {
          held.add(name);
          return new Promise(() => undefined);
        },
        query: async () => ({ held: [...held].map((name) => ({ name })), pending: [] }),
      },
    });
    const first = await load();
    first.useReviews.setState({ queue: ['a', 'b'] });
    const second = await load();
    expect(second.useReviews.getState().interrupted).toEqual([]);
    second.useReviews.setState({ queue: ['c'] });
    expect(remembered().sort()).toEqual(['a', 'b', 'c']);

    // The first page is closed: its lock is gone, its list is still there.
    held.delete([...held][0]!);
    const third = await load();
    expect(third.useReviews.getState().interrupted).toEqual(['a', 'b']);
  });

  it('is not confused by damaged data', async () => {
    for (const text of ['{', '{"a":1}', '[1,null,"ok"]']) {
      localStorage.clear();
      localStorage.setItem(`${KEY}:old`, text);
      const { useReviews } = await load();
      expect(useReviews.getState().interrupted).toEqual(text.includes('ok') ? ['ok'] : []);
    }
  });
});

describe('figures that an earlier version has stored', () => {
  it('are computed again when the app starts, but only once', async () => {
    const { refreshOldFigures } = await load();
    const { library, useLibrary } = await import('@/state/library');
    const [added] = await useLibrary.getState().add([{ game: parsePgn('1. a3 h6 *')[0]!, site: 'pgn' }]);
    const { id } = added!.record;
    const line = lineOf('1. a3 h6');
    const evidence = evidenceFor(line, { 0: { lines: [['a3', cp(20)]] }, 1: { lines: [['h6', cp(20)]] }, 2: { lines: [['b4', cp(20)]] } });
    await library.saveReview({ gameId: id, moves: line.moves.map((move) => move.uci), startFen: START_FEN, engine: 'test', settings: { depth: 16, nodes: 1, multiPv: 1 }, evidence, complete: true, updatedAt: 1 });
    await useLibrary.getState().update(id, { review: { accuracy: { w: 41, b: 41 }, depth: 16, finishedAt: 5 } as ReviewSummary });

    expect(await refreshOldFigures()).toBe(1);
    expect((await library.get(id))!.review).toMatchObject({ accuracy: { w: 100, b: 100 }, finishedAt: 5 });
    expect(useLibrary.getState().games![0]!.review!.accuracy.w).toBe(100);
    expect(await refreshOldFigures()).toBe(0);

    // Version 3 had other rules for Great and Book moves, and version 4 knew neither the level of a game nor mates.
    for (const formulas of [3, 4]) {
      await useLibrary.getState().update(id, { review: { ...useLibrary.getState().games![0]!.review!, formulas } });
      expect(await refreshOldFigures()).toBe(1);
    }
  });
});
