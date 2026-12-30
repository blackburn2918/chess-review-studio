import type { Color } from '@/chess/position';
import { expectedPoints, formatScore } from '@/classification/expectedPoints';
import type { Score } from '@/engine/types';

interface Props {
  score: Score | null;
  orientation: Color;
  curve: number;
}

/** The share of the bar that is light is White's expected points, on the same curve as the classification. */
export function EvalBar({ score, orientation, curve }: Props) {
  const white = score ? 100 * expectedPoints(score, 'w', curve) : 50;
  // A sliver stays visible until the game is really decided.
  const shown = score?.kind === 'over' || score?.kind === 'mate' ? white : Math.min(97, Math.max(3, white));
  const leader: Color = white >= 50 ? 'w' : 'b';
  const labelAtBottom = leader === orientation;
  const text = score ? formatScore(score).replace(/^[+-]/, '') : '';
  return (
    <div
      role="meter"
      aria-label="Evaluation"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(white)}
      aria-valuetext={score ? `${formatScore(score)}, White has ${Math.round(white)} percent of the expected points` : 'not evaluated yet'}
      title={score ? `${formatScore(score)} · White ${Math.round(white)}%` : undefined}
      className={`eval-bar ${score ? '' : 'is-empty'}`}
    >
      <div className="eval-bar-white" style={{ height: `${shown}%`, [orientation === 'w' ? 'bottom' : 'top']: 0 }} />
      <span className="eval-bar-middle" />
      <span className={`eval-bar-label tnum ${leader === 'w' ? 'on-white' : 'on-black'}`} style={labelAtBottom ? { bottom: 4 } : { top: 4 }}>
        {text}
      </span>
    </div>
  );
}
