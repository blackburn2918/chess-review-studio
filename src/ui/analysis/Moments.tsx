import { Check, X } from 'lucide-react';
import { useDeferredValue, useMemo } from 'react';
import { CLASS_NAME, moveText, sideName } from '@/classification/explain';
import { keyMoments } from '@/review/statistics';
import { findOpportunities } from '@/review/opportunities';
import { useAnalysis, type GameAnalysis } from '@/state/analysis';
import { useGame } from '@/state/game';
import { ClassBadge } from '../components/ClassBadge';

/**
 * The analysis for the lists below the board. Working through the lines takes a moment, so the lists wait
 * for the end of a running review and leave the board and the move list their turn first.
 */
function useSettledAnalysis(): GameAnalysis | null {
  const analysis = useDeferredValue(useAnalysis());
  return analysis.state === 'running' ? null : analysis;
}

const Waiting = () => <p className="text-ink-3">Follows when the review is finished.</p>;

/** The moves that decided the game, each one click away. */
export function KeyMoments() {
  const analysis = useSettledAnalysis();
  return analysis ? <KeyMomentList analysis={analysis} /> : <Waiting />;
}

function KeyMomentList({ analysis: { verdicts, explainMove } }: { analysis: GameAnalysis }) {
  const goToPly = useGame((state) => state.goToPly);
  const moments = useMemo(() => keyMoments(verdicts).map((verdict) => ({ verdict, headline: explainMove(verdict).headline })), [verdicts, explainMove]);
  if (moments.length === 0) return <p className="text-ink-3">No single move decided this game.</p>;
  return (
    <ol className="space-y-0.5">
      {moments.map(({ verdict, headline }) => (
        <li key={verdict.ply}>
          <button type="button" onClick={() => goToPly(verdict.ply)} className="flex w-full items-start gap-2.5 rounded-md px-2 py-1.5 text-left hover:bg-raised">
            <ClassBadge kind={verdict.kind} size={20} className="mt-px" decorative />
            <span className="w-20 shrink-0 font-semibold">{moveText(verdict.move)}</span>
            <span className="text-ink-2"><span className="sr-only">{CLASS_NAME[verdict.kind]}: </span>{headline}</span>
          </button>
        </li>
      ))}
    </ol>
  );
}

/** Chances to win material or to mate, found or missed. */
export function Opportunities() {
  const analysis = useSettledAnalysis();
  return analysis ? <OpportunityList analysis={analysis} /> : <Waiting />;
}

function OpportunityList({ analysis: { line, evidence, verdicts } }: { analysis: GameAnalysis }) {
  const goToPly = useGame((state) => state.goToPly);
  const chances = useMemo(() => (evidence ? findOpportunities(line, evidence, verdicts) : []), [line, evidence, verdicts]);
  if (chances.length === 0) return <p className="text-ink-3">There was no clear tactical chance for either side.</p>;
  return (
    <ol className="space-y-0.5">
      {chances.map((chance) => (
        <li key={chance.ply}>
          {/* The position before the move, so that the reader can look for the tactic first. */}
          <button type="button" onClick={() => goToPly(chance.ply - 1)} className="flex w-full items-start gap-2.5 rounded-md px-2 py-1.5 text-left hover:bg-raised">
            <span className={`mt-px grid size-5 shrink-0 place-items-center rounded-full border ${chance.found ? 'border-line-strong text-ink' : 'border-line-strong text-danger'}`} title={chance.found ? 'Found' : 'Missed'}>
              {chance.found ? <Check size={13} /> : <X size={13} />}
            </span>
            <span className="w-20 shrink-0 font-semibold">{moveText(chance.move)}</span>
            <span className="text-ink-2">{chance.text}<span className="text-ink-3"> · {chance.found ? `found by ${sideName(chance.color)}` : `missed by ${sideName(chance.color)}`}</span></span>
          </button>
        </li>
      ))}
    </ol>
  );
}
