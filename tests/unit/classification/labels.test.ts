import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadBook } from '@/chess/openings';
import { classify, compareLabels, fits, formatReport, readLabelledGames, type StoredEvidence } from '../../../scripts/labels';

const pgn = (labels: string, moves: string) => `[Id "test"]\n[White "A"]\n[Black "B"]\n[Labels "${labels}"]\n\n${moves} *`;
const read = (labels: string, moves: string) => readLabelledGames(pgn(labels, moves))[0]!;

describe('games with the labels of Chess.com', () => {
  it('take the label of a move from the comment after it', () => {
    expect(read('all', '1. e4 {Book} e5 {Great} 2. Nf3 {Forced}')).toMatchObject({ id: 'test', title: 'A - B', complete: true, labels: ['book', 'great', 'best'] });
  });

  it('are judged at the level of their players', () => {
    const rated = pgn('notable', '1. a3').replace('[Labels', '[WhiteElo "2500"]\n[BlackElo "2300"]\n[Labels');
    expect(readLabelledGames(rated)[0]!.level).toBe(2400);
    expect(read('notable', '1. a3').level).toBeNull();
  });

  it('may lack labels only where Chess.com showed just the notable ones', () => {
    expect(read('notable', '1. e4 e5 {Great}')).toMatchObject({ complete: false, labels: [undefined, 'great'] });
    expect(() => read('all', '1. e4 {Book} e5')).toThrow('test, 1...e5: the label is missing');
  });

  it('name a label that cannot be read, instead of counting it wrongly', () => {
    expect(() => read('all', '1. e4 {Book} e5 {Graet}')).toThrow('test, 1...e5: "Graet" is no label');
  });

  it('are not cut short in silence when a move is misspelt', () => {
    // The PGN reader keeps the moves before the one it cannot play.
    expect(() => read('notable', '1. e4 e5 {Great} 2. Nf6 Nc6')).toThrow(/^test: .*Nf6/);
  });

  it('need to say which game they are and how complete their labels are', () => {
    expect(() => readLabelledGames(pgn('All', '1. e4 {Book}'))).toThrow('test: the tag Labels has to be "all" or "notable"');
    expect(() => readLabelledGames(pgn('all', '1. e4 {Book}').replace('[Id "test"]\n', ''))).toThrow('A - B: the tag Id is missing');
  });

  it('can say that a label is not known, and then leave the move out', () => {
    const game = read('notable', '1. e4 {?} e5 {Great} 2. Nf3');
    expect(game.labels).toEqual(['unknown', 'great', undefined]);
    const result = compareLabels(game, ['blunder', 'great', 'mistake']);
    expect(result).toMatchObject({ compared: 1, same: 1 });
    expect(result.counts.blunder.extra).toBe(0);
    expect(result.counts.mistake.extra).toBe(1);
    expect(formatReport([result], true)).not.toContain('1.e4');
  });

  it('do not use evidence that belongs to other moves', () => {
    const game = read('notable', '1. e4 e5');
    const stored = (moves: string[]) => ({ moves, depth: 16, positions: [null, null, null], accepted: {} });
    expect(fits(game, stored(['e2e4', 'e7e5']))).toBe(true);
    expect(fits(game, stored(['e2e4', 'c7c5']))).toBe(false);
    expect(fits(game, stored(['e2e4']))).toBe(false);
  });
});

describe('the comparison', () => {
  it('counts what is right, missed and extra', () => {
    const result = compareLabels(read('all', '1. e4 {Best} e5 {Great} 2. Nf3 {Great} Nc6 {Mistake}'), ['excellent', 'great', 'best', 'great']);
    expect(result).toMatchObject({ same: 1, near: 3 });
    expect(result.counts.great).toEqual({ theirs: 2, right: 1, extra: 1 });
    expect(result.counts.excellent).toEqual({ theirs: 0, right: 0, extra: 1 });
  });

  it('leaves out plain labels where Chess.com showed only the notable ones', () => {
    const { counts } = compareLabels(read('notable', '1. e4 e5 {Great} 2. Nf3 {Best}'), ['good', 'best', 'great']);
    expect(counts.great).toEqual({ theirs: 1, right: 0, extra: 1 });
    expect(counts.good).toEqual({ theirs: 0, right: 0, extra: 0 });
    expect(counts.best).toEqual({ theirs: 0, right: 0, extra: 0 });
  });

  it('is written as one line per game, a table, and the moves on request', () => {
    const results = [
      compareLabels(read('all', '1. e4 {Best} e5 {Great}'), ['best', 'excellent']),
      compareLabels(read('notable', '1. d4 d5 {Great}'), ['great', 'great']),
    ];
    const short = formatReport(results, false);
    expect(short).toContain('A - B: 1 of 2 labels the same (50%), 100% the same or one step apart');
    expect(short).toContain('A - B: notable labels only, 1 of 1 the same');
    expect(short).toMatch(/Great\s+2\s+1\s+1\s+1\n/);
    expect(short).not.toContain('1...e5');
    expect(formatReport(results, true)).toMatch(/1\.\.\.e5\s+Great there, Excellent here/);
  });
});

// These are the results of `npm run compare:labels`. A rule may change them, but not without anybody noticing.
describe('the games in data/labels', () => {
  const stored = (file: string) => readFileSync(new URL(`../../../data/labels/${file}`, import.meta.url), 'utf8');
  const compare = async (id: string) => {
    const game = readLabelledGames(stored('games.pgn')).find((entry) => entry.id === id)!;
    const evidence = JSON.parse(stored(`evidence/${id}.json`)) as StoredEvidence;
    expect(fits(game, evidence)).toBe(true);
    return compareLabels(game, classify(game, evidence, await loadBook()));
  };

  it.each([
    ['rapid-475-455', { theirs: 4, right: 4, extra: 0 }],
    ['byrne-fischer-1956', { theirs: 1, right: 1, extra: 1 }],
    ['kasparov-topalov-1999', { theirs: 11, right: 7, extra: 4 }],
  ])('%s: Great', async (id, great) => expect((await compare(id)).counts.great).toEqual(great));

  it('agree on this many labels where all of them are known', async () => {
    expect(await compare('rapid-475-455')).toMatchObject({ compared: 111, same: 68, counts: { book: { theirs: 5, right: 5, extra: 0 }, miss: { theirs: 7, right: 6, extra: 4 } } });
  });
});
