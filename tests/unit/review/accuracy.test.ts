import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Score } from '@/engine/types';
import { averageScore, moveScore } from '@/review/accuracy';
import { cp, mate, over, worth } from '../../support/evidence';

/** A move of White that is not the engine's choice. */
const score = (scoreBefore: Score, scoreAfter: Score, change: Partial<Parameters<typeof moveScore>[0]> = {}) =>
  moveScore({ move: { color: 'w' }, kind: 'good', isBest: false, isOnlyLegal: false, scoreBefore, scoreAfter, ...change });

describe('the score of a move', () => {
  it('is 100 for the best move and for theory, and nothing for the only legal move', () => {
    expect(score(cp(50), cp(-400), { isBest: true })).toBe(100);
    expect(score(cp(50), cp(-20), { kind: 'book' })).toBe(100);
    expect(score(cp(50), cp(-20), { isBest: true, isOnlyLegal: true })).toBeNull();
  });

  it('falls with the expected points that were lost, below zero for serious errors', () => {
    const scores = [0, 0.02, 0.05, 0.1, 0.2, 0.4, 0.9].map((loss) => score(worth(0.95), worth(0.95 - loss))!);
    expect(scores[0]).toBe(100);
    expect([...scores].sort((a, b) => b - a)).toEqual(scores);
    expect(scores[2]).toBeGreaterThan(50);
    expect(scores[4]).toBeLessThan(0);
    expect(scores[6]).toBeGreaterThan(-100);
  });

  it('is the same for both sides', () => {
    expect(moveScore({ move: { color: 'b' }, kind: 'good', isBest: false, isOnlyLegal: false, scoreBefore: cp(-80), scoreAfter: cp(150) })).toBeCloseTo(score(cp(80), cp(-150))!, 10);
  });

  it('treats mates separately, because they hardly change the expected points', () => {
    expect(score(mate(3), mate(5))).toBe(80);
    expect(score(mate(3), cp(1500))).toBe(30);
    expect(score(cp(-1500), mate(-4))).toBe(30);
    expect(score(cp(700), mate(4))).toBe(100);
    expect(score(mate(2), mate(-2))).toBeLessThan(-90);
    expect(score(mate(2), over(null))).toBeLessThan(-50);
  });
});

describe('accuracy', () => {
  it('is the plain average, as Chess.com takes it', () => {
    // The scores Chess.com gave White's moves in one of its reviews. The accuracy it showed was 64.88.
    const scores = [100, 100, 100, 23.06, 90.79, 54.21, 0.29, 34.19, 6.37, 100, 81.04, -73.03, 59.43, -73.64, -78.13, null, 100, 90.66, -2.2, 100, 84.95, -19.1, 100, 59.04, 75.09, -37.6, 100, 100, 48.55, 38.95, 86.52, 74.09, 97.46, 30, 100, 100, 92.39, 100, 100, 100, 91.36, 100, 83.46, 30, 100, 30, 100, 100, 70, 70, 70, 80, 100, 100, 100, 100];
    expect(averageScore(scores)).toBeCloseTo(64.88, 2);
  });

  it('is never negative, and missing when no move had a score', () => {
    expect(averageScore([-80, 20])).toBe(0);
    expect(averageScore([null])).toBeNull();
    expect(averageScore([])).toBeNull();
  });

  it("comes close to Chess.com's figures in 213 games", () => {
    const toScore = (text: string): Score => (text.endsWith('M') ? mate(text === 'M' ? 5 : -5) : cp(Number(text)));
    const readMove = (token: string) => {
      if (token === '=') return score(cp(0), cp(0), { isBest: true });
      if (token === '~') return score(mate(4), mate(6));
      const [before, after] = token.split('/');
      return score(toScore(before!), toScore(after!));
    };
    const rows = readFileSync(new URL('../../../data/accuracy/players.csv', import.meta.url), 'utf8').trim().split('\n').slice(1);
    const errors = rows.map((row) => {
      const [, , accuracy, moves] = row.split(',');
      return averageScore(moves!.split(' ').map(readMove))! - Number(accuracy);
    });
    const average = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
    expect(errors).toHaveLength(426);
    expect(average(errors.map(Math.abs))).toBeLessThan(3.4);
    expect(Math.abs(average(errors))).toBeLessThan(0.5);
    expect(Math.max(...errors.map(Math.abs))).toBeLessThan(14);
  });
});
