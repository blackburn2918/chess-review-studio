import type { MoveClass } from '@/classification/classify';
import { CLASS_NAME } from '@/classification/explain';
import { CLASS_SYMBOL, classColor } from './classes';

interface Props {
  kind: MoveClass;
  size?: number;
  /** Fixed colours instead of the theme's, for badges on the board. */
  color?: string;
  /** Leave it out for screen readers when the name stands next to it. */
  decorative?: boolean;
  className?: string;
}

export function ClassBadge({ kind, size = 18, color, decorative = false, className }: Props) {
  const label = decorative ? { 'aria-hidden': true } : { role: 'img', 'aria-label': CLASS_NAME[kind] };
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} className={`shrink-0 ${className ?? ''}`} {...label}>
      <circle cx="12" cy="12" r="11.5" fill={color ?? classColor(kind)} />
      <ClassSymbol kind={kind} ink={color ? '#1a1512' : 'var(--badge-ink)'} />
    </svg>
  );
}

/** Only the symbol, for places that draw their own circle. Uses a 24 x 24 grid. */
export function ClassSymbol({ kind, ink }: { kind: MoveClass; ink: string }) {
  const symbol = CLASS_SYMBOL[kind];
  if ('text' in symbol) {
    return (
      <text x="12" y="12.4" textAnchor="middle" dominantBaseline="central" fontSize={symbol.text.length > 1 ? 13.5 : 15.5} fontWeight="850" letterSpacing={symbol.text.length > 1 ? '-0.6' : 0} fill={ink}>
        {symbol.text}
      </text>
    );
  }
  const filled = kind === 'best';
  return <path d={symbol.path} fill={filled ? ink : 'none'} stroke={ink} strokeWidth={filled ? 0.6 : 2.1} strokeLinecap="round" strokeLinejoin="round" />;
}
