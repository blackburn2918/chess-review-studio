import { describe, expect, it } from 'vitest';
import { stageClock } from '@/review/pace';

describe('the time a review still needs', () => {
  const survey = (done: number) => ({ stage: 'survey', done, total: 102 }) as const;

  it('does not count how long the engines took to load', () => {
    const left = stageClock();
    // The engine took a minute to arrive. After that every position takes a second.
    expect([left(survey(0), 0), left(survey(1), 60_000), left(survey(2), 61_000)]).toEqual([null, null, null]);
    expect(left(survey(3), 62_000)).toBe(99_000);
    expect(left(survey(52), 111_000)).toBe(50_000);
  });

  it('is only estimated for the first stage, and from the start again for the next game', () => {
    const left = stageClock();
    left(survey(1), 0);
    expect(left({ stage: 'offers', done: 5, total: 8 }, 5_000)).toBeNull();
    const next = stageClock();
    expect(next(survey(40), 0)).toBeNull();
    // A review that goes on where it stopped has many positions at once. They say nothing about the speed.
    expect(next(survey(42), 4_000)).toBe(120_000);
  });
});
