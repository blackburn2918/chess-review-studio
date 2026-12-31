// @vitest-environment happy-dom
import 'fake-indexeddb/auto';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { parsePgn } from '@/chess/pgn';
import { START_FEN } from '@/chess/position';
import { gameNodes } from '@/chess/tree';
import { AnalysisProvider, useAnalysis, useCurrentVerdict } from '@/state/analysis';
import { currentNode, useGame } from '@/state/game';
import { library, useLibrary } from '@/state/library';
import { useLive } from '@/state/live';
import { cp, evidenceFor, lineOf } from '../../support/evidence';

const game = () => useGame.getState();
const line = lineOf('a3 h6 a4');
// The second move of White loses 80 centipawns.
const evidence = evidenceFor(line, { 0: { lines: [['a3', cp(40)]] }, 1: { lines: [['h6', cp(40)]] }, 2: { lines: [['e4', cp(40)]] }, 3: { lines: [['e5', cp(-40)]] } });

function Labels() {
  const { verdicts, explainMove } = useAnalysis();
  const current = useCurrentVerdict();
  const last = verdicts.at(-1);
  return <p data-testid="labels">{[last?.kind, last && explainMove(last).rule, current?.source, current?.verdict.kind].join(' | ')}</p>;
}
const labels = () => screen.getByTestId('labels').textContent;
const rate = (rating: string) => act(() => game().setInfo({ headers: { ...game().info.headers, WhiteElo: rating, BlackElo: rating } }));

async function open(): Promise<void> {
  const [added] = await useLibrary.getState().add([{ game: parsePgn('1. a3 h6 2. a4 *')[0]!, site: 'pgn' }]);
  const { id } = added!.record;
  await library.saveReview({ gameId: id, moves: line.moves.map((move) => move.uci), startFen: START_FEN, engine: 'test', settings: { depth: 16, nodes: 1, multiPv: 1 }, evidence, complete: true, updatedAt: 1 });
  game().openRecord((await library.get(id))!, { ply: 3 });
  render(<AnalysisProvider><Labels /></AnalysisProvider>);
}

afterEach(cleanup);

describe('the labels of the open game', () => {
  it('follow the ratings, together with their explanations', async () => {
    await open();
    await waitFor(() => expect(labels()).toBe('inaccuracy | Expected points 0.54 → 0.46, a loss of 0.07. From 0.05 on it is an inaccuracy. | review | inaccuracy'));
    rate('2500');
    expect(labels()).toBe('mistake | Expected points 0.56 → 0.44, a loss of 0.13. From 0.10 on it is a mistake. | review | mistake');
  });

  it('and so do those of moves that are only tried out', async () => {
    await open();
    await waitFor(() => expect(labels()).toContain('review'));
    act(() => {
      game().goTo(gameNodes(game().tree)[2]!.id);
      game().play('b3');
      useLive.setState({ fen: currentNode(game()).fen, progress: { lines: [{ rank: 1, depth: 20, selDepth: 20, score: cp(-40), pv: ['e7e5'] }], depth: 20, nodes: 1, nps: 1, timeMs: 1 } });
    });
    expect(labels()).toMatch(/live \| inaccuracy$/);
    rate('2500');
    expect(labels()).toMatch(/live \| mistake$/);
  });
});
