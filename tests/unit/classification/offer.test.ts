import { describe, expect, it } from 'vitest';
import { applyMove } from '@/chess/position';
import { findOffer } from '@/classification/offer';

const offer = (fen: string, san: string) => {
  const move = applyMove(fen, san);
  if (!move) throw new Error(`Illegal test move ${san}`);
  return findOffer(move);
};

describe('findOffer', () => {
  it('sees a piece given for one or two pawns', () => {
    // The Opera Game, 10.Nxb5: a knight for two pawns.
    expect(offer('rn2kb1r/p3qppp/2p2n2/1p2p1B1/2B1P3/1QN5/PPP2PPP/R3K2R w KQkq - 0 10', 'Nxb5')).toMatchObject({ value: 1, piece: 'n', how: 'moved', isSacrifice: true });
    // The classic bishop sacrifice on h7.
    expect(offer('4rrk1/5ppp/8/8/8/3B4/8/6K1 w - - 0 1', 'Bxh7+')).toMatchObject({ value: 2, piece: 'b', square: 'h7', acceptance: 'g8h7', isSacrifice: true });
  });

  it('sees an exchange sacrifice, but not an even trade', () => {
    expect(offer('4k3/2p5/3n4/8/8/8/3R4/4K3 w - - 0 1', 'Rxd6')).toMatchObject({ value: 2, piece: 'r', isSacrifice: true });
    expect(offer('4k3/2p5/3r4/8/8/8/3R4/4K3 w - - 0 1', 'Rxd6')).toBeNull();
    expect(offer('4k3/2p5/3n4/8/4N3/8/8/4K3 w - - 0 1', 'Nxd6+')).toBeNull();
  });

  it('sees a piece that is left behind', () => {
    expect(offer('4k3/8/8/1p6/2B5/8/8/4K3 w - - 0 1', 'Ke2')).toMatchObject({ value: 3, piece: 'b', square: 'c4', how: 'left', isSacrifice: true });
  });

  it('does not call it a sacrifice when one of two pieces had to go', () => {
    // The pawn on d4 attacks the knight and the bishop, and no move saves both.
    expect(offer('4k3/8/8/4p3/3p4/2N1B3/8/4K3 w - - 0 1', 'Bf2')).toMatchObject({ value: 3, piece: 'n', isSacrifice: false });
  });

  it('does not call it a sacrifice when a check left hardly a choice', () => {
    // White is in check from the rook and puts the bishop in between, where it can be taken.
    expect(offer('4r3/7k/8/8/2B5/8/3P1P2/3RK1N1 w - - 0 1', 'Be6')).toMatchObject({ piece: 'b', how: 'moved', isSacrifice: false });
    // Without the pawns the king has two more squares.
    expect(offer('4r3/7k/8/8/2B5/8/8/3RK1N1 w - - 0 1', 'Be6')).toMatchObject({ piece: 'b', how: 'moved', isSacrifice: true });
  });

  it('reports a loose pawn as bait, never as a sacrifice', () => {
    expect(offer('4k3/8/8/4r3/8/4P3/8/4K3 w - - 0 1', 'Kf2')).toBeNull();
    expect(offer('4k3/8/8/8/4r3/4P3/8/4K3 w - - 0 1', 'Kd1')).toMatchObject({ value: 1, piece: 'p', isSacrifice: false });
  });

  it('has nothing to say after checkmate', () => {
    expect(offer('7k/8/6K1/8/8/8/8/R7 w - - 0 1', 'Ra8#')).toBeNull();
  });
});
