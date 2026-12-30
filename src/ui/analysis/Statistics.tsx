import { MOVE_CLASSES } from '@/classification/classify';
import { CLASS_NAME } from '@/classification/explain';
import { PHASES, type Phase } from '@/chess/phases';
import type { Color } from '@/chess/position';
import type { GameStats } from '@/review/statistics';
import { useAnalysis } from '@/state/analysis';
import { useGame } from '@/state/game';
import { ClassBadge } from '../components/ClassBadge';
import { percent } from '../components/format';
import { PerformanceCell } from './PerformanceCell';

const SIDES: readonly Color[] = ['w', 'b'];
const nameOf = (headers: Record<string, string>, color: Color) => {
  const name = color === 'w' ? headers.White : headers.Black;
  return name && !/^\?*$/.test(name) ? name : color === 'w' ? 'White' : 'Black';
};

function SideHeading({ color, name }: { color: Color; name: string }) {
  return (
    <span className="flex min-w-0 items-center justify-end gap-1.5" title={name}>
      <span className={`size-2.5 shrink-0 rounded-[2px] border ${color === 'w' ? 'border-[#cfc4ae] bg-[#f2ebdd]' : 'border-[#6b6056] bg-[#2d2824]'}`} />
      <span className="truncate">{name}</span>
    </span>
  );
}

/** Accuracy, performance, centipawn loss and the number of moves in every class, for both players. */
export function StatisticsTable({ stats }: { stats: GameStats }) {
  const headers = useGame((state) => state.info.headers);
  return (
    <table className="w-full table-fixed text-[13.5px]">
      <colgroup><col className="w-[44%]" /><col /><col /></colgroup>
      <thead>
        <tr className="text-ink-2">
          <th scope="col" className="sr-only">Figure</th>
          {SIDES.map((color) => <th key={color} scope="col" className="pb-2 pl-2 font-medium"><SideHeading color={color} name={nameOf(headers, color)} /></th>)}
        </tr>
      </thead>
      <tbody>
        <tr>
          <th scope="row" className="py-1.5 text-left font-normal text-ink-2">Accuracy</th>
          {SIDES.map((color) => <td key={color} className="text-right text-xl font-semibold">{percent(stats[color].accuracy)}</td>)}
        </tr>
        <tr>
          <th scope="row" className="py-1.5 text-left align-top font-normal text-ink-2">
            Performance estimate
            <span className="block text-xs text-ink-3">not a rating</span>
          </th>
          {SIDES.map((color) => <td key={color} className="py-1.5 text-right align-top"><PerformanceCell side={stats[color]} color={color} /></td>)}
        </tr>
        <tr>
          <th scope="row" className="py-1.5 text-left font-normal text-ink-2">Average centipawn loss</th>
          {SIDES.map((color) => <td key={color} className="text-right font-semibold tnum">{percent(stats[color].averageLoss, 0)}</td>)}
        </tr>
      </tbody>
      <tbody className="border-t border-line">
        <tr aria-hidden="true"><td className="h-2" /></tr>
        {MOVE_CLASSES.map((kind) => (
          <tr key={kind}>
            <th scope="row" className="py-[3px] text-left font-normal text-ink-2">
              <span className="flex items-center gap-2"><ClassBadge kind={kind} size={17} decorative />{CLASS_NAME[kind]}</span>
            </th>
            {SIDES.map((color) => {
              const count = stats[color].counts[kind];
              return <td key={color} className={`text-right tnum ${count === 0 ? 'text-ink-3' : 'font-semibold'}`}>{count}</td>;
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const PHASE_NAME: Record<Phase, string> = { opening: 'Opening', middlegame: 'Middlegame', endgame: 'Endgame' };

/** Accuracy by phase as aligned bars, with the figures next to them. */
export function PhaseBreakdown({ stats }: { stats: GameStats }) {
  const headers = useGame((state) => state.info.headers);
  const { bounds } = stats;
  const { line } = useAnalysis();
  const moveAt = (ply: number | null) => (ply === null ? null : Math.floor(ply / 2) + 1);
  const range: Record<Phase, string> = {
    opening: bounds.middlegame === 0 || bounds.endgame === 0 ? '' : `moves 1–${Math.ceil((bounds.middlegame ?? bounds.endgame ?? line.moves.length) / 2)}`,
    middlegame: bounds.middlegame === null ? '' : `from move ${moveAt(bounds.middlegame)}`,
    endgame: bounds.endgame === null ? '' : `from move ${moveAt(bounds.endgame)}`,
  };
  return (
    <div className="grid gap-x-8 gap-y-5 sm:grid-cols-3">
      {PHASES.map((phase) => {
        const reached = stats.w.phases[phase].moves + stats.b.phases[phase].moves > 0;
        return (
          <section key={phase} aria-label={PHASE_NAME[phase]}>
            <h4 className="flex items-baseline justify-between font-semibold">
              {PHASE_NAME[phase]}
              <span className="text-xs font-normal text-ink-3">{reached ? range[phase] : 'not reached'}</span>
            </h4>
            <dl className="mt-2 space-y-2">
              {SIDES.map((color) => {
                const side = stats[color].phases[phase];
                const share = side.accuracy ?? 0;
                return (
                  <div key={color}>
                    <dt className="flex justify-between gap-2 text-[13px] text-ink-2">
                      <span className="truncate">{nameOf(headers, color)}</span>
                      <span className="shrink-0 text-ink-3">{side.moves > 0 ? `${side.errors} ${side.errors === 1 ? 'error' : 'errors'}, loss ${percent(side.averageLoss, 0)}` : ''}</span>
                    </dt>
                    <dd className="mt-1 flex items-center gap-2.5">
                      <span className="h-2 flex-1 overflow-hidden rounded-full bg-raised"><span className="block h-full rounded-full bg-ink-2" style={{ width: `${share}%` }} /></span>
                      <span className="w-10 text-right font-semibold tnum">{percent(side.accuracy)}</span>
                    </dd>
                  </div>
                );
              })}
            </dl>
          </section>
        );
      })}
    </div>
  );
}
