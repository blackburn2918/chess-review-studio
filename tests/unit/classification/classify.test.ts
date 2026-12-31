import { describe, expect, it } from 'vitest';
import { classifyGame, type MoveClass } from '@/classification/classify';
import { DEFAULT_CLASSIFICATION, sanitizeConfig, type ClassificationConfig } from '@/classification/config';
import type { GameEvidence, GameLine } from '@/classification/evidence';
import { cp, evidenceFor, lineOf, mate, over, worth } from '../../support/evidence';

const classify = (line: GameLine, evidence: GameEvidence, change: Partial<ClassificationConfig> = {}, bookPlies = 0) =>
  classifyGame({ line, evidence, bookPlies, config: { ...DEFAULT_CLASSIFICATION, ...change } });
const lastKind = (line: GameLine, evidence: GameEvidence, change?: Partial<ClassificationConfig>, bookPlies?: number): MoveClass | undefined =>
  classify(line, evidence, change, bookPlies).at(-1)?.kind;

/** 1.a3 when the engine wanted 1.e4, with a chosen loss of expected points. Nothing tactical is going on. */
function quietLoss(loss: number, change?: Partial<ClassificationConfig>) {
  const line = lineOf('a3');
  const evidence = evidenceFor(line, { 0: { lines: [['e4', worth(0.6)], ['d4', worth(0.59)]] }, 1: { lines: [['e5', worth(0.6 - loss)]] } });
  return lastKind(line, evidence, change);
}

describe('classes by expected points lost', () => {
  it.each([
    [0.005, 'excellent'],
    [0.018, 'excellent'],
    [0.022, 'good'],
    [0.048, 'good'],
    [0.052, 'inaccuracy'],
    [0.098, 'inaccuracy'],
    [0.102, 'mistake'],
    [0.198, 'mistake'],
    [0.202, 'blunder'],
    [0.5, 'blunder'],
  ] as const)('a loss of %f is %s', (loss, kind) => expect(quietLoss(loss)).toBe(kind));

  it('follows changed limits', () => {
    expect(quietLoss(0.06)).toBe('inaccuracy');
    expect(quietLoss(0.06, { good: 0.08 })).toBe('good');
    expect(quietLoss(0.06, { inaccuracy: 0.055 })).toBe('mistake');
    expect(quietLoss(0.06, { inaccuracy: 0.055, mistake: 0.058 })).toBe('blunder');
  });

  it('depends on the winning chances, not on centipawns alone', () => {
    // Dropping two pawns is a blunder in an even game and nearly nothing when a queen ahead.
    const even = lineOf('a3');
    expect(lastKind(even, evidenceFor(even, { 0: { lines: [['e4', cp(0)]] }, 1: { lines: [['e5', cp(-250)]] } }))).toBe('blunder');
    expect(lastKind(even, evidenceFor(even, { 0: { lines: [['e4', cp(1500)]] }, 1: { lines: [['e5', cp(1250)]] } }))).toBe('excellent');
  });

  it('judges Black by the same scale', () => {
    const line = lineOf('e4 a6');
    const evidence = (loss: number) => evidenceFor(line, { 1: { lines: [['e5', worth(0.4)]] }, 2: { lines: [['d4', worth(0.4 + loss)]] } });
    expect(lastKind(line, evidence(0.03))).toBe('good');
    expect(lastKind(line, evidence(0.15))).toBe('mistake');
    expect(lastKind(line, evidence(-0.05))).toBe('excellent');
  });
});

