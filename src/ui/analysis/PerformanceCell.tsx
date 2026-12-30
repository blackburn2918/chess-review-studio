import type { Color } from '@/chess/position';
import { estimatePerformance } from '@/review/performance';
import type { SideStats } from '@/review/statistics';
import { useGame } from '@/state/game';

/** The estimate with its error range, and the player's real rating next to it when the PGN has one. */
export function PerformanceCell({ side, color }: { side: SideStats; color: Color }) {
  const headers = useGame((state) => state.info.headers);
  const estimate = estimatePerformance(side);
  const rating = Number(color === 'w' ? headers.WhiteElo : headers.BlackElo);
  return (
    <>
      <span className="font-semibold">{estimate ? `about ${estimate.rating}` : '–'}</span>
      <span className="block text-xs text-ink-3 tnum">{estimate ? `${estimate.low}–${estimate.high}` : 'too few moves'}</span>
      {rating > 0 && <span className="block text-xs text-ink-3 tnum">rated {rating}</span>}
    </>
  );
}
