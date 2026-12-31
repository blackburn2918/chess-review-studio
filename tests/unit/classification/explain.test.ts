import { describe, expect, it } from 'vitest';
import { classifyGame } from '@/classification/classify';
import { DEFAULT_CLASSIFICATION as config } from '@/classification/config';
import type { GameEvidence, GameLine } from '@/classification/evidence';
import { explain, lineText, moveText } from '@/classification/explain';
import type { Score } from '@/engine/types';
import { cp, evidenceFor, lineOf, mate, over, worth } from '../../support/evidence';

const opening = { eco: 'C50', name: 'Italian Game' };
function explainLast(line: GameLine, evidence: GameEvidence, bookPlies = 0) {
  const verdict = classifyGame({ line, evidence, bookPlies, config }).at(-1)!;
  return { kind: verdict.kind, ...explain(verdict, { line, evidence, config, opening }) };
}

describe('explanations of errors', () => {
  it('names a mate that was allowed, and how it goes', () => {
    const line = lineOf('e4 e5 Bc4 Nc6 Qh5 Nf6');
    const result = explainLast(line, evidenceFor(line, { 5: { lines: [['g6 Qf3', cp(-30)]] }, 6: { lines: [['Qxf7#', mate(1)]] } }));
    expect(result).toMatchObject({ kind: 'blunder', headline: 'It allows mate at once: 4.Qxf7#.', themes: ['allowed-mate'] });
    expect(result.details.at(-1)).toBe('Better was 3...g6: Black is level (-0.30).');
    expect(result.rule).toMatch(/^Expected points 0\.53 → 0\.00, a loss of 0\.53\. From 0\.20 on it is a blunder\.$/);
    expect(result.lines.map((entry) => entry.label)).toEqual(['Best', 'Best reply']);
  });

  it('names a mate that was missed', () => {
    const line = lineOf('Ra2', '7k/8/6K1/8/8/8/8/R7 w - - 0 1');
    const result = explainLast(line, evidenceFor(line, { 0: { lines: [['Ra8#', mate(1)]] }, 1: { lines: [['Kg8', cp(300)]] } }));
    expect(result.headline).toContain('1.Ra8# was mate');
    expect(result.themes).toEqual(['missed-mate']);
  });

  it('says which piece was left to be taken', () => {
    const line = lineOf('Nd4', '4k3/8/1b6/8/8/5N2/8/4K3 w - - 0 1');
    const result = explainLast(line, evidenceFor(line, { 0: { lines: [['Ke2 Kd7', cp(0)]] }, 1: { lines: [['Bxd4 Kd2', cp(-350)]] } }));
    expect(result).toMatchObject({ kind: 'blunder', headline: '1...Bxd4 wins a knight.', themes: ['hung-piece'] });
  });

  it('counts what the move itself captured', () => {
    // 1.Nxe6 takes a bishop and loses the knight. Only the pawn that falls later is a loss.
    const line = lineOf('Nxe6', '6k1/5p2/4b3/8/3N4/8/P6r/4K3 w - - 0 1');
    const result = explainLast(line, evidenceFor(line, { 0: { lines: [['Nf3 Rh1+', worth(0.5)]] }, 1: { lines: [['fxe6 Kf1 Rxa2', worth(0.38)]] } }));
    expect(result.headline).toBe("1...fxe6 wins a knight and a pawn for a bishop.");
  });

  it('recognises a fork that was walked into', () => {
    const line = lineOf('h6', 'r3k3/7p/8/1N6/8/8/8/4K3 b - - 0 1');
    const result = explainLast(line, evidenceFor(line, { 0: { lines: [['Kd7 Kd2', cp(-300)]] }, 1: { lines: [['Nc7+ Kd7 Nxa8', cp(300)]] } }));
    expect(result).toMatchObject({ headline: '2.Nc7+ forks the king and the rook and wins a rook.', themes: ['allowed-fork'] });
  });

  it('says what could have been won', () => {
    const line = lineOf('Kf2', '6k1/8/8/3n4/8/8/6B1/6K1 w - - 0 1');
    const result = explainLast(line, evidenceFor(line, { 0: { lines: [['Bxd5+ Kg7', cp(350)]] }, 1: { lines: [['Nf4 Bf3', cp(0)]] } }));
    expect(result).toMatchObject({ headline: 'It misses 1.Bxd5+, which wins a knight.', themes: ['missed-capture'] });
  });

  it('falls back to the evaluation when nothing concrete happens', () => {
    const line = lineOf('a3');
    const result = explainLast(line, evidenceFor(line, { 0: { lines: [['e4', worth(0.55)]] }, 1: { lines: [['e5', worth(0.47)]] } }));
    expect(result.kind).toBe('inaccuracy');
    expect(result.themes).toEqual(['positional']);
    expect(result.headline).toMatch(/^After 1\.\.\.e5, Black is slightly better \(-0\.33\)\. Before the move the evaluation was \+0\.54\.$/);
  });
});

