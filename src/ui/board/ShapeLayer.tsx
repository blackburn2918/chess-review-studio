import type { Color } from '@/chess/position';
import { arrowPath, cellOf } from './geometry';
import type { Shape } from './shapes';

interface Props {
  shapes: readonly Shape[];
  orientation: Color;
  /** Extra class for the whole layer, for example to draw engine hints more quietly. */
  className?: string;
}

export function ShapeLayer({ shapes, orientation, className = '' }: Props) {
  if (shapes.length === 0) return null;
  return (
    <svg viewBox="0 0 800 800" className={`board-shapes ${className}`} aria-hidden="true">
      {shapes.map((shape) => {
        const key = `${shape.from}${shape.to}${shape.color}`;
        if (shape.from === shape.to) {
          const { col, row } = cellOf(shape.from, orientation);
          return <circle key={key} cx={col * 100 + 50} cy={row * 100 + 50} r="43.5" className={`shape-circle shape-${shape.color}`} />;
        }
        return <path key={key} d={arrowPath(shape.from, shape.to, orientation)} className={`shape-arrow shape-${shape.color}`} />;
      })}
    </svg>
  );
}
