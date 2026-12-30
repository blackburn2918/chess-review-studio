import { describe, expect, it } from 'vitest';
import { applyMove, START_FEN, type Square } from '@/chess/position';
import { firstFrame, nextFrame, type Frame } from '@/ui/board/motion';

const idAt = (frame: Frame, square: Square) => frame.pieces.find((entry) => entry.square === square)?.id;

function step(fen: string, san: string) {
  const move = applyMove(fen, san)!;
  const before = firstFrame(fen, 'w');
  const after = nextFrame(before, move.after, 'w');
  return { before, after, back: nextFrame(after, fen, 'w') };
}

describe('piece motion', () => {
  it('keeps the identity of the piece that moves, and of all others', () => {
    const { before, after } = step(START_FEN, 'Nf3');
    expect(idAt(after, 'f3')).toBe(idAt(before, 'g1'));
    expect([...after.moved]).toEqual([idAt(before, 'g1')]);
    expect(after.leaving).toEqual([]);
    expect(after.entered.size).toBe(0);
  });

  it('lets a captured piece leave, and brings one back when stepping backwards', () => {
    const { before, after, back } = step('4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1', 'exd5');
    expect(idAt(after, 'd5')).toBe(idAt(before, 'e4'));
    expect(after.leaving.map((entry) => entry.id)).toEqual([idAt(before, 'd5')]);
    expect(idAt(back, 'e4')).toBe(idAt(before, 'e4'));
    expect(back.entered.size).toBe(1);
  });

  it('moves both pieces when castling', () => {
    const { before, after } = step('4k3/8/8/8/8/8/8/R3K2R w KQ - 0 1', 'O-O');
    expect(idAt(after, 'g1')).toBe(idAt(before, 'e1'));
    expect(idAt(after, 'f1')).toBe(idAt(before, 'h1'));
    expect(after.moved.size).toBe(2);
  });

  it('removes the right pawn for en passant', () => {
    const { before, after } = step('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1', 'exd6');
    expect(after.leaving.map((entry) => entry.square)).toEqual(['d5']);
    expect(idAt(after, 'd6')).toBe(idAt(before, 'e5'));
  });

  it('turns the pawn itself into the promoted piece, in both directions', () => {
    const { before, after, back } = step('3rk3/2P5/8/8/8/8/8/4K3 w - - 0 1', 'cxd8=Q+');
    expect(idAt(after, 'd8')).toBe(idAt(before, 'c7'));
    expect(after.pieces.find((entry) => entry.square === 'd8')?.piece).toEqual({ color: 'w', type: 'q' });
    expect(after.leaving).toHaveLength(1);
    expect(idAt(back, 'c7')).toBe(idAt(before, 'c7'));
  });

  it('survives a jump between unrelated positions without duplicate ids', () => {
    const jump = nextFrame(firstFrame(START_FEN, 'w'), '4k3/8/8/8/8/5N2/3Q4/4K3 w - - 0 1', 'w');
    expect(jump.pieces).toHaveLength(4);
    expect(new Set(jump.pieces.map((entry) => entry.id)).size).toBe(4);
    expect(jump.pieces.map((entry) => entry.id)).toEqual(jump.pieces.map((entry) => entry.id).sort((a, b) => a - b));
  });
});