describe('explanations of good moves', () => {
  it('gives the reason for a sacrifice', () => {
    const line = lineOf('e4 e5 Nf3 Nc6 Bc4 d6 Nc3 Bg4 h3 Bh5 Nxe5');
    const evidence = evidenceFor(
      line,
      { 10: { lines: [['Nxe5 Nxe5', worth(0.67)], ['g4', worth(0.6)]] }, 11: { lines: [['Nxe5 Qxh5 Nxc4', worth(0.67)]] } },
      { 11: ['Bxd1 Bxf7+ Ke7 Nd5#', mate(2)] },
    );
    const result = explainLast(line, evidence);
    expect(result.headline).toBe('A sound sacrifice: White leaves the queen on d1 to be taken.');
    expect(result.details[0]).toBe('If Black takes with 6...Bxd1, 7.Bxf7+ follows and White has a forced mate in 2.');
    expect(result.rule).toContain('offers material worth 5 pawns');
    expect(result.details.join(' ')).not.toContain('material back');
    expect(result.lines.map((entry) => entry.label)).toEqual(['If it is taken', 'Best defence']);
    expect(lineText(result.lines[0]!.moves)).toBe('6...Bxd1 7.Bxf7+ Ke7 8.Nd5#');
  });

  it('says so when the material comes back', () => {
    // 1.Nf3 opens the file of the rook and leaves the bishop to be taken.
    const offer = (fen: string, taken: string) => {
      const line = lineOf('Nf3', fen);
      const result = explainLast(line, evidenceFor(line, { 0: { lines: [['Nf3', worth(0.7)], ['Bb3', worth(0.6)]] }, 1: { lines: [['Ke7', worth(0.7)]] } }, { 1: [taken, worth(0.7)] }));
      expect(result.kind).toBe('brilliant');
      return result.details[1];
    };
    expect(offer('4k3/8/8/1p1n4/2B5/8/3N4/3RK3 w - - 0 1', 'bxc4 Rxd5')).toBe("In the engine's line, White gets the material back.");
    expect(offer('3qk3/8/8/1p6/2B5/8/3N4/3RK3 w - - 0 1', 'bxc4 Rxd8+ Kxd8')).toBe("In the engine's line, White then wins a queen for a rook and a bishop.");
  });

  it('says what makes a move Great', () => {
    const line = lineOf('Qe4+', '4k3/8/8/8/3n4/8/2Q5/4K3 w - - 0 1');
    expect(explainLast(line, evidenceFor(line, { 0: { lines: [['Qe4+', worth(0.86)], ['Qd1', worth(0.6)]] }, 1: { lines: [['Ne6', worth(0.86)]] } }))).toMatchObject({
      kind: 'great',
      headline: 'The only good move: it keeps the win.',
      rule: 'The second-best move gives 0.60 instead of 0.86. A gap of 0.10 makes a move Great.',
    });
  });

  it('says what happened to a mate instead of counting points that were not lost', () => {
    const line = lineOf('a3');
    const after = (before: Score, now: Score) => explainLast(line, evidenceFor(line, { 0: { lines: [['e4', before]] }, 1: { lines: [['e5', now]] } }));
    expect(after(mate(2), mate(3))).toMatchObject({
      kind: 'good',
      headline: 'It still mates, but 2 moves later than 1.e4.',
      rule: 'There was a mate in 2, and now it takes 2 moves longer. One move longer is Excellent, two are Good, more is a Miss.',
    });
    expect(after(mate(1), mate(1))).toMatchObject({ kind: 'excellent', headline: 'It still mates, but 1 move later than 1.e4.' });
    expect(after(mate(2), mate(6))).toMatchObject({ kind: 'miss', headline: 'A missed chance: 1.e4 starts a forced mate in 2.' });
    expect(after(mate(6), cp(900))).toMatchObject({
      kind: 'good',
      headline: 'It lets a mate in 6 go, but the position stays won.',
      rule: 'There was a mate in 6, and it is gone. Letting a mate in 4 or more go is Good with more than 2.25 pawns left, otherwise a Miss.',
    });
    expect(after(mate(3), cp(900))).toMatchObject({ kind: 'miss', rule: 'There was a mate in 3, and it is gone. Letting a mate in 3 or less go is always a Miss.' });
    expect(after(cp(-1300), mate(-6))).toMatchObject({
      kind: 'good',
      headline: 'The position was lost anyway, but now Black has a forced mate in 6.',
      rule: 'It lets the opponent mate in 6. Allowing a mate in 4 or more is at least an Inaccuracy, but Good when the position was 9.5 pawns or more behind anyway.',
    });
    expect(after(cp(-1300), mate(-2))).toMatchObject({ kind: 'mistake', rule: 'It lets the opponent mate in 2. Allowing a mate in 3 or less is at least a Mistake.' });
    expect(after(mate(-6), mate(-4))).toMatchObject({ kind: 'excellent', headline: 'The mate could not be stopped any more.', rule: 'The opponent had a mate in 6, now it is one in 4. When the game is lost anyway, that is Excellent.' });
    expect(after(mate(-6), mate(-1))).toMatchObject({ kind: 'inaccuracy', rule: 'The opponent had a mate in 6, now it is one in 1. To be mated that much sooner is an Inaccuracy.' });
  });

  it('says which error a Great capture punishes', () => {
    const line = lineOf('Ke7 Rxd5', '4k3/8/8/3b4/8/8/8/3RK3 b - - 0 1');
    const result = explainLast(line, evidenceFor(line, { 0: { lines: [['Bf3', worth(0.5)]] }, 1: { lines: [['Rxd5', worth(0.86)], ['Kd2', worth(0.5)]] }, 2: { lines: [['Ke6', worth(0.86)]] } }));
    expect(result).toMatchObject({ kind: 'great', headline: 'The only good move: it turns the game.' });
    expect(result.details).toContain('It punishes 1...Ke7.');
    expect(result.rule).toBe(
      "The second-best move gives 0.50 instead of 0.86. A gap of 0.10 makes a move Great; one that wins material also has to punish an error. The opponent's last move changed who is better: before it, White had 0.50 expected points.",
    );
  });

  it('says why a trade can be Great', () => {
    const line = lineOf('Nxd5', '4k3/8/4p3/3n4/8/2N5/8/4K3 w - - 0 1');
    const facts = evidenceFor(line, { 0: { lines: [['Nxd5', worth(0.6)], ['Ne4', worth(0.4)]] }, 1: { lines: [['exd5', worth(0.6)]] } });
    expect(explainLast(line, facts)).toMatchObject({ kind: 'great', rule: 'The second-best move gives 0.40 instead of 0.60. A gap of 0.10 makes a move Great, and this capture wins no material.' });
  });

  it('says that a recapture takes back, not that it wins', () => {
    const line = lineOf('e4 d5 exd5 Qxd5');
    const result = explainLast(line, evidenceFor(line, { 3: { lines: [['Qxd5', cp(30)], ['Nf6', cp(60)]] }, 4: { lines: [['Nc3 Qa5', cp(35)]] } }));
    expect(result).toMatchObject({ kind: 'best', headline: "The engine's first choice.", details: ['It takes back the pawn.'] });
  });

  it('names the opening, checkmate and forced moves', () => {
    const book = lineOf('e4');
    expect(explainLast(book, evidenceFor(book, { 0: { lines: [['e4', cp(30)]] }, 1: { lines: [['e5', cp(30)]] } }), 1)).toMatchObject({
      headline: 'Opening theory: Italian Game.',
      rule: 'The move belongs to a known opening line and loses 0.00, less than 0.15.',
    });
    const mating = lineOf('Ra8#', '7k/8/6K1/8/8/8/8/R7 w - - 0 1');
    expect(explainLast(mating, evidenceFor(mating, { 0: { lines: [['Ra8#', mate(1)]] }, 1: { lines: [['', over('w')]] } })).details).toEqual(['It is checkmate.']);
    const forced = lineOf('Kg8', '7k/8/5K2/8/8/8/8/7R b - - 0 1');
    expect(explainLast(forced, evidenceFor(forced, { 0: { lines: [['Kg8', cp(900)]] }, 1: { lines: [['Rg1+', cp(900)]] } })).headline).toBe('The only legal move.');
  });

  it('writes moves the way books do', () => {
    const { moves } = lineOf('e4 e5 Nf3');
    expect(moves.map(moveText)).toEqual(['1.e4', '1...e5', '2.Nf3']);
    expect(lineText(moves)).toBe('1.e4 e5 2.Nf3');
    expect(lineText(moves.slice(1))).toBe('1...e5 2.Nf3');
    expect(lineText(moves, 1)).toBe('1.e4');
  });
});
