import { useState } from 'react';
import { moveNumber, type AppliedMove } from '@/chess/position';
import type { NodeId } from '@/chess/tree';
import { useGame } from '@/state/game';
import { MiniBoard } from '../components/MiniBoard';

interface Props {
  /** The node the line starts from. */
  from: NodeId;
  moves: readonly AppliedMove[];
  /** Moves that lead from `from` to the first move of the line. */
  lead?: readonly string[];
  limit?: number;
  className?: string;
}

/**
 * A line of moves. Pointing at a move shows the position in a small board; choosing it plays the line up to
 * that move as a side line.
 */
export function LineText({ from, moves, lead = [], limit = 12, className = '' }: Props) {
  const playLine = useGame((state) => state.playLine);
  const orientation = useGame((state) => state.orientation);
  const [preview, setPreview] = useState<{ index: number; x: number; y: number } | null>(null);
  const shown = moves.slice(0, limit);
  const focused = preview ? shown[preview.index] : undefined;

  return (
    <span className={className} onPointerLeave={() => setPreview(null)}>
      {shown.map((move, index) => (
        <button
          key={index}
          type="button"
          className="rounded-[3px] px-[3px] py-px text-left hover:bg-raised hover:text-ink"
          onClick={() => {
            setPreview(null);
            playLine(from, [...lead, ...shown.slice(0, index + 1).map((entry) => entry.uci)]);
          }}
          onPointerEnter={(event) => {
            if (event.pointerType !== 'mouse') return;
            const box = event.currentTarget.getBoundingClientRect();
            setPreview({ index, x: box.left, y: box.bottom });
          }}
        >
          {(move.color === 'w' || index === 0) && <span className="text-ink-3">{moveNumber(move.before)}{move.color === 'w' ? '.' : '…'}</span>}
          {move.san}
        </button>
      ))}
      {preview && focused && (
        <div
          className="pointer-events-none fixed z-40 w-48 rounded-lg border border-line-strong bg-raised p-1.5 shadow-pop"
          style={{ left: Math.min(preview.x, window.innerWidth - 204), top: preview.y + 210 > window.innerHeight ? preview.y - 228 : preview.y + 8 }}
        >
          <MiniBoard fen={focused.after} orientation={orientation} lastMove={focused} />
        </div>
      )}
    </span>
  );
}
