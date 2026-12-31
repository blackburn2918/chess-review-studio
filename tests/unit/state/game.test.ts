// @vitest-environment happy-dom
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { parsePgn } from '@/chess/pgn';
import { START_FEN } from '@/chess/position';
import { gameNodes, nodeOf } from '@/chess/tree';
import { readRecord } from '@/library/record';
import type { ReviewSummary } from '@/library/types';
import { flushAutosave, saveToLibrary, startAutosave, useGame } from '@/state/game';
import { library, useLibrary } from '@/state/library';
import { parseRoute } from '@/state/route';
import { useSettings } from '@/state/settings';
import { cp, evidenceFor, lineOf } from '../../support/evidence';

const game = () => useGame.getState();
const sans = () => gameNodes(game().tree).slice(1).map((node) => node.move!.san);
const add = async (...pgns: string[]) => (await useLibrary.getState().add(pgns.map((pgn) => ({ game: parsePgn(pgn)[0]!, site: 'pgn' as const })))).map((result) => result.record);

let stop: () => void;
beforeEach(async () => {
  await useLibrary.getState().refresh();
  await useLibrary.getState().remove((useLibrary.getState().games ?? []).map((record) => record.id));
  game().newGame();
  useSettings.getState().update({ names: [] });
  stop = startAutosave();
});
afterEach(() => stop());

describe('entering a game', () => {
  it('plays moves, refuses illegal ones, and keeps alternatives beside the game', () => {
    expect(game().play('e4')).toBe(true);
    expect(game().play('e4')).toBe(false);
    expect(game().play({ from: 'e7', to: 'e5' })).toBe(true);
    game().back();
    game().play('c5');
    expect(sans()).toEqual(['e4', 'e5']);
    game().backToGame();
    expect(nodeOf(game().tree, game().currentId).move?.san).toBe('e4');
  });

  it('notices the end of the game', () => {
    for (const san of ['f3', 'e5', 'g4', 'Qh4#']) game().play(san);
    expect(game().info.result).toBe('0-1');
  });

  it('is saved on request and follows later changes', async () => {
    game().play('e4');
    const id = await saveToLibrary();
    expect(await saveToLibrary()).toBe(id);
    game().play('e5');
    await flushAutosave();
    expect((await library.get(id))!.plies).toBe(2);
  });
});

describe('the figures of a reviewed game', () => {
  it('follow the ratings when these are edited, because the labels depend on them', async () => {
    const { id } = (await add('[White "A"]\n\n1. a3 h6 2. a4 *'))[0]!;
    const line = lineOf('a3 h6 a4');
    // The second move of White loses 80 centipawns. The first is opening theory.
    const evidence = evidenceFor(line, { 0: { lines: [['a3', cp(40)]] }, 1: { lines: [['h6', cp(40)]] }, 2: { lines: [['e4', cp(40)]] }, 3: { lines: [['e5', cp(-40)]] } });
    await library.saveReview({ gameId: id, moves: line.moves.map((move) => move.uci), startFen: START_FEN, engine: 'test', settings: { depth: 16, nodes: 1, multiPv: 1 }, evidence, complete: true, updatedAt: 1 });
    await useLibrary.getState().update(id, { review: { depth: 16, finishedAt: 5 } as ReviewSummary });

    game().openRecord((await library.get(id))!);
    game().setInfo({ headers: { ...game().info.headers, WhiteElo: '600', BlackElo: '600' } });
    await flushAutosave();
    expect((await library.get(id))!.review!.counts.w).toMatchObject({ inaccuracy: 1, mistake: 0 });
    game().setInfo({ headers: { ...game().info.headers, WhiteElo: '2500', BlackElo: '2500' } });
    await flushAutosave();
    expect((await library.get(id))!.review).toMatchObject({ counts: { w: { inaccuracy: 0, mistake: 1 } }, finishedAt: 5 });
  });
});

describe('autosave', () => {
  it('does not lose the last change when another game is opened right after it', async () => {
    const [a, b] = await add('[White "A"]\n\n1. e4 e5 2. Nf3 *', '[White "B"]\n\n1. d4 d5 *');
    game().openRecord(a!, { ply: 1 });
    game().play('c5');
    game().openRecord(b!);
    await new Promise((resolve) => setTimeout(resolve, 30));
    const { tree } = readRecord((await library.get(a!.id))!);
    expect(nodeOf(tree, 'n1').children.map((id) => nodeOf(tree, id).move!.san)).toEqual(['e5', 'c5']);
    expect(readRecord((await library.get(b!.id))!).headers.White).toBe('B');
  });

  it('keeps the review when only side lines and drawings change', async () => {
    const [record] = await add('[White "A"]\n\n1. e4 e5 2. Nf3 *');
    await useLibrary.getState().update(record!.id, { review: { depth: 16 } as never });
    game().openRecord(record!, { ply: 3 });
    game().play('Nc6');
    game().setMarkers([{ from: 'e2', to: 'e4', color: 'green' }]);
    await flushAutosave();
    const stored = (await library.get(record!.id))!;
    expect(stored.review).not.toBeNull();
    expect(stored.plies).toBe(3);
    expect(stored.pgn).toContain('[%cal Ge2e4]');
  });

  it('drops the figures when the moves of an entered game change', async () => {
    game().play('e4');
    const id = await saveToLibrary();
    await useLibrary.getState().update(id, { review: { depth: 16 } as never });
    game().play('e5');
    await flushAutosave();
    expect((await library.get(id))!.review).toBeNull();
  });

  it('does not write anything when a game is only opened', async () => {
    const [record] = await add('[White "A"]\n\n1. e4 {comment} e5 *');
    game().openRecord(record!);
    game().forward();
    await flushAutosave();
    expect((await library.get(record!.id))!.pgn).toBe(record!.pgn);
  });
});

describe('opening a game', () => {
  it("turns the board to the user's side", async () => {
    const [record] = await add('[White "Rival"]\n[Black "Sam"]\n\n1. e4 e5 *');
    game().openRecord(record!);
    expect(game().orientation).toBe('w');
    useSettings.getState().update({ names: ['sam'] });
    game().openRecord(record!, { ply: 2 });
    expect(game().orientation).toBe('b');
    expect(nodeOf(game().tree, game().currentId).ply).toBe(2);
  });

  it('never lets analysis become part of an imported game', async () => {
    const [record] = await add('1. e4 e5 1-0');
    game().openRecord(record!, { ply: 2 });
    game().play('Nf3');
    await flushAutosave();
    expect(sans()).toEqual(['e4', 'e5']);
    const again = readRecord((await library.get(record!.id))!);
    expect(gameNodes(again.tree)).toHaveLength(3);
    expect(again.tree.nodes.n3?.move?.san).toBe('Nf3');
  });
});

describe('parseRoute', () => {
  it.each([
    ['', { page: 'analysis', gameId: null, ply: null }],
    ['#/library', { page: 'library', gameId: null, ply: null }],
    ['#/analysis/abc/12', { page: 'analysis', gameId: 'abc', ply: 12 }],
    ['#/analysis/abc/-1', { page: 'analysis', gameId: 'abc', ply: null }],
    ['#/nonsense/1', { page: 'analysis', gameId: '1', ply: null }],
  ])('%j', (hash, route) => expect(parseRoute(hash)).toEqual(route));
});
