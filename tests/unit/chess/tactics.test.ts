import { describe, expect, it } from 'vitest';
import { applyMove, type AppliedMove } from '@/chess/position';
import { describeMaterial, findTactics, findThreat, materialOutcome } from '@/chess/tactics';

/** Plays SAN moves and returns them all. */
function line(fen: string, ...sans: string[]): AppliedMove[] {
  let current = fen;
  return sans.map((san) => {
    const move = applyMove(current, san);
    if (!move) throw new Error(`Illegal test move ${san}`);
    current = move.after;
    return move;
  });
}

const motifs = (fen: string, ...sans: string[]) => {
  const [move, ...rest] = line(fen, ...sans);
  return findTactics(move!, rest).map((tactic) => `${tactic.motif}: ${tactic.text}`);
};

describe('findTactics', () => {
  it.each([
    ['a knight fork', 'r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1', ['Nc7+'], 'fork: forks the king and the rook'],
    ['a fork of equal pieces', '4k3/8/2r3r1/8/8/2N5/8/4K3 w - - 0 1', ['Ne4', 'Kd8', 'Nc5'], null],
    ['a pawn fork', '4k3/8/2n1b3/8/2PP4/8/8/4K3 w - - 0 1', ['d5'], 'fork: forks the knight and the bishop'],
    ['a pin to the king', 'r1bqkbnr/ppp2ppp/2np4/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 0 4', ['Bb5'], 'pin: pins the knight to the king'],
    ['a skewer', '4q3/8/8/4k3/8/8/8/R5K1 w - - 0 1', ['Re1+'], 'skewer: skewers the king and the queen'],
    ['a discovered attack', '4k3/6q1/8/8/3N4/8/1B6/4K3 w - - 0 1', ['Nb3'], 'discovered-attack: opens a line for the bishop against the queen'],
    ['a discovered check', '4k3/8/8/8/4N3/8/8/4R1K1 w - - 0 1', ['Nc5+'], 'discovered-check: discovers a check from the rook'],
    ['a double check', '4k3/8/8/8/4N3/8/8/4R1K1 w - - 0 1', ['Nd6+'], 'double-check: gives double check'],
    ['a loose piece', '4k3/8/8/3n4/8/8/6B1/4K3 w - - 0 1', ['Bxd5'], 'undefended-piece: takes an undefended knight'],
    ['a trapped bishop', '4k3/8/8/1pp5/8/1B6/P1P5/4K3 b - - 0 1', ['c4'], 'trapped-piece: traps the bishop on b3'],
    ['a removed defender', '4k3/1p6/2n5/1B6/3b4/8/8/3RK3 w - - 0 1', ['Bxc6+', 'bxc6', 'Rxd4'], 'removes-defender: removes the defender of the bishop on d4'],
    ['a back-rank mate', '6k1/5ppp/8/8/8/8/8/3R2K1 w - - 0 1', ['Rd8#'], 'back-rank: uses the weak back rank'],
    ['a promotion', '8/P6k/8/8/8/8/8/K7 w - - 0 1', ['a8=Q'], 'promotion: promotes to a queen'],
  ] as const)('sees %s', (_name, fen, sans, expected) => {
    const found = motifs(fen, ...sans);
    if (expected) expect(found).toContain(expected);
    else expect(found).toEqual([]);
  });

  it.each([
    ['an attack on protected equal pieces', '4k3/1p3p2/2n1n3/8/8/1N2P3/8/6K1 w - - 0 1', 'Nd4'],
    ['a forking piece that can be taken', '4k3/8/3q4/1p2r3/8/8/3N4/6K1 w - - 0 1', 'Nc4'],
    ['a pawn that forks but is itself loose', '4k3/8/2n1b3/8/3P4/8/8/4K3 w - - 0 1', 'd5'],
    ['a line through an own piece', '4k3/8/8/3n4/8/3P4/8/3RK3 w - - 0 1', 'Rd2'],
    ['quiet development', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'Nf3'],
    ['an ordinary trade', '4k3/2p5/3n4/8/4N3/8/8/4K3 w - - 0 1', 'Nxd6+'],
  ])('is not fooled by %s', (_name, fen, san) => expect(motifs(fen, san).filter((text) => !text.startsWith('promotion'))).toEqual([]));
});

describe('findThreat', () => {
  it('sees a mate that would come next', () => {
    const [move] = line('r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/8/PPPP1PPP/RNBQK1NR w KQkq - 2 3', 'Qh5');
    expect(findThreat(move!)).toMatchObject({ kind: 'mate', move: { san: 'Qxf7#' } });
  });

  it('sees a new attack on a piece, but not one that was there before', () => {
    const [attack] = line('4k3/8/8/3n4/8/8/8/4KB2 w - - 0 1', 'Bg2');
    expect(findThreat(attack!)).toMatchObject({ kind: 'capture', value: 3, squares: ['d5'] });
    const [waiting] = line('4k3/8/8/3n4/8/8/6B1/4K3 w - - 0 1', 'Kd2');
    expect(findThreat(waiting!)).toBeNull();
  });

  it('sees two targets at once', () => {
    const [fork] = line('4k3/8/2r3r1/8/8/2N5/8/4K3 w - - 0 1', 'Nd5');
    expect(findThreat(fork!)).toBeNull();
    const [real] = line('2r1k1r1/8/8/3N4/8/8/8/4K3 w - - 0 1', 'Ne7');
    expect(findThreat(real!)).toMatchObject({ kind: 'fork', value: 5 });
  });
});

describe('materialOutcome', () => {
  it.each([
    ['a free piece', '4k3/8/8/3n4/8/8/6B1/4K3 w - - 0 1', ['Bxd5'], 3, 'a knight'],
    ['the exchange', '4k3/8/2p5/3r4/8/5B2/8/4K3 w - - 0 1', ['Bxd5', 'cxd5'], 2, 'the exchange'],
    ['a pawn after a full trade', '4k3/2p5/3n4/8/4N3/8/3R4/4K3 w - - 0 1', ['Nxd6+', 'cxd6', 'Rxd6'], 1, 'a pawn'],
    ['a queen for a rook', '4k3/8/4p3/3q4/8/8/3R4/4K3 w - - 0 1', ['Rxd5', 'exd5'], 4, 'a queen for a rook'],
    ['a new queen', '8/P6k/8/8/8/8/8/K7 w - - 0 1', ['a8=Q'], 8, 'a queen for a pawn'],
  ] as const)('counts %s', (_name, fen, sans, value, text) => {
    const outcome = materialOutcome(line(fen, ...sans), 'w');
    expect(outcome.value).toBe(value);
    expect(describeMaterial(outcome)).toBe(text);
  });

  it('does not stop in the middle of an exchange', () => {
    const cut = line('4k3/2p5/3n4/8/4N3/8/8/4K3 w - - 0 1', 'Nxd6+');
    expect(materialOutcome(cut, 'w')).toMatchObject({ value: 0, plies: 0 });
  });

  it('counts from either side', () => {
    const moves = line('4k3/8/8/3n4/8/8/6B1/4K3 w - - 0 1', 'Bxd5');
    expect(materialOutcome(moves, 'b')).toMatchObject({ value: -3, won: [], lost: ['n'] });
  });
});