describe('Best', () => {
  it("is the engine's first choice, even when the next search changes its mind", () => {
    const line = lineOf('e4');
    const evidence = evidenceFor(line, { 0: { lines: [['e4', cp(40)], ['d4', cp(38)]] }, 1: { lines: [['e5', cp(-60)]] } });
    expect(classify(line, evidence)[0]).toMatchObject({ kind: 'best', loss: 0, isFirstChoice: true });
  });

  it('is also another move with exactly the same score', () => {
    const line = lineOf('e4');
    const evidence = evidenceFor(line, { 0: { lines: [['d4', cp(40)], ['e4', cp(40)]] }, 1: { lines: [['e5', cp(20)]] } });
    expect(classify(line, evidence)[0]).toMatchObject({ kind: 'best', loss: 0, isFirstChoice: false });
  });

  it('is any mate that is as short as the shortest, but not a slower one', () => {
    const fen = '7k/8/6K1/8/8/8/8/R4Q2 w - - 0 1';
    const other = lineOf('Ra8#', fen);
    expect(lastKind(other, evidenceFor(other, { 0: { lines: [['Qf8#', mate(1)]] }, 1: { lines: [['', over('w')]] } }))).toBe('best');
    const slower = lineOf('Qf7', fen);
    expect(lastKind(slower, evidenceFor(slower, { 0: { lines: [['Qf8#', mate(1)]] }, 1: { lines: [['', mate(1)]] } }))).toBe('excellent');
  });

  it('is a move without any alternative', () => {
    const line = lineOf('Kg8', '7k/8/5K2/8/8/8/8/7R b - - 0 1');
    const evidence = evidenceFor(line, { 0: { lines: [['Kg8', cp(900)]] }, 1: { lines: [['Rg1+', cp(900)]] } });
    expect(classify(line, evidence)[0]).toMatchObject({ kind: 'best', isOnlyLegal: true, alternative: null });
  });
});

describe('Book', () => {
  const gambit = lineOf('e4 e5 f4');
  const evidence = (loss: number) =>
    evidenceFor(gambit, {
      0: { lines: [['e4', worth(0.54)]] },
      1: { lines: [['e5', worth(0.54)]] },
      2: { lines: [['Nf3', worth(0.54)]] },
      3: { lines: [['exf4', worth(0.54 - loss)]] },
    });

  it('covers known theory, including gambits the engine does not like', () => {
    expect(classify(gambit, evidence(0.106), {}, 3).map((verdict) => verdict?.kind)).toEqual(['book', 'book', 'book']);
    expect(lastKind(gambit, evidence(0.106), {}, 2)).toBe('mistake');
  });

  it('does not excuse a serious error on the way to a known position', () => {
    // 1...e5 is judged like any other move, although the table knows the position after 2.f4.
    const known = evidenceFor(gambit, {
      0: { lines: [['e4', worth(0.54)]] },
      1: { lines: [['c5', worth(0.54)]] },
      2: { lines: [['Nf3', worth(0.79)]] },
      3: { lines: [['exf4', worth(0.76)]] },
    });
    expect(classify(gambit, known, {}, 3).map((verdict) => verdict?.kind)).toEqual(['book', 'blunder', 'good']);
  });

  it('does not excuse a serious error, and ends for good when it is interrupted', () => {
    expect(lastKind(gambit, evidence(0.25), {}, 3)).toBe('blunder');
    const foolsMate = lineOf('f3 e5 g4 Qh4#');
    const known = evidenceFor(foolsMate, {
      0: { lines: [['e4', worth(0.55)]] },
      1: { lines: [['e5', worth(0.43)]] },
      2: { lines: [['Nc3', worth(0.44)]] },
      3: { lines: [['Qh4#', mate(-1)], ['h5', worth(0.28)]] },
      4: { lines: [['', over('b')]] },
    });
    expect(classify(foolsMate, known, {}, 4).map((verdict) => verdict?.kind)).toEqual(['book', 'book', 'blunder', 'best']);
    expect(classify(foolsMate, known, { bookMaxLoss: 0.1 }, 4).map((verdict) => verdict?.kind)).toEqual(['mistake', 'best', 'blunder', 'best']);
  });
});

