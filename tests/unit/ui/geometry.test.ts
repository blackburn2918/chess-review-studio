import { describe, expect, it } from 'vitest';
import { SQUARES } from '@/chess/position';
import { arrowPath, cellOf, squareAt } from '@/ui/board/geometry';

describe('board geometry', () => {
  it('maps every square to a cell and back, for both orientations', () => {
    for (const orientation of ['w', 'b'] as const) {
      for (const square of SQUARES) {
        const { col, row } = cellOf(square, orientation);
        expect(squareAt(col, row, orientation)).toBe(square);
      }
    }
    expect(cellOf('a1', 'w')).toEqual({ col: 0, row: 7 });
    expect(cellOf('a1', 'b')).toEqual({ col: 7, row: 0 });
    expect(squareAt(8, 0, 'w')).toBeNull();
  });

  it('bends arrows for knight moves only', () => {
    const corners = (path: string) => path.split('L').length;
    expect(corners(arrowPath('e2', 'e4', 'w'))).toBe(7);
    expect(corners(arrowPath('g1', 'f3', 'w'))).toBe(9);
    expect(arrowPath('e4', 'e4', 'w')).toBe('');
  });
});
