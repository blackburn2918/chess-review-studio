import { describe, expect, it } from 'vitest';
import { capturedPieces, indexSquare, isDarkSquare, materialBalance, parseBoard, squareIndex } from '@/chess/board';
import { SQUARES, START_FEN } from '@/chess/position';

describe('board array', () => {
  it('maps squares to indexes and back', () => {
    expect(SQUARES.map((square) => indexSquare(squareIndex(square)))).toEqual(SQUARES);
    expect(squareIndex('a8')).toBe(0);
    expect(squareIndex('h1')).toBe(63);
  });

  it('knows the square colours', () => {
    expect(isDarkSquare('a1')).toBe(true);
    expect(isDarkSquare('h1')).toBe(false);
    expect(isDarkSquare('d8')).toBe(true);
  });

  it('reads pieces from a FEN', () => {
    const board = parseBoard(START_FEN);
    expect(board).toHaveLength(64);
    expect(board[squareIndex('e1')]).toEqual({ color: 'w', type: 'k' });
    expect(board[squareIndex('d8')]).toEqual({ color: 'b', type: 'q' });
    expect(board[squareIndex('e4')]).toBeNull();
    expect(materialBalance(board)).toBe(0);
  });
});

describe('capturedPieces', () => {
  it('lists what each side has taken, most valuable first', () => {
    const board = parseBoard('rnb1kbnr/ppp2ppp/8/8/8/8/PPPPPPPP/RNBQKB1R w KQkq - 0 1');
    expect(capturedPieces(board)).toEqual({ w: ['q', 'p', 'p'], b: ['n'] });
  });

  it('does not count a promoted pawn as a captured one', () => {
    // White promoted a pawn: two queens, seven pawns, nothing lost.
    const board = parseBoard('4k3/8/8/8/8/8/PPPPPPP1/RNBQKBNQ w - - 0 1');
    expect(capturedPieces(board).b).toEqual(['r']);
  });
});