describe('Brilliant', () => {
  // Legal's mate: 6.Nxe5 offers the queen.
  const line = lineOf('e4 e5 Nf3 Nc6 Bc4 d6 Nc3 Bg4 h3 Bh5 Nxe5');
  const evidence = ({ best = 0.67, after = 0.67, other = 0.6 } = {}) =>
    evidenceFor(
      line,
      { 10: { lines: [['Nxe5 Nxe5 Qxh5', worth(best)], ['g4', worth(other)]] }, 11: { lines: [['Nxe5 Qxh5 Nxc4', worth(after)]] } },
      { 11: ['Bxd1 Bxf7+ Ke7 Nd5#', mate(2)] },
    );

  it('is a sound sacrifice', () => {
    const verdict = classify(line, evidence()).at(-1);
    expect(verdict).toMatchObject({ kind: 'brilliant', isSacrifice: true, offer: { piece: 'q', square: 'd1', how: 'left', value: 5 } });
  });

  it('counts a recapture on the same square only once', () => {
    // The Opera Game, 10.Nxb5 cxb5 11.Bxb5+: a knight for two pawns stays a sacrifice after the second pawn has fallen.
    const opera = lineOf('Nxb5', 'rn2kb1r/p3qppp/2p2n2/1p2p1B1/2B1P3/1QN5/PPP2PPP/R3K2R w KQkq - 0 10');
    const facts = evidenceFor(
      opera,
      { 0: { lines: [['Nxb5', worth(0.77)], ['Bxf6', worth(0.63)]] }, 1: { lines: [['cxb5 Bxb5+', worth(0.77)]] } },
      { 1: ['cxb5 Bxb5+ Nbd7', worth(0.82)] },
    );
    expect(classify(opera, facts)[0]).toMatchObject({ kind: 'brilliant', offer: { value: 1, piece: 'n' } });
  });

  it('is not given for a sacrifice that costs too much', () => {
    const line2 = evidenceFor(
      line,
      { 10: { lines: [['g4', worth(0.75)], ['Nxe5', worth(0.68)]] }, 11: { lines: [['Nxe5 Qxh5', worth(0.68)]] } },
      { 11: ['Bxd1 Bxf7+ Ke7 Nd5#', mate(2)] },
    );
    expect(lastKind(line, line2)).not.toBe('brilliant');
  });

  it('is not given when a quieter move already wins, or when the player is still losing', () => {
    expect(lastKind(line, evidence({ best: 0.97, after: 0.97, other: 0.95 }))).toBe('best');
    expect(lastKind(line, evidence({ best: 0.3, after: 0.3, other: 0.28 }))).toBe('best');
    expect(lastKind(line, evidence({ best: 0.3, after: 0.3, other: 0.28 }), { brilliantMinAfter: 0.25 })).toBe('brilliant');
  });

  it('may lose as much as a Good move, but no more', () => {
    const offered = (played: number) =>
      evidenceFor(
        line,
        { 10: { lines: [['g4', worth(0.75)], ['Nxe5', worth(played)]] }, 11: { lines: [['Nxe5 Qxh5', worth(played)]] } },
        { 11: ['Bxd1 Bxf7+ Ke7 Nd5#', mate(2)] },
      );
    expect(lastKind(line, offered(0.71))).toBe('brilliant');
    expect(lastKind(line, offered(0.69))).not.toBe('brilliant');
    expect(lastKind(line, offered(0.71), { brilliantMaxLoss: 0.02 })).toBe('tricky');
  });

  it('is also given when the material comes back', () => {
    // 1.Nf3 leaves the bishop to be taken, but attacks the queen at the same time.
    const threat = lineOf('Nf3', '3qk3/8/8/1p6/2B5/8/3N4/3RK3 w - - 0 1');
    const queen = evidenceFor(
      threat,
      { 0: { lines: [['Nf3', worth(0.9)], ['Bxb5+', worth(0.85)]] }, 1: { lines: [['Qxd1+', worth(0.9)]] } },
      { 1: ['bxc4 Rxd8+ Kxd8', worth(0.9)] },
    );
    expect(classify(threat, queen)[0]).toMatchObject({ kind: 'brilliant', isSacrifice: true, offer: { piece: 'b', how: 'left' } });
    // 1...c4 leaves the knight on c3, but attacks the bishop: 2.Qxc3 cxd3 3.Qxd3 costs Black only a pawn.
    const trade = lineOf('c4', '4k3/8/8/2p5/8/2nB4/3Q4/4K3 b - - 0 1');
    const pawn = evidenceFor(trade, { 0: { lines: [['c4', worth(0.35)], ['Ne4', worth(0.45)]] }, 1: { lines: [['Bf1', worth(0.35)]] } }, { 1: ['Qxc3 cxd3 Qxd3', worth(0.4)] });
    expect(classify(trade, pawn)[0]).toMatchObject({ kind: 'brilliant', offer: { value: 3, piece: 'n' } });
  });

  it('is not given twice for leaving the same piece on the same square', () => {
    const repeated = lineOf('Ke2 a6 Kd3', '4k3/p7/8/1p6/2B5/8/8/4K3 w - - 0 1');
    const facts = evidenceFor(
      repeated,
      {
        0: { lines: [['Ke2', worth(0.7)], ['Bxb5+', worth(0.6)]] },
        1: { lines: [['a6', worth(0.7)]] },
        2: { lines: [['Kd3', worth(0.7)], ['Bb3', worth(0.65)]] },
        3: { lines: [['Kd7', worth(0.7)]] },
      },
      { 1: ['bxc4 Kd2', worth(0.7)], 3: ['bxc4+ Kc3', worth(0.7)] },
    );
    expect(classify(repeated, facts).map((verdict) => verdict?.kind)).toEqual(['brilliant', 'best', 'best']);
  });
});

