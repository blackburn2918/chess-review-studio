import type { CSSProperties } from 'react';
import type { Color, Square } from '@/chess/position';
import type { MoveClass } from '@/classification/classify';
import type { EffectLevel } from '@/state/settings';
import { cellOf } from '../board/geometry';
import { ClassBadge } from '../components/ClassBadge';
import { BOARD_CLASS_COLOR } from '../components/classes';
import './effects.css';

interface Props {
  kind: MoveClass;
  square: Square;
  orientation: Color;
  level: EffectLevel;
  /** Only the badge is shown when a move is revisited by stepping back. */
  animate: boolean;
}

/** Sparks for a brilliant move: fixed directions, so the picture is the same every time and nothing is random. */
const SPARKS = Array.from({ length: 18 }, (_, index) => {
  const angle = (index / 18) * 360 + (index % 3) * 7;
  return { angle, distance: 1.05 + ((index * 7) % 5) * 0.2, size: 10 + ((index * 5) % 4) * 3, delay: ((index * 11) % 6) * 28 };
});

/**
 * The badge on the destination square, and a short effect for the classes that deserve one. Everything is
 * over within a second and a half, nothing moves the board, and nothing blocks the pointer.
 */
export function MoveEffect({ kind, square, orientation, level, animate }: Props) {
  const { col, row } = cellOf(square, orientation);
  const color = BOARD_CLASS_COLOR[kind];
  const full = animate && level === 'full';
  const subtle = animate && level !== 'off';
  const place: CSSProperties = { left: `${col * 12.5}%`, top: `${row * 12.5}%` };
  const centre = { '--x': `${(col + 0.5) * 12.5}%`, '--y': `${(row + 0.5) * 12.5}%`, '--fx': color } as CSSProperties;
  // Badges at the top or right edge would stick out of the board.
  const corner: CSSProperties = { [col === 7 ? 'right' : 'left']: col === 7 ? '2%' : '66%', top: row === 0 ? '2%' : '-16%' };

  return (
    <div className="fx" style={centre} aria-hidden="true">
      {full && kind === 'brilliant' && (
        <>
          <div className="fx-frame is-brilliant" />
          <div className="fx-light" />
          <div className="fx-sweep" />
        </>
      )}
      {full && kind === 'great' && <div className="fx-frame is-great" />}
      {full && kind === 'blunder' && <div className="fx-frame is-blunder" />}

      <div className="fx-square" style={place}>
        {subtle && ['brilliant', 'great', 'tricky'].includes(kind) && <span className="fx-ring" />}
        {full && kind === 'brilliant' && (
          <>
            <span className="fx-ring is-late" />
            {SPARKS.map((spark) => (
              <i
                key={spark.angle}
                className="fx-spark"
                style={{ '--angle': `${spark.angle}deg`, '--distance': spark.distance, '--size': `${spark.size}%`, animationDelay: `${120 + spark.delay}ms` } as CSSProperties}
              />
            ))}
          </>
        )}
        {subtle && ['blunder', 'mistake', 'miss'].includes(kind) && <span className="fx-pulse" />}
        <span className={`fx-badge ${subtle ? `is-${kind}` : 'is-still'}`} style={corner}>
          <ClassBadge kind={kind} color={color} size={48} decorative />
        </span>
      </div>
    </div>
  );
}
