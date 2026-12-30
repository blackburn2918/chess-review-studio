import type { Marker as Shape, MarkerColor as ShapeColor } from '@/chess/tree';

export type { Shape, ShapeColor };

/** Drawing the same shape again removes it; drawing it in another colour recolours it. */
export function toggleShape(shapes: readonly Shape[], shape: Shape): Shape[] {
  const others = shapes.filter((existing) => existing.from !== shape.from || existing.to !== shape.to);
  const existing = shapes.find((entry) => entry.from === shape.from && entry.to === shape.to);
  return existing?.color === shape.color ? others : [...others, shape];
}

export function colorFromModifiers(event: { shiftKey: boolean; altKey: boolean; ctrlKey: boolean; metaKey: boolean }): ShapeColor {
  if (event.shiftKey) return 'red';
  if (event.altKey) return 'blue';
  if (event.ctrlKey || event.metaKey) return 'yellow';
  return 'green';
}
