import { Cpu, Minus, Plus } from 'lucide-react';
import { useEffect, useMemo } from 'react';
import { applyLine, positionStatus } from '@/chess/position';
import { pathTo } from '@/chess/tree';
import type { EvidenceLine } from '@/classification/evidence';
import { expectedPoints, formatScore } from '@/classification/expectedPoints';
import { usePositionView } from '@/state/analysis';
import { useGame } from '@/state/game';
import { analyseLive, stopLive, useDownload, useLive } from '@/state/live';
import { useReviews } from '@/state/reviews';
import { useSettings } from '@/state/settings';
import { compactNumber, downloadText } from '../components/format';
import { IconButton, Toggle } from '../components/controls';
import { useShortcuts } from '../useShortcuts';
import { LineText } from './LineText';

const END_TEXT = { checkmate: 'Checkmate', stalemate: 'Stalemate', 'insufficient-material': 'Draw: not enough material to mate', 'fifty-moves': 'Draw by the fifty-move rule', 'threefold-repetition': 'Draw by repetition' };

/** What the engine thinks about the position on the board: from the review at once, and live when it is on. */
export function EngineLines() {
  const { engine, live: preferences, updateGroup } = useSettings();
  const view = usePositionView();
  const { node } = view;
  const tree = useGame((state) => state.tree);
  const live = useLive();
  const arrived = useDownload(({ download }) => download && downloadText(download));
  const reviewing = useReviews((state) => state.job !== null);
  const { end } = positionStatus(node.fen);

  // A running review gets the whole processor. The live engine comes back when it is done.
  const active = preferences.enabled && !reviewing;
  const path = useMemo(() => pathTo(tree, node.id), [tree, node.id]);
  const moves = path.slice(1).map((entry) => entry.move!.uci).join(' ');
  const startFen = path[0]!.fen;
  // The engine works for this panel only. Without this it would go on unseen after leaving the page.
  useEffect(() => stopLive, []);

  useEffect(() => {
    if (!active) {
      stopLive();
      return;
    }
    // Stepping quickly through a game should not start a search for every position on the way.
    const timer = setTimeout(() => analyseLive(engine, preferences, { fen: node.fen, history: { fen: startFen, moves: moves ? moves.split(' ') : [] } }), 120);
    return () => clearTimeout(timer);
  }, [active, engine, preferences, node.fen, startFen, moves]);

  useShortcuts({ e: () => updateGroup('live', { enabled: !preferences.enabled }) });

  const thinking = live.fen === node.fen && (live.status === 'thinking' || live.status === 'starting');
  const speed = thinking && live.progress ? `${compactNumber(live.progress.nps)} nodes/s` : null;
  const outOfTime = live.fen === node.fen && live.cutShort;
  const status = reviewing && preferences.enabled ? 'paused during the review'
    : live.status === 'failed' ? 'stopped'
    : live.status === 'starting' ? `loading the engine${arrived ? `, ${arrived}` : ''}`
    : view.source === null ? (active ? 'thinking' : 'off')
    : view.source === 'review' ? `from the review, depth ${view.depth}`
    : view.source === 'live' ? `depth ${view.depth}${preferences.depth > 0 ? ` of ${preferences.depth}` : ''}`
    : '';

  return (
    <section aria-label="Engine" className="border-y border-line">
      <header className="flex h-10 items-center gap-2 pr-3 pl-4">
        <Cpu size={15} className={`shrink-0 text-ink-3 ${thinking ? 'animate-pulse' : ''}`} />
        <h3 className="truncate text-[13px] text-ink-2" title={live.engineName ? `${live.engineName}, ${live.threads} thread${live.threads > 1 ? 's' : ''}` : undefined}>
          <span className="font-semibold text-ink">Stockfish 18{engine.net === 'lite' ? ' lite' : ''}</span>
          <span className="tnum"> {status}{speed && <span className="text-ink-3"> · {speed}</span>}</span>
          {outOfTime && <span className="text-ink-3" title="The time limit is in the settings. Turn the engine off and on to search on."> · stopped after {preferences.seconds} s</span>}
        </h3>
        <span className="flex-1" />
        <IconButton label="Fewer lines" className="!size-7" disabled={preferences.lines <= 1} onClick={() => updateGroup('live', { lines: preferences.lines - 1 })}><Minus size={14} /></IconButton>
        <span className="w-3 text-center text-[13px] tnum" title="Number of lines">{preferences.lines}</span>
        <IconButton label="More lines" className="!size-7" disabled={preferences.lines >= 5} onClick={() => updateGroup('live', { lines: preferences.lines + 1 })}><Plus size={14} /></IconButton>
        <Toggle label="Live engine" checked={preferences.enabled} onChange={(enabled) => updateGroup('live', { enabled })} />
      </header>

      <div className="px-2 pb-2" style={{ minHeight: end ? 0 : preferences.lines * 28 }}>
        {end ? (
          <p className="px-2 py-1 text-ink-2">{END_TEXT[end.kind]}</p>
        ) : (
          view.lines.slice(0, preferences.lines).map((line, index) => <EngineLine key={index} line={line} fen={node.fen} from={node.id} />)
        )}
        {!end && view.lines.length === 0 && live.status !== 'failed' && (
          <p className="px-2 py-1 text-ink-3">{active ? 'Looking at the position' : 'Turn on the engine to see its lines.'}</p>
        )}
        {live.status === 'failed' && live.error && <p role="alert" className="px-2 py-1 text-danger">The engine stopped: {live.error}. Turn it off and on again to restart it.</p>}
        {live.notice && <p className="px-2 pt-1 text-xs text-ink-3">{live.notice}</p>}
      </div>
    </section>
  );
}

function EngineLine({ line, fen, from }: { line: EvidenceLine; fen: string; from: string }) {
  const key = line.pv.slice(0, 12).join(' ');
  const moves = useMemo(() => applyLine(fen, key ? key.split(' ') : []), [fen, key]);
  const whiteLeads = expectedPoints(line.score, 'w') >= 0.5;
  return (
    <div className="flex h-7 items-center gap-2 overflow-hidden px-1">
      <span className={`w-14 shrink-0 rounded-[4px] py-0.5 text-center text-[13px] font-semibold tnum ${whiteLeads ? 'bg-[#f2ebdd] text-[#2d2824]' : 'bg-[#3a342f] text-[#f2ebdd] ring-1 ring-line-strong'}`}>
        {formatScore(line.score)}
      </span>
      <LineText from={from} moves={moves} className="min-w-0 flex-1 truncate text-[13.5px] text-ink-2 first-of-type:text-ink" />
    </div>
  );
}
