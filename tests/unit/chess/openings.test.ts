import { describe, expect, it } from 'vitest';
import { followBook, loadBook } from '@/chess/openings';
import { parsePgn } from '@/chess/pgn';
import { mainline } from '@/chess/tree';

const fensOf = (pgn: string) => mainline(parsePgn(pgn)[0]!.tree).map((node) => node.fen);

describe('opening book', () => {
  it('names an opening and counts the moves that stay in theory', async () => {
    const book = await loadBook();
    const najdorf = followBook(book, fensOf('1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 a6 6. Ke2 Kd7'));
    expect(najdorf.opening).toEqual({ eco: 'B90', name: 'Sicilian Defense: Najdorf Variation' });
    expect(najdorf.bookPlies).toBe(10);
  });

  it('recognises an opening that is reached by another move order', async () => {
    const book = await loadBook();
    const direct = followBook(book, fensOf('1. d4 Nf6 2. c4 e6 3. Nc3 Bb4'));
    const transposed = followBook(book, fensOf('1. c4 e6 2. Nc3 Nf6 3. d4 Bb4'));
    expect(direct.opening?.name).toMatch(/^Nimzo-Indian/);
    expect(transposed.opening).toEqual(direct.opening);
  });

  it('goes on after a short gap, because that is only another move order', async () => {
    // The table has the London System with 2.Nf3 and 3.Bf4, but not the position after 2.Bf4 Nf6.
    expect(followBook(await loadBook(), fensOf('1. d4 d5 2. Bf4 Nf6 3. Nf3 g5')).bookPlies).toBe(5);

    const bookOf = (...known: number[]) => ({ has: (fen: string) => known.includes(Number(fen)), nameAt: () => null });
    const game = Array.from({ length: 12 }, (_, ply) => String(ply));
    expect(followBook(bookOf(1, 2, 5), game).bookPlies).toBe(5);
    expect(followBook(bookOf(1, 2, 6), game).bookPlies).toBe(2);
  });

  it('knows nothing about unusual play', async () => {
    const book = await loadBook();
    expect(followBook(book, fensOf('1. e4 e5 2. Ke2 Ke7 3. Ke3 Ke6')).bookPlies).toBeLessThanOrEqual(3);
    expect(followBook(book, ['4k3/8/8/8/8/8/8/4K3 w - - 0 1'])).toEqual({ opening: null, bookPlies: 0 });
  });
});
