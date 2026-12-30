import { memo, useMemo } from 'react';
import { Area, AreaChart, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { expectedPoints, formatScore } from '@/classification/expectedPoints';
import type { MoveClass, MoveVerdict } from '@/classification/classify';
import { CLASS_NAME, moveText } from '@/classification/explain';
import type { Score } from '@/engine/types';
import { useAnalysis } from '@/state/analysis';
import { useGame } from '@/state/game';
import { branchPoint } from '@/chess/tree';
import { useSettings } from '@/state/settings';
import { ClassBadge, ClassSymbol } from '../components/ClassBadge';
import { classColor } from '../components/classes';

/** Only these get a marker. Marking every move would hide the ones that decided the game. */
const MARKED: ReadonlySet<MoveClass> = new Set(['brilliant', 'great', 'tricky', 'mistake', 'miss', 'blunder']);

interface Point {
  ply: number;
  /** Expected points for White in percent, or null while the position has not been analysed. */
  white: number | null;
  score: Score | null;
  label: string;
  verdict: MoveVerdict | null;
}

interface MarkerProps {
  cx?: number;
  cy?: number;
  kind: MoveClass;
}

function Marker({ cx = 0, cy = 0, kind }: MarkerProps) {
  const size = 17;
  return (
    <g style={{ pointerEvents: 'none' }}>
      <circle cx={cx} cy={cy} r={size / 2 + 1.5} fill="var(--surface)" />
      <circle cx={cx} cy={cy} r={size / 2} fill={classColor(kind)} />
      <svg x={cx - size / 2} y={cy - size / 2} width={size} height={size} viewBox="0 0 24 24"><ClassSymbol kind={kind} ink="var(--badge-ink)" /></svg>
    </g>
  );
}

/** Space around the plot. The cursor is drawn outside the chart and has to line up with it. */
const PLOT = { left: 46, right: 12, top: 10, axis: 22 };

/** White's winning chances over the game. The light area is White's share, the dark one Black's. */
export function EvalGraph() {
  const { line, evidence, verdicts, stats } = useAnalysis();
  const curve = useSettings((state) => state.classification.curve);
  const currentPly = useGame((state) => branchPoint(state.tree, state.currentId).ply);

  const points = useMemo(
    (): Point[] =>
      Array.from({ length: line.moves.length + 1 }, (_, ply) => {
        const score = evidence?.positions[ply]?.lines[0]?.score ?? null;
        return {
          ply,
          score,
          white: score ? 100 * expectedPoints(score, 'w', curve) : null,
          label: ply === 0 ? 'Starting position' : moveText(line.moves[ply - 1]!),
          verdict: verdicts[ply - 1] ?? null,
        };
      }),
    [line, evidence, verdicts, curve],
  );
  const share = currentPly / Math.max(1, line.moves.length);

  return (
    <div className="relative h-full min-h-0 w-full" role="figure" aria-label="Winning chances for White during the game. The move list has the same evaluations as text.">
      <Chart points={points} middlegame={stats?.bounds.middlegame ?? null} endgame={stats?.bounds.endgame ?? null} />
      <span
        className="pointer-events-none absolute w-0.5 -translate-x-1/2 bg-[var(--focus)]"
        style={{ left: `calc(${PLOT.left}px + (100% - ${PLOT.left + PLOT.right}px) * ${share})`, top: PLOT.top, bottom: PLOT.axis }}
      />
    </div>
  );
}

interface ChartProps {
  points: Point[];
  middlegame: number | null;
  endgame: number | null;
}

/** The chart itself. Drawing it takes a while, so it is left alone while the reader steps through the game. */
const Chart = memo(function Chart({ points, middlegame, endgame }: ChartProps) {
  const goToPly = useGame((state) => state.goToPly);
  const total = points.length - 1;
  // Axis labels are move numbers. A step of ten moves keeps them apart at any width.
  const step = total > 160 ? 40 : total > 60 ? 20 : 10;
  const ticks = Array.from({ length: Math.floor(total / step) + 1 }, (_, index) => index * step);

  return (
    <ResponsiveContainer width="100%" height="100%">
      <AreaChart
        data={points}
        accessibilityLayer={false}
        margin={{ top: PLOT.top, right: PLOT.right, bottom: 0, left: 0 }}
        onClick={(state) => {
          const ply = Number(state.activeLabel);
          if (Number.isInteger(ply)) goToPly(ply);
        }}
        style={{ cursor: 'pointer' }}
      >
        <XAxis
          dataKey="ply"
          type="number"
          domain={[0, Math.max(1, total)]}
          ticks={ticks}
          tickFormatter={(ply: number) => String(ply / 2)}
          tick={{ fill: 'var(--ink-3)', fontSize: 11 }}
          tickLine={false}
          axisLine={{ stroke: 'var(--line)' }}
          height={PLOT.axis}
        />
        <YAxis
          domain={[0, 100]}
          ticks={[0, 50, 100]}
          tickFormatter={(value: number) => (value === 100 ? 'White' : value === 0 ? 'Black' : 'Even')}
          tick={{ fill: 'var(--ink-3)', fontSize: 11 }}
          tickLine={false}
          axisLine={false}
          width={PLOT.left}
        />
        <Tooltip content={<GraphTooltip />} cursor={{ stroke: 'var(--ink-3)', strokeWidth: 1 }} isAnimationActive={false} />
        <Area dataKey="white" type="monotone" stroke="var(--graph-line)" strokeWidth={2} fill="var(--graph-white)" fillOpacity={1} baseValue={0} isAnimationActive={false} connectNulls activeDot={{ r: 4, stroke: 'var(--surface)', strokeWidth: 2, fill: 'var(--graph-line)' }} />
        <ReferenceLine y={50} stroke="var(--graph-even)" strokeWidth={1.5} strokeDasharray="6 4" />
        {[
          { at: middlegame, name: 'Middlegame' },
          { at: endgame, name: 'Endgame' },
        ].map(({ at, name }) =>
          at ? (
            <ReferenceLine
              key={name}
              x={at}
              stroke="var(--graph-even)"
              strokeWidth={1}
              label={{ value: name, position: at > total * 0.88 ? 'insideTopRight' : 'insideTopLeft', fill: 'var(--graph-label)', fontSize: 11, offset: 5 }}
            />
          ) : null,
        )}
        {points.map(({ ply, white, verdict }) =>
          verdict && white !== null && MARKED.has(verdict.kind) ? <ReferenceDot key={ply} x={ply} y={white} shape={<Marker kind={verdict.kind} />} /> : null,
        )}
      </AreaChart>
    </ResponsiveContainer>
  );
});

function GraphTooltip({ active, payload }: { active?: boolean; payload?: readonly { payload?: Point }[] }) {
  const point = payload?.[0]?.payload;
  if (!active || !point?.score) return null;
  return (
    <div className="rounded-md border border-line-strong bg-raised px-3 py-2 text-[13px] shadow-pop">
      <p className="font-semibold">{formatScore(point.score)}<span className="ml-2 font-normal text-ink-3">White {Math.round(point.white ?? 50)}%</span></p>
      <p className="mt-0.5 flex items-center gap-1.5 text-ink-2">
        {point.verdict && <ClassBadge kind={point.verdict.kind} size={14} decorative />}
        {point.label}
        {point.verdict && <span className="text-ink-3">{CLASS_NAME[point.verdict.kind]}</span>}
      </p>
    </div>
  );
}
