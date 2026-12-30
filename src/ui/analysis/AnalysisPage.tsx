import { lazy, Suspense, type CSSProperties } from 'react';
import { useAnalysis } from '@/state/analysis';
import { useSettings } from '@/state/settings';
import './analysis.css';
import { BoardPane } from './BoardPane';
import { EngineLines } from './EngineLines';
import { GameHeader } from './GameHeader';
import { InsightCard } from './InsightCard';
import { KeyMoments, Opportunities } from './Moments';
import { MoveList } from './MoveList';
import { ReviewHeader } from './ReviewHeader';
import { PhaseBreakdown, StatisticsTable } from './Statistics';

// The chart library is large, and the graph is only there after a review.
const EvalGraph = lazy(() => import('./EvalGraph').then((module) => ({ default: module.EvalGraph })));

/** Board on the left, explanation, engine and moves on the right, the whole game below. */
export function AnalysisPage() {
  const boardSize = useSettings((state) => state.boardSize);
  const { stats, state, line } = useAnalysis();
  const hasGame = line.moves.length > 0;

  return (
    <div className="analysis" style={boardSize ? ({ '--wanted-size': `${boardSize}px` } as CSSProperties) : undefined}>
      <BoardPane />

      <section aria-label="Analysis" className="analysis-panel">
        <div className="analysis-panel-inner">
          <GameHeader />
          {(state !== 'done' || !hasGame) && <ReviewHeader />}
          <div className="analysis-insight"><InsightCard /></div>
          <EngineLines />
          <MoveList />
        </div>
      </section>

      <section aria-label="The whole game" className="analysis-dock">
        <div className="dock-card dock-graph">
          <h3 className="dock-title">Winning chances</h3>
          <div className="min-h-0 flex-1">{hasGame && stats ? <Suspense fallback={null}><EvalGraph /></Suspense> : <p className="dock-empty">The graph appears during the review.</p>}</div>
        </div>
        {hasGame && stats && (
          <>
            <div className="dock-card dock-stats">
              <h3 className="dock-title">Game statistics{!stats.complete && <span className="ml-2 font-normal text-ink-3">so far</span>}</h3>
              <StatisticsTable stats={stats} />
            </div>
            <div className="dock-card dock-phases">
              <h3 className="dock-title">Opening, middlegame, endgame</h3>
              <PhaseBreakdown stats={stats} />
            </div>
            <div className="dock-card dock-moments">
              <h3 className="dock-title">Key moments</h3>
              <KeyMoments />
            </div>
            <div className="dock-card dock-tactics">
              <h3 className="dock-title">Tactical chances</h3>
              <Opportunities />
            </div>
          </>
        )}
      </section>
    </div>
  );
}
