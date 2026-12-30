import { describe, expect, it } from 'vitest';
import { estimatePerformance, FEWEST_MOVES } from '@/review/performance';

describe('performance estimate', () => {
  it('rises with better play and with longer games of the same quality', () => {
    const of = (averageLoss: number, moves = 40) => estimatePerformance({ averageLoss, moves })!.rating;
    expect(of(8)).toBeGreaterThan(of(25));
    expect(of(25)).toBeGreaterThan(of(90));
    expect(of(25, 60)).toBeGreaterThan(of(25, 20));
  });

  it('always comes with a wide range around it', () => {
    const { rating, low, high } = estimatePerformance({ averageLoss: 35, moves: 35 })!;
    expect(rating).toBe(1950);
    expect([low, high]).toEqual([1450, 2450]);
    for (const value of [rating, low, high]) expect(value % 50).toBe(0);
  });

  it('stays inside sensible bounds and says nothing about very short games', () => {
    expect(estimatePerformance({ averageLoss: 0, moves: 120 })!.high).toBeLessThanOrEqual(3000);
    expect(estimatePerformance({ averageLoss: 900, moves: 10 })!.low).toBeGreaterThanOrEqual(400);
    expect(estimatePerformance({ averageLoss: 20, moves: FEWEST_MOVES - 1 })).toBeNull();
    expect(estimatePerformance({ averageLoss: null, moves: 40 })).toBeNull();
  });
});
