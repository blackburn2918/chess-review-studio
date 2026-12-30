import { ArrowRight } from 'lucide-react';
import { useMemo } from 'react';
import type { Color } from '@/chess/position';
import { CLASS_NAME, moveText } from '@/classification/explain';
import { titleOf } from '@/library/record';
import { keyMoments } from '@/review/statistics';
import { useAnalysis } from '@/state/analysis';
import { useGame } from '@/state/game';
import { ClassBadge } from '../components/ClassBadge';
import { Button } from '../components/controls';
import { percent } from '../components/format';
import { useDialogs } from '../dialogStore';

const SHOWN = ['brilliant', 'great', 'miss', 'mistake', 'blunder'] as const;

/** Stands in for the move card at the starting position: the game at a glance, or how to begin. */
export function GameOverview() {
  const { stats, state, line, verdicts } = useAnalysis();
  const { info, tree, forward, goToPly } = useGame();
  const open = useDialogs((store) => store.open);
  const moments = useMemo(() => keyMoments(verdicts, 3), [verdicts]);
  const comment = tree.nodes[tree.rootId]?.comment;

  if (line.moves.length === 0) {
    return (
      <div className="font-serif text-[15.5px] leading-relaxed text-ink-2">
        <p>Play the moves of a game on the board, for both sides, and review it when you are done.</p>
        <p className="mt-2">Or bring in games you already have: a PGN file, a pasted PGN, or a link from Lichess or Chess.com.</p>
        <div className="mt-4 flex flex-wrap gap-2 font-sans text-sm">
          <Button look="primary" onClick={() => open('import')}>Import games</Button>
          <Button onClick={() => open('new-game')}>Start from a position</Button>
        </div>
      </div>
    );
  }
  if (!stats || state === 'none') {
    return (
      <div className="flex h-full flex-col">
        <p className="font-serif text-[15.5px] leading-relaxed text-ink-2">
          {titleOf({ headers: info.headers })}, {Math.ceil(line.moves.length / 2)} moves{info.result !== '*' && `, ${info.result}`}. A review looks at every move with Stockfish 18 on this computer and explains what it finds.
        </p>
        {comment && <p className="mt-2 border-l-2 border-line-strong pl-3 font-serif text-ink-2 italic">{comment}</p>}
        <div className="mt-auto pt-3"><Button icon={<ArrowRight size={15} />} onClick={forward}>Go through the moves</Button></div>
      </div>
    );
  }
  return (
    <div className="flex h-full flex-col">
      <div className="grid grid-cols-2 gap-4">
        {(['w', 'b'] as const satisfies readonly Color[]).map((color) => (
          <div key={color}>
            <p className="truncate text-[13px] text-ink-2">{(color === 'w' ? info.headers.White : info.headers.Black) || (color === 'w' ? 'White' : 'Black')}</p>
            <p className="mt-0.5 text-3xl leading-none font-semibold">{percent(stats[color].accuracy)}<span className="ml-1.5 text-[13px] font-normal text-ink-3">accuracy{state === 'done' ? '' : ' so far'}</span></p>
            <p className="mt-2.5 flex flex-wrap gap-x-3 gap-y-1.5">
              {SHOWN.filter((kind) => stats[color].counts[kind] > 0).map((kind) => (
                <span key={kind} className="inline-flex items-center gap-1" title={CLASS_NAME[kind]}>
                  <ClassBadge kind={kind} size={17} />
                  <span className="font-semibold">{stats[color].counts[kind]}</span>
                </span>
              ))}
            </p>
          </div>
        ))}
      </div>
      {moments.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-1.5 text-[13px]">
          <span className="mr-1 text-ink-3">Turning points</span>
          {moments.map((verdict) => (
            <button key={verdict.ply} type="button" onClick={() => goToPly(verdict.ply)} className="inline-flex items-center gap-1.5 rounded-md border border-line px-2 py-1 font-medium hover:border-line-strong">
              <ClassBadge kind={verdict.kind} size={15} decorative />{moveText(verdict.move)}
            </button>
          ))}
        </div>
      )}
      <div className="mt-auto pt-3"><Button look="primary" icon={<ArrowRight size={15} />} onClick={forward}>Go through the review</Button></div>
    </div>
  );
}
