import { ChevronDown, CornerUpLeft, Play, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { applyMove, moveNumber } from '@/chess/position';
import { branchPoint, moveLabel, nodeOf } from '@/chess/tree';
import { formatScore } from '@/classification/expectedPoints';
import { CLASS_NAME, ERROR_CLASSES, moveText } from '@/classification/explain';
import { useAnalysis, useCurrentVerdict, usePositionView } from '@/state/analysis';
import { useGame } from '@/state/game';
import { ClassBadge } from '../components/ClassBadge';
import { Button, IconButton } from '../components/controls';
import { useShortcuts } from '../useShortcuts';
import { GameOverview } from './GameOverview';
import { LineText } from './LineText';

/** Says what the move on the board did, why it got its class, and what would have been better. */
export function InsightCard() {
  const { node, inGame } = usePositionView();
  const current = useCurrentVerdict();
  const { state, opening } = useAnalysis();
  const { tree, playLine, backToGame, deleteLine } = useGame();
  const [showRule, setShowRule] = useState(false);

  const verdict = current?.verdict;
  const explanation = current?.explanation;
  const best = verdict && !verdict.isFirstChoice ? applyMove(verdict.move.before, verdict.bestMove) : null;
  const showBest = best && node.parent !== null ? () => playLine(node.parent!, [best.uci]) : undefined;
  useShortcuts({ b: showBest, Escape: inGame ? undefined : backToGame });

  if (!node.move) return <GameOverview />;
  const branch = branchPoint(tree, node.id);
  const branchStart = !inGame ? branch.children.find((id) => id === node.id || isBelow(tree, id, node.id)) : undefined;

  return (
    <article className="flex h-full flex-col" aria-live="polite">
      {!inGame && (
        <div className="mb-2 flex items-center gap-1 text-[13px] text-ink-3">
          <span className="flex-1 truncate">Side line after {branch.move ? `${moveLabel(branch)}${branch.move.san}` : 'the starting position'}</span>
          {branchStart && <IconButton label="Delete this side line" className="!size-7" onClick={() => deleteLine(branchStart)}><Trash2 size={14} /></IconButton>}
          <Button look="ghost" className="!h-7 !px-2" icon={<CornerUpLeft size={14} />} onClick={backToGame}>Back to the game</Button>
        </div>
      )}

      <header className="flex items-center gap-2.5">
        {verdict ? <ClassBadge kind={verdict.kind} size={30} decorative /> : <span className="size-[30px] rounded-full border border-dashed border-line-strong" />}
        <h2 className="min-w-0 flex-1 truncate text-lg leading-tight font-semibold max-sm:whitespace-normal">
          {moveText(node.move)}
          {verdict && <span className="ml-2 font-normal text-ink-2">{CLASS_NAME[verdict.kind]}</span>}
        </h2>
        {showBest && verdict && ERROR_CLASSES.has(verdict.kind) && (
          <Button className="!h-8 !px-2.5 text-[13px]" icon={<Play size={13} />} onClick={showBest} title={`Play ${moveText(best!)} on the board instead (B)`}><span className="max-sm:sr-only">Show best</span></Button>
        )}
        {verdict && <span className="rounded-md bg-raised px-2 py-1 font-semibold tnum">{formatScore(verdict.scoreAfter)}</span>}
      </header>

      {verdict && explanation ? (
        <>
          <div className={`mt-2.5 font-serif text-[15.5px] leading-[1.5] ${verdict.kind === 'brilliant' ? 'insight-brilliant' : ''}`}>
            <p>{explanation.headline}</p>
            {explanation.details.map((detail) => <p key={detail} className="mt-1 text-ink-2">{detail}</p>)}
          </div>

          {explanation.lines.map((line) => {
            // Lines about the best move start one move earlier than the position on the board.
            const startsBefore = line.moves[0] !== undefined && moveNumber(line.moves[0].before) === moveNumber(verdict.move.before) && line.moves[0].color === verdict.move.color;
            const from = startsBefore && node.parent !== null ? node.parent : node.id;
            return (
              <p key={line.label} className="mt-1.5 flex gap-2 text-[13px] leading-6 first-of-type:mt-2.5">
                <span className="w-[5.6rem] shrink-0 text-ink-3">{line.label}</span>
                <LineText from={from} moves={line.moves} limit={9} className="text-ink-2" />
              </p>
            );
          })}

          <div className="mt-2 flex flex-wrap items-center gap-3">
            <button type="button" aria-expanded={showRule} onClick={() => setShowRule(!showRule)} className="inline-flex h-7 items-center gap-1 rounded-md text-[13px] text-ink-3 hover:text-ink">
              Why this class?
              <ChevronDown size={14} className={`transition-transform ${showRule ? 'rotate-180' : ''}`} />
            </button>
            {current.source === 'live' && <span className="text-xs text-ink-3">Judged by the live engine</span>}
          </div>
          {showRule && <p className="mt-1 rounded-md bg-sunken px-3 py-2 text-[13px] leading-relaxed text-ink-2">{explanation.rule}</p>}
        </>
      ) : (
        <p className="mt-2.5 font-serif text-[15.5px] text-ink-2">
          {state === 'running' || state === 'waiting'
            ? 'This move has not been analysed yet.'
            : inGame
              ? `Start a review to see how good this move was.${opening ? ` Opening: ${opening.name}.` : ''}`
              : 'The live engine has not looked at this move long enough to judge it.'}
        </p>
      )}
      {node.comment && <p className="mt-2 border-l-2 border-line-strong pl-3 font-serif text-[15px] text-ink-2 italic">{node.comment}</p>}
    </article>
  );
}

function isBelow(tree: Parameters<typeof nodeOf>[0], ancestor: string, id: string): boolean {
  for (let current: string | null = id; current !== null; current = nodeOf(tree, current).parent) if (current === ancestor) return true;
  return false;
}
