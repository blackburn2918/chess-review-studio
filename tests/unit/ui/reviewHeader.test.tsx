// @vitest-environment happy-dom
import 'fake-indexeddb/auto';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { parsePgn } from '@/chess/pgn';
import { AnalysisProvider } from '@/state/analysis';
import { useGame } from '@/state/game';
import { useLibrary } from '@/state/library';
import { useDownload } from '@/state/live';
import { useReviews } from '@/state/reviews';
import { ReviewHeader } from '@/ui/analysis/ReviewHeader';
import { lineOf } from '../../support/evidence';

afterEach(cleanup);

describe('a running review', () => {
  it('says that it is waiting for the engine to arrive, also when it has counted its positions already', async () => {
    const [added] = await useLibrary.getState().add([{ game: parsePgn('1. e4 e5 *')[0]!, site: 'pgn' }]);
    useGame.getState().openRecord(added!.record);
    const line = lineOf('e4 e5');
    const job = { gameId: added!.record.id, line, evidence: { positions: [null, null, null], accepted: {} }, remaining: null };
    useReviews.setState({ job: { ...job, progress: null } });
    render(<AnalysisProvider><ReviewHeader /></AnalysisProvider>);
    expect(screen.getByText('Starting the engines')).toBeTruthy();
    act(() => useDownload.setState({ download: { received: 5e6, total: 7.3e6 } }));
    expect(screen.getByText('Loading the engine, 5 of 7 MB')).toBeTruthy();
    act(() => useReviews.setState({ job: { ...job, progress: { stage: 'survey', done: 0, total: 3 } } }));
    expect(screen.getByText('Loading the engine, 5 of 7 MB')).toBeTruthy();
    act(() => useDownload.setState({ download: null }));
    expect(screen.getByText(/Looking at every position/)).toBeTruthy();
  });
});