describe('Great', () => {
  const line = lineOf('e4');
  const only = (best: number, second: number, change?: Partial<ClassificationConfig>) =>
    lastKind(line, evidenceFor(line, { 0: { lines: [['e4', worth(best)], ['d4', worth(second)]] }, 1: { lines: [['e5', worth(best)]] } }), change);

  it('is the best move when every other one would be a mistake', () => {
    expect(only(0.6, 0.4)).toBe('great');
    expect(only(0.6, 0.49)).toBe('great');
    expect(only(0.6, 0.51)).toBe('best');
    expect(only(0.6, 0.51, { greatMinGap: 0.08 })).toBe('great');
  });

  it('may answer a threat, however quickly the engine finds it', () => {
    // The knight attacks the queen, and only one square is good.
    const attacked = lineOf('Qe4+', '4k3/8/8/8/3n4/8/2Q5/4K3 w - - 0 1');
    const facts = evidenceFor(attacked, { 0: { settledAt: 1, lines: [['Qe4+', worth(0.8)], ['Qd1', worth(0.6)]] }, 1: { lines: [['Ne6', worth(0.8)]] } });
    expect(lastKind(attacked, facts)).toBe('great');
  });

  describe('for a capture', () => {
    // 1...Ke7 leaves the bishop to be taken.
    const loose = '4k3/8/8/3b4/8/8/8/3RK3 b - - 0 1';
    const capture = (before: number, best: number, second: number) => {
      const taking = lineOf('Ke7 Rxd5', loose);
      const facts = evidenceFor(taking, {
        0: { lines: [['Bf3', worth(before)]] },
        1: { lines: [['Rxd5', worth(best)], ['Kd2', worth(second)]] },
        2: { lines: [['Ke6', worth(best)]] },
      });
      return lastKind(taking, facts);
    };

    it('is given when it punishes an error that changed who is better', () => {
      expect(capture(0.5, 0.86, 0.5)).toBe('great');
      expect(capture(0.2, 0.5, 0.2)).toBe('great');
    });

    it('is not given when the player was winning anyway, or when there was no real error', () => {
      expect(capture(0.7, 0.86, 0.5)).toBe('best');
      expect(capture(0.62, 0.68, 0.5)).toBe('best');
    });

    it("is not given when nothing is known about the opponent's last move", () => {
      const alone = lineOf('Rxd5', '8/4k3/8/3b4/8/8/8/3RK3 w - - 1 2');
      const facts = evidenceFor(alone, { 0: { lines: [['Rxd5', worth(0.86)], ['Kd2', worth(0.5)]] }, 1: { lines: [['Ke6', worth(0.86)]] } });
      expect(lastKind(alone, facts)).toBe('best');
    });

    it('is given for an even trade, which is like a quiet move', () => {
      // The knights take each other, and the pawn takes back.
      const trade = lineOf('Nxd5', '4k3/8/4p3/3n4/8/2N5/8/4K3 w - - 0 1');
      const facts = evidenceFor(trade, { 0: { lines: [['Nxd5', worth(0.6)], ['Ne4', worth(0.4)]] }, 1: { lines: [['exd5', worth(0.6)]] } });
      expect(lastKind(trade, facts)).toBe('great');
    });

    it('is not given for winning a pawn in passing', () => {
      const passing = lineOf('d5 exd6', '4k3/3p4/8/4P3/8/8/8/4K3 b - - 0 1');
      const facts = evidenceFor(passing, { 0: { lines: [['d5', worth(0.6)]] }, 1: { lines: [['exd6', worth(0.6)], ['Kd2', worth(0.4)]] }, 2: { lines: [['Kd7', worth(0.6)]] } });
      expect(lastKind(passing, facts)).toBe('best');
    });

    it('is never given for a recapture', () => {
      const back = lineOf('Bxd1 Rxd1', '4k3/8/8/8/6b1/8/8/R2RK3 b - - 0 1');
      const facts = evidenceFor(back, {
        0: { lines: [['Kf7', worth(0.5)]] },
        1: { lines: [['Rxd1', worth(0.86)], ['Kf2', worth(0.5)]] },
        2: { lines: [['Ke7', worth(0.86)]] },
      });
      expect(lastKind(back, facts)).toBe('best');
    });
  });

  it('is not given when the game is decided either way', () => {
    expect(only(0.99, 0.9)).toBe('best');
    expect(only(0.25, 0.05)).toBe('best');
  });

  it('is not given for moves that anyone would find', () => {
    const recapture = lineOf('e4 d5 exd5 Qxd5');
    expect(lastKind(recapture, evidenceFor(recapture, { 3: { lines: [['Qxd5', worth(0.55)], ['Nf6', worth(0.75)]] }, 4: { lines: [['Nc3', worth(0.55)]] } }))).toBe('best');
    const freeQueen = lineOf('Rxd8+', '3qk3/8/8/8/8/8/8/3RK3 w - - 0 1');
    expect(lastKind(freeQueen, evidenceFor(freeQueen, { 0: { lines: [['Rxd8+', worth(0.8)], ['Kf2', worth(0.1)]] }, 1: { lines: [['Kxd8', worth(0.8)]] } }))).toBe('best');
    const checkmate = lineOf('Ra8#', '7k/8/6K1/8/8/8/8/R7 w - - 0 1');
    expect(lastKind(checkmate, evidenceFor(checkmate, { 0: { lines: [['Ra8#', mate(1)], ['Ra2', worth(0.7)]] }, 1: { lines: [['', over('w')]] } }))).toBe('best');
  });

  it('rewards the move that starts a mating combination, not every move after it', () => {
    // Legal's mate again: taking the queen is the error that is punished.
    const mating = lineOf('Bxd1 Bxf7+ Ke7 Nd5#', 'r2qkbnr/ppp2ppp/2np4/4N2b/2B1P3/2N4P/PPPP1PP1/R1BQK2R b KQkq - 0 6');
    const facts = evidenceFor(mating, {
      0: { lines: [['Nxe5', worth(0.6)]] },
      1: { lines: [['Bxf7+ Ke7 Nd5#', mate(2)], ['Nxf7', worth(0.3)]] },
      2: { lines: [['Ke7 Nd5#', mate(1)]] },
      3: { lines: [['Nd5#', mate(1)], ['Nxc6+', worth(0.25)]] },
      4: { lines: [['', over('w')]] },
    });
    expect(classify(mating, facts).map((verdict) => verdict?.kind)).toEqual(['blunder', 'great', 'best', 'best']);
  });
});

