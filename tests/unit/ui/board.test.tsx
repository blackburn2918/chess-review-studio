// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { START_FEN, type Color, type Square } from '@/chess/position';
import { Board } from '@/ui/board/Board';
import { cellOf } from '@/ui/board/geometry';
import type { Shape } from '@/ui/board/shapes';

const SIZE = 800;
beforeAll(() => {
  vi.stubGlobal('CSS', { supports: () => true });
  // The test browser has no layout, so the board is given a size of 800 x 800 pixels.
  Element.prototype.getBoundingClientRect = () => ({ left: 0, top: 0, width: SIZE, height: SIZE, right: SIZE, bottom: SIZE, x: 0, y: 0, toJSON: () => '' });
  Element.prototype.setPointerCapture = () => undefined;
});
afterEach(cleanup);

function setup(fen = START_FEN, orientation: Color = 'w', props: Partial<Parameters<typeof Board>[0]> = {}) {
  const onMove = vi.fn();
  const onIllegal = vi.fn();
  const view = render(<Board fen={fen} orientation={orientation} onMove={onMove} onIllegal={onIllegal} {...props} />);
  const board = view.container.querySelector('.board')!;
  const at = (square: Square) => {
    const { col, row } = cellOf(square, orientation);
    return { clientX: (col + 0.5) * (SIZE / 8), clientY: (row + 0.5) * (SIZE / 8), pointerId: 1 };
  };
  const down = (square: Square, init: object = {}) => fireEvent.pointerDown(board, { ...at(square), button: 0, ...init });
  const move = (square: Square) => fireEvent.pointerMove(board, at(square));
  const up = (square: Square) => fireEvent.pointerUp(board, at(square));
  const click = (square: Square) => {
    down(square);
    up(square);
  };
  const drag = (from: Square, to: Square, init: object = {}) => {
    down(from, init);
    move(to);
    up(to);
  };
  const count = (selector: string) => view.container.querySelectorAll(selector).length;
  return { ...view, onMove, onIllegal, click, drag, down, up, count };
}

describe('Board', () => {
  it('shows all pieces of a position', () => {
    const { count } = setup();
    expect(count('.board-piece')).toBe(32);
  });

  it('plays a move with two clicks and marks where the piece can go', () => {
    const { click, onMove, count } = setup();
    click('g1');
    expect(count('.is-selected')).toBe(1);
    expect(count('.is-target')).toBe(2);
    click('f3');
    expect(onMove).toHaveBeenCalledExactlyOnceWith({ from: 'g1', to: 'f3' });
    expect(count('.is-target')).toBe(0);
  });

  it('marks captures differently from empty squares', () => {
    const { click, count } = setup('4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1');
    click('e4');
    expect(count('.is-target')).toBe(1);
    expect(count('.is-capture-target')).toBe(1);
  });

  it('plays a move by dragging, and refuses an illegal one', () => {
    const { drag, onMove, onIllegal } = setup();
    drag('e2', 'e5');
    expect(onMove).not.toHaveBeenCalled();
    expect(onIllegal).toHaveBeenCalledOnce();
    drag('e2', 'e4');
    expect(onMove).toHaveBeenCalledExactlyOnceWith({ from: 'e2', to: 'e4' });
  });

  it('does not let the side that is not to move play', () => {
    const { drag, click, onMove, count } = setup();
    drag('e7', 'e5');
    click('e7');
    expect(onMove).not.toHaveBeenCalled();
    expect(count('.is-selected')).toBe(0);
  });

  it('works from the side of Black', () => {
    const { drag, onMove } = setup('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1', 'b');
    drag('g8', 'f6');
    expect(onMove).toHaveBeenCalledExactlyOnceWith({ from: 'g8', to: 'f6' });
  });

  it('changes the choice when another own piece is clicked, and drops it on a second click', () => {
    const { click, onMove, container, count } = setup();
    click('g1');
    click('b1');
    expect(container.querySelector<HTMLElement>('.is-selected')!.style.left).toBe('12.5%');
    click('b1');
    expect(count('.is-selected')).toBe(0);
    expect(onMove).not.toHaveBeenCalled();
  });

  it('asks which piece a pawn becomes, and can be cancelled', () => {
    const { drag, onMove, getByRole, queryByRole } = setup('8/P6k/8/8/8/8/8/K7 w - - 0 1');
    drag('a7', 'a8');
    expect(onMove).not.toHaveBeenCalled();
    fireEvent.click(getByRole('button', { name: 'knight' }));
    expect(onMove).toHaveBeenCalledExactlyOnceWith({ from: 'a7', to: 'a8', promotion: 'n' });
    drag('a7', 'a8');
    act(() => void window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
    expect(queryByRole('dialog')).toBeNull();
    expect(onMove).toHaveBeenCalledOnce();
  });

  it('marks a king in check and the last move', () => {
    const { count } = setup('4k3/8/8/8/8/8/4R3/4K3 b - - 0 1', 'w', { lastMove: { from: 'a2', to: 'e2' } });
    expect(count('.is-check')).toBe(1);
    expect(count('.is-last')).toBe(2);
  });

  it('draws arrows with the right button, in the colour of the modifier key', () => {
    const drawn: Shape[][] = [];
    const { drag, onMove } = setup(START_FEN, 'w', { onShapesChange: (shapes) => drawn.push(shapes) });
    drag('g1', 'f3', { button: 2 });
    drag('e4', 'e4', { button: 2, shiftKey: true });
    expect(drawn).toEqual([[{ from: 'g1', to: 'f3', color: 'green' }], [{ from: 'e4', to: 'e4', color: 'red' }]]);
    expect(onMove).not.toHaveBeenCalled();
  });

  it('clears drawings with a click', () => {
    const drawn: Shape[][] = [];
    const { click } = setup(START_FEN, 'w', { shapes: [{ from: 'g1', to: 'f3', color: 'green' }], onShapesChange: (shapes) => drawn.push(shapes) });
    click('e5');
    expect(drawn).toEqual([[]]);
  });

  it('does not accept moves when it is only for looking', () => {
    const { drag, count } = setup(START_FEN, 'w', { onMove: undefined });
    drag('e2', 'e4');
    expect(count('.is-movable')).toBe(0);
  });
});
