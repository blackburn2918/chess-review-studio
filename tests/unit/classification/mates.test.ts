import { describe, expect, it } from 'vitest';
import { labelByMate, mateChange } from '@/classification/mates';
import type { MoveClass } from '@/classification/classify';
import type { Color } from '@/chess/position';
import type { Score } from '@/engine/types';
import { cp, mate, over } from '../../support/evidence';

/** The label for a player, with scores from that player's side. `points` is what the points alone would say. */
function label(before: Score, after: Score, points: MoveClass = 'excellent', color: Color = 'w'): MoveClass | null {
  const seen = (score: Score): Score => (color === 'w' || score.kind === 'over' ? score : score.kind === 'cp' ? cp(-score.value) : mate(-score.moves));
  const change = mateChange(seen(before), seen(after), color);
  return change && labelByMate(change, seen(before), seen(after), color, points);
}
/** After a move the mating side has one move less to go: a mate in 3 that is kept leaves a mate in 2. */
const slower = (from: number, by: number, color?: Color) => label(mate(from), mate(from - 1 + by), 'excellent', color);

describe('a mate that takes longer', () => {
  it.each([
    [1, ['excellent', 'miss', 'miss', 'miss']],
    [2, ['excellent', 'good', 'miss', 'miss']],
    [3, ['excellent', 'excellent', 'good', 'good']],
    [4, ['excellent', 'excellent', 'excellent', 'good']],
    [5, ['excellent', 'excellent', 'excellent', 'excellent']],
  ] as const)('from a mate in %i', (from, labels) => expect([1, 2, 3, 4].map((by) => slower(from, by))).toEqual(labels));

  it('is judged alike for Black, and says by how much', () => {
    expect([1, 2, 3].map((by) => slower(2, by, 'b'))).toEqual(['excellent', 'good', 'miss']);
    expect(mateChange(mate(-2), mate(-4), 'b')).toEqual({ kind: 'slower', mate: 2, by: 3 });
  });
});

describe('a mate that is gone', () => {
  it('is a Miss when it was a short one, however good the position still is', () => {
    expect([1, 2, 3].map((from) => label(mate(from), cp(900)))).toEqual(['miss', 'miss', 'miss']);
    expect(mateChange(mate(3), cp(900), 'w')).toEqual({ kind: 'gone', mate: 3 });
  });

  it('is Good when it was a longer one and the win stays in sight', () => {
    expect(label(mate(4), cp(240))).toBe('good');
    expect(label(mate(4), cp(210), 'mistake')).toBe('miss');
    expect(label(mate(7), cp(1200), 'excellent', 'b')).toBe('good');
  });

  it('is a Miss when it ends in stalemate', () => expect(label(mate(6), over(null), 'blunder')).toBe('miss'));
});

describe('a mate for the opponent', () => {
  it('is at least a Mistake when it is a short one', () => {
    expect([1, 2, 3].map((moves) => label(cp(-1200), mate(-moves)))).toEqual(['mistake', 'mistake', 'mistake']);
    expect(label(cp(100), mate(-2), 'blunder')).toBe('blunder');
  });

  it('is Good when it is a long one and the position was lost anyway, and at least an Inaccuracy otherwise', () => {
    expect(label(cp(-960), mate(-4))).toBe('good');
    expect(label(cp(-900), mate(-4))).toBe('inaccuracy');
    expect(label(cp(-300), mate(-9), 'mistake', 'b')).toBe('mistake');
  });
});

describe('a mate that comes sooner than it had to', () => {
  const sooner = (from: number, to: number) => label(mate(-from), mate(-to));
  it('does not matter much, unless it is over at once', () => {
    expect([sooner(7, 3), sooner(4, 2), sooner(3, 2), sooner(2, 1)]).toEqual(['excellent', 'excellent', 'excellent', 'excellent']);
    expect([sooner(3, 1), sooner(6, 1), sooner(5, 2), sooner(7, 2)]).toEqual(['inaccuracy', 'inaccuracy', 'inaccuracy', 'inaccuracy']);
    expect(mateChange(mate(-5), mate(-2), 'w')).toEqual({ kind: 'sooner', mate: 2, by: 3 });
  });
});

describe('no change that matters', () => {
  it('when there is no mate, when it is kept, or when it was delivered', () => {
    expect(mateChange(cp(300), cp(-300), 'w')).toBeNull();
    expect(mateChange(mate(3), mate(2), 'w')).toBeNull();
    expect(mateChange(mate(1), over('w'), 'w')).toBeNull();
    expect(mateChange(mate(-3), mate(-3), 'w')).toBeNull();
    expect(mateChange(mate(-3), cp(-400), 'w')).toBeNull();
    expect(mateChange(cp(100), mate(4), 'w')).toBeNull();
  });
});