describe('Miss', () => {
  const line = lineOf('a3 a6 h3');
  const facts = (before: number, chance: number, after: number) =>
    evidenceFor(line, { 1: { lines: [['e5', worth(before)]] }, 2: { lines: [['e4', worth(chance)]] }, 3: { lines: [['e5', worth(after)]] } });

  it("is a gift from the opponent that was not taken", () => {
    expect(lastKind(line, facts(0.5, 0.75, 0.52))).toBe('miss');
    expect(classify(line, facts(0.5, 0.75, 0.52)).at(-1)!.gift).toBeCloseTo(0.25, 2);
  });

  it('may give back a little more than the gift, but not much more', () => {
    expect(lastKind(line, facts(0.5, 0.75, 0.37))).toBe('miss');
    expect(lastKind(line, facts(0.5, 0.75, 0.33))).toBe('blunder');
    expect(lastKind(line, facts(0.74, 0.75, 0.6))).toBe('mistake');
  });

  it('needs a position in which something was possible', () => {
    expect(lastKind(line, facts(0.1, 0.38, 0.2))).toBe('miss');
    expect(lastKind(line, facts(0.1, 0.33, 0.15))).toBe('mistake');
  });

  it('is a short forced mate that was let go, however good the position still is', () => {
    const mateFacts = (after: number) =>
      evidenceFor(line, { 1: { lines: [['e5', mate(4)]] }, 2: { lines: [['e4', mate(3)]] }, 3: { lines: [['e5', worth(after)]] } });
    expect([0.97, 0.8, 0.5].map((after) => lastKind(line, mateFacts(after)))).toEqual(['miss', 'miss', 'miss']);
    expect(classify(line, mateFacts(0.97)).at(-1)!.mate).toEqual({ kind: 'gone', mate: 3 });
  });

  it('is a mate in two that takes three moves longer, but not one that takes two', () => {
    const slowMate = (after: number) => evidenceFor(line, { 1: { lines: [['e5', mate(3)]] }, 2: { lines: [['e4', mate(2)]] }, 3: { lines: [['e5', mate(after)]] } });
    expect([1, 2, 3, 4].map((after) => lastKind(line, slowMate(after)))).toEqual(['best', 'excellent', 'good', 'miss']);
  });
});

