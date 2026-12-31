import { AlertTriangle, Check, RotateCcw, Sparkles, Square } from 'lucide-react';
import { useState } from 'react';
import type { ReviewProgress } from '@/review/run';
import { STRENGTHS } from '@/review/settings';
import { useAnalysis } from '@/state/analysis';
import { describeError } from '@/state/errors';
import { saveToLibrary, useGame } from '@/state/game';
import { useDownload } from '@/state/live';
import { cancelReview, requestReview } from '@/state/reviews';
import { reviewSettings, useSettings } from '@/state/settings';
import { Button } from '../components/controls';
import { downloadText, duration } from '../components/format';
import { useShortcuts } from '../useShortcuts';

const STAGE_TEXT: Record<ReviewProgress['stage'], string> = {
  survey: 'Looking at every position',
  'second-look': 'Checking doubtful moves again, deeper',
  offers: 'Testing what happens when sacrifices are accepted',
};

/** Starts, stops and continues the review of the open game, and says what is going on. */
export function ReviewHeader() {
  const { state, progress, remaining, failure, line, source } = useAnalysis();
  const recordId = useGame((store) => store.info.recordId);
  const preferences = useSettings((store) => store.review);
  const arrived = useDownload(({ download }) => download && downloadText(download));
  const [error, setError] = useState<string | null>(null);

  const start = async () => {
    setError(null);
    try {
      requestReview([await saveToLibrary()]);
    } catch (reason) {
      setError(describeError(reason));
    }
  };
  const busy = state === 'running' || state === 'waiting';
  const wanted = reviewSettings(preferences);
  const canGoDeeper = state === 'done' && source !== null && source.depth < wanted.depth;
  const empty = line.moves.length === 0;
  useShortcuts({ r: busy || empty || (state === 'done' && !canGoDeeper) ? undefined : () => void start() });

  const share = progress && progress.total > 0 ? progress.done / progress.total : 0;
  const message = error ?? failure;
  return (
    <div className="border-b border-line px-4 py-3">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          {state === 'running' ? (
            <p className="truncate text-ink-2" aria-live="polite">
              {arrived ? `Loading the engine, ${arrived}` : progress ? STAGE_TEXT[progress.stage] : 'Starting the engines'}
              {progress && !arrived && <span className="tnum text-ink-3"> · {progress.done} of {progress.total}{remaining !== null && ` · about ${duration(remaining)} left`}</span>}
            </p>
          ) : state === 'waiting' ? (
            <p className="text-ink-2">Waiting for another review to finish</p>
          ) : state === 'done' ? (
            <p className="flex items-center gap-1.5 text-ink-2">
              <Check size={16} className="shrink-0" />
              <span className="truncate">Reviewed by {source?.engine} at depth {source?.depth}</span>
            </p>
          ) : (
            <p className="text-ink-2">
              {empty ? 'Play or import a game to review it' : state === 'partial' ? 'The review was interrupted and can go on where it stopped' : 'Not reviewed yet'}
            </p>
          )}
        </div>
        {busy ? (
          <Button icon={<Square size={14} />} onClick={() => recordId && cancelReview(recordId)}>Stop</Button>
        ) : state === 'done' && !canGoDeeper ? null : (
          <Button look="primary" icon={state === 'partial' ? <RotateCcw size={16} /> : <Sparkles size={16} />} disabled={empty} onClick={() => void start()} title="Shortcut: R">
            {state === 'partial' ? 'Continue review' : canGoDeeper ? `Review at depth ${wanted.depth}` : 'Review game'}
          </Button>
        )}
      </div>
      {state === 'running' && (
        <div className="mt-2.5 h-1 overflow-hidden rounded-full bg-raised" role="progressbar" aria-label="Review progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(share * 100)}>
          <div className="h-full rounded-full bg-primary transition-[width] duration-300" style={{ width: `${share * 100}%` }} />
        </div>
      )}
      {message && (
        <p role="alert" className="mt-2 flex items-start gap-2 text-danger">
          <AlertTriangle size={16} className="mt-0.5 shrink-0" />
          {message}
        </p>
      )}
      {state === 'none' && !empty && !message && (
        <p className="mt-1 text-xs text-ink-3">
          {preferences.strength === 'custom' ? 'Custom' : STRENGTHS[preferences.strength].label} strength: depth {wanted.depth}, {wanted.multiPv} lines. It can be changed in the settings.
        </p>
      )}
    </div>
  );
}
