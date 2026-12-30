import { useRef, type PointerEvent } from 'react';
import { useSettings } from '@/state/settings';

const SMALLEST = 280;

/** Drag the corner to resize the board. A double click goes back to the automatic size. */
export function ResizeHandle() {
  const start = useRef<{ x: number; y: number; size: number } | null>(null);
  const update = useSettings((state) => state.update);

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    const board = event.currentTarget.parentElement;
    if (!board) return;
    start.current = { x: event.clientX, y: event.clientY, size: board.getBoundingClientRect().width };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!start.current) return;
    const change = Math.max(event.clientX - start.current.x, event.clientY - start.current.y);
    update({ boardSize: Math.round(Math.max(SMALLEST, start.current.size + change)) });
  };
  return (
    <div
      className="resize-handle"
      title="Drag to resize the board, double-click to fit the window"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={() => (start.current = null)}
      onPointerCancel={() => (start.current = null)}
      onDoubleClick={() => update({ boardSize: null })}
    />
  );
}