describe('a mate for the opponent', () => {
  it('counts even when hardly any points were left to lose', () => {
    const line = lineOf('a3');
    const allows = (before: number, moves: number) => lastKind(line, evidenceFor(line, { 0: { lines: [['e4', cp(before)]] }, 1: { lines: [['e5', mate(-moves)]] } }));
    expect([allows(-1300, 2), allows(-1300, 6), allows(-800, 6), allows(0, 6)]).toEqual(['mistake', 'good', 'inaccuracy', 'blunder']);
    // Losing half a point is a Blunder with or without the mate.
    const even = evidenceFor(line, { 0: { lines: [['e4', cp(0)]] }, 1: { lines: [['e5', mate(-2)]] } });
    expect(classify(line, even)[0]).toMatchObject({ kind: 'blunder', mate: null });
  });
});

describe('Tricky', () => {
  // The Evergreen Game: 19.Rad1 leaves the knight on f3 to be taken.
  const evergreen = lineOf(
    'e4 e5 Nf3 Nc6 Bc4 Bc5 b4 Bxb4 c3 Ba5 d4 exd4 O-O d3 Qb3 Qf6 e5 Qg6 Re1 Nge7 Ba3 b5 Qxb5 Rb8 Qa4 Bb6 Nbd2 Bb7 Ne4 Qf5 Bxd3 Qh5 Nf6+ gxf6 exf6 Rg8 Rad1',
  );
  const evidence = (ifTaken: number) =>
    evidenceFor(evergreen, { 36: { lines: [['Be4', worth(0.59)]] }, 37: { lines: [['Bd4', worth(0.5)], ['Rg4', worth(0.55)]] } }, { 37: ['Qxf3 Rxe7+ Nxe7 Qxd7+', worth(ifTaken)] });

  it('is an imperfect move whose bait loses for the opponent', () => {
    expect(classify(evergreen, evidence(0.78)).at(-1)).toMatchObject({ kind: 'tricky', problem: { kind: 'bait', offer: { piece: 'n', square: 'f3' } } });
  });

  it('is not a move whose bait can simply be taken', () => {
    expect(lastKind(evergreen, evidence(0.52))).toBe('inaccuracy');
    expect(lastKind(evergreen, evidence(0.62))).toBe('tricky');
    expect(lastKind(evergreen, evidence(0.62), { trickyMinTrap: 0.2 })).toBe('inaccuracy');
  });

  it('is not a move whose bait only works if a visible threat is ignored', () => {
    // 1.Nc6 attacks the queen. Nobody would take the pawn on a2 instead of saving it.
    const attack = lineOf('Nc6', '3qk3/8/8/4N3/8/8/P6r/6K1 w - - 0 1');
    const facts = evidenceFor(attack, { 0: { lines: [['Kxh2', worth(0.6)]] }, 1: { lines: [['Qd1+ Kxh2', worth(0.54)]] } }, { 1: ['Rxa2 Nxd8 Kxd8', worth(0.8)] });
    expect(lastKind(attack, facts)).not.toBe('tricky');
  });

  const queenOut = lineOf('e4 e5 Bc4 Nc6 Qh5');
  const answers = (second: number, settledAt: number) =>
    evidenceFor(queenOut, { 4: { lines: [['Nf3', worth(0.55)]] }, 5: { settledAt, lines: [['g6', worth(0.49)], ['Qe7', worth(second)]] } });

  it('is a threat with a single answer that is hard to find', () => {
    expect(classify(queenOut, answers(0.7, 9)).at(-1)).toMatchObject({ kind: 'tricky', problem: { kind: 'only-answer', threat: { kind: 'mate' }, answer: 'g7g6' } });
  });

  it('is not a threat that is easy to meet', () => {
    expect(lastKind(queenOut, answers(0.5, 9))).toBe('inaccuracy');
    expect(lastKind(queenOut, answers(0.7, 2))).toBe('inaccuracy');
  });
});

