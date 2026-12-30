import { describe, expect, it } from 'vitest';
import { dividePhases, phaseAt } from '@/chess/phases';
import { classifyGame } from '@/classification/classify';
import { DEFAULT_CLASSIFICATION } from '@/classification/config';
import { gameStatistics, keyMoments } from '@/review/statistics';
import { cp, evidenceFor, lineOf, worth } from '../../support/evidence';

describe('game phases', () => {
  const fens = (moves: string) => {
    const line = lineOf(moves);
    return [line.startFen, ...line.moves.map((move) => move.after)];
  };

  it('stays in the opening while pieces are at home', () => {
    expect(dividePhases(fens('e4 e5 Nf3 Nc6 Bc4 Bc5'))).toEqual({ middlegame: null, endgame: null });
  });

  it('finds the middlegame and the endgame', () => {
    const middle = 'r2q1rk1/ppp2ppp/3pb3/4p3/4P3/3PB3/PPP2PPP/R2Q1RK1 w - - 0 12';
    const end = '4k3/ppp2ppp/8/8/8/8/PPP2PPP/R3K2R w KQ - 0 20';
    const bounds = dividePhases([fens('')[0]!, middle, middle, end]);
    expect(bounds).toEqual({ middlegame: 1, endgame: 3 });
    expect([0, 1, 2, 3].map((ply) => phaseAt(bounds, ply))).toEqual(['opening', 'middlegame', 'middlegame', 'endgame']);
  });

  it('starts in the endgame when the position is one already', () => {
    expect(dividePhases(['4k3/8/8/8/8/8/4P3/4K3 w - - 0 1'])).toEqual({ middlegame: null, endgame: 0 });
  });
});

describe('game statistics', () => {
  const line = lineOf('e4 e5 a3 Nf6 h3 Nxe4');
  const evidence = evidenceFor(line, {
    0: { lines: [['e4', cp(30)]] },
    1: { lines: [['e5', cp(30)]] },
    2: { lines: [['Nf3', worth(0.55)]] },
    3: { lines: [['Nf6', worth(0.52)]] },
    4: { lines: [['Nc3', worth(0.52)]] },
    5: { lines: [['Nxe4', worth(0.3)]] },
    6: { lines: [['Qe2', worth(0.3)]] },
  });
  const verdicts = classifyGame({ line, evidence, bookPlies: 2, config: DEFAULT_CLASSIFICATION });

  it('counts classes and errors for each side', () => {
    const stats = gameStatistics(line, evidence, verdicts);
    expect(verdicts.map((verdict) => verdict?.kind)).toEqual(['book', 'book', 'good', 'best', 'blunder', 'best']);
    expect(stats.w.counts).toMatchObject({ book: 1, good: 1, blunder: 1, best: 0 });
    expect(stats.b.counts).toMatchObject({ book: 1, best: 2, blunder: 0 });
    expect(stats.w.phases.opening).toMatchObject({ moves: 3, errors: 1 });
    expect(stats.w.phases.endgame).toEqual({ moves: 0, accuracy: null, averageLoss: null, errors: 0 });
    expect(stats.complete).toBe(true);
  });

  it('gives a perfect score for perfect play and a lower one after a blunder', () => {
    const { w, b } = gameStatistics(line, evidence, verdicts);
    expect(b).toMatchObject({ accuracy: 100, averageLoss: 0 });
    expect(w.accuracy).toBeLessThan(70);
    expect(w.averageLoss).toBeGreaterThan(50);
  });

  it('works on a half-finished analysis', () => {
    const partial = { ...evidence, positions: evidence.positions.map((position, ply) => (ply === 4 ? null : position)) };
    const some = classifyGame({ line, evidence: partial, bookPlies: 2, config: DEFAULT_CLASSIFICATION });
    const stats = gameStatistics(line, partial, some);
    expect(stats.complete).toBe(false);
    expect(stats.w.moves).toBe(2);
    expect(stats.b.moves).toBe(2);
  });

  it('picks the moments that decided the game, errors before expected good moves', () => {
    expect(keyMoments(verdicts).map((verdict) => verdict.ply)).toEqual([5]);
    const [first, , , , blunder] = verdicts;
    const many = [
      ...Array.from({ length: 9 }, (_, index) => ({ ...first!, ply: index + 10, kind: 'great' as const, bestPoints: 0.6, alternative: { move: 'a2a3', points: 0.4, score: cp(0) } })),
      { ...blunder!, ply: 40 },
      { ...first!, ply: 41, kind: 'brilliant' as const },
    ];
    const plies = keyMoments(many, 4).map((verdict) => verdict.ply);
    expect(plies).toHaveLength(4);
    expect(plies.slice(-2)).toEqual([40, 41]);
  });
});