describe('classifyGame', () => {
  it('leaves out moves without evidence on both sides', () => {
    const line = lineOf('e4 e5 Nf3');
    const evidence = evidenceFor(line, { 0: { lines: [['e4', cp(30)]] }, 1: { lines: [['e5', cp(30)]] }, 3: { lines: [['Nc6', cp(30)]] } });
    expect(classify(line, evidence).map((verdict) => verdict?.kind ?? null)).toEqual(['best', null, null]);
  });

  it('gives the same answer every time', () => {
    const line = lineOf('a3 a6 h3');
    const evidence = evidenceFor(line, { 0: { lines: [['e4', cp(30)]] }, 1: { lines: [['e5', cp(0)]] }, 2: { lines: [['e4', cp(120)]] }, 3: { lines: [['e5', cp(-10)]] } });
    expect(classify(line, evidence)).toEqual(classify(line, evidence));
  });
});

describe('sanitizeConfig', () => {
  it('repairs limits that are out of order or out of range', () => {
    expect(sanitizeConfig({ excellent: 0.3, mistake: 0.01 })).toMatchObject({ excellent: 0.01, good: 0.05, inaccuracy: 0.1, mistake: 0.3 });
    expect(sanitizeConfig({ good: Number.NaN, curve: 5, trickyMinDepth: 0.2 })).toMatchObject({ good: 0.05, curve: 0.02, trickyMinDepth: 1 });
    expect(sanitizeConfig({})).toEqual(DEFAULT_CLASSIFICATION);
  });
});
