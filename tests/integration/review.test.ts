import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { followBook, loadBook } from '@/chess/openings';
import { parsePgn } from '@/chess/pgn';
import { mainline } from '@/chess/tree';
import { classifyGame } from '@/classification/classify';
import { DEFAULT_CLASSIFICATION } from '@/classification/config';
import type { GameEvidence } from '@/classification/evidence';
import { explain, moveText } from '@/classification/explain';
import { EnginePool } from '@/engine/pool';
import { annotatedPgn } from '@/exporters/annotated';
import { reviewPdf } from '@/exporters/pdf';
import { lineOfTree } from '@/library/record';
import { runReview, type Searcher } from '@/review/run';
import { gameStatistics } from '@/review/statistics';
import { summarize } from '@/review/summary';
import { nodeEngine, processes } from '../support/nodeEngine';

const sample = (name: string, index: number) => parsePgn(readFileSync(new URL(`../../samples/${name}`, import.meta.url), 'utf8'))[index]!;
const settings = { depth: 12, nodes: 3_000_000, multiPv: 3 };
const pools: EnginePool[] = [];
const newPool = (size = 4) => {
  const pool = new EnginePool(nodeEngine, size);
  pools.push(pool);
  return pool;
};
afterEach(() => {
  for (const pool of pools.splice(0)) pool.dispose();
  processes.length = 0;
});

async function review(name: string, index: number) {
  const game = sample(name, index);
  const line = lineOfTree(game.tree);
  const { evidence, failed } = await runReview({ line, settings, searcher: newPool() });
  const { bookPlies, opening } = followBook(await loadBook(), mainline(game.tree).map((node) => node.fen));
  const verdicts = classifyGame({ line, evidence, bookPlies, config: DEFAULT_CLASSIFICATION });
  const context = { line, evidence, config: DEFAULT_CLASSIFICATION, opening };
  return { game, line, evidence, failed, verdicts, opening, stats: gameStatistics(line, evidence, verdicts), explainMove: (ply: number) => explain(verdicts[ply - 1]!, context), context };
}

const kindOf = (verdicts: Awaited<ReturnType<typeof review>>['verdicts'], move: string) => verdicts.find((verdict) => verdict && moveText(verdict.move) === move)?.kind;

describe('reviewing real games with Stockfish 18', () => {
  it('finds the sacrifices of the Opera Game and explains them', async () => {
    const { verdicts, stats, failed, evidence, line, explainMove, game, opening, context } = await review('famous-games.pgn', 0);
    expect(failed).toEqual([]);
    expect(evidence.positions).toHaveLength(line.moves.length + 1);
    expect(verdicts.every(Boolean)).toBe(true);

    expect(kindOf(verdicts, '16.Qb8+')).toBe('brilliant');
    expect(kindOf(verdicts, '17.Rd8#')).toBe('best');
    expect(kindOf(verdicts, '1.e4')).toBe('book');
    expect(explainMove(31).details.join(' ')).toContain('17.Rd8# is mate');

    expect(stats.complete).toBe(true);
    expect(stats.w.accuracy!).toBeGreaterThan(stats.b.accuracy!);
    expect(stats.w.averageLoss!).toBeLessThan(stats.b.averageLoss!);
    expect(stats.w.counts.blunder).toBe(0);
    const total = Object.values(stats.w.counts).reduce((sum, count) => sum + count, 0);
    expect(total).toBe(17);

    const summary = summarize({ line, evidence, verdicts, stats, config: DEFAULT_CLASSIFICATION, opening, clocks: [], depth: settings.depth });
    expect(summary.errors.length).toBeGreaterThan(0);
    expect(summary.errors.every((error) => error.themes.length > 0 && error.best !== error.played)).toBe(true);

    const reviewed = { headers: game.headers, tree: game.tree, result: game.result, opening, verdicts, stats, analysedBy: 'Stockfish 18 at depth 12', explain: (verdict: NonNullable<(typeof verdicts)[number]>) => explain(verdict, context) };
    const [again] = parsePgn(annotatedPgn(reviewed, { evaluations: true, comments: true, variations: true }));
    expect(again!.problems).toEqual([]);
    expect(lineOfTree(again!.tree).moves.map((move) => move.uci)).toEqual(line.moves.map((move) => move.uci));
    expect(mainline(again!.tree)[31]).toMatchObject({ nags: [3] });

    const pdf = await reviewPdf(reviewed, { evidence, curve: DEFAULT_CLASSIFICATION.curve, orientation: 'w', moments: 4 });
    expect(new TextDecoder().decode(pdf.slice(0, 5))).toBe('%PDF-');
    expect(pdf.length).toBeGreaterThan(8000);
  });

  it("calls Scholar's mate what it is", async () => {
    const { verdicts, explainMove } = await review('opening-traps.pgn', 2);
    expect(kindOf(verdicts, '3...Nf6')).toBe('blunder');
    expect(explainMove(6)).toMatchObject({ headline: 'It allows mate at once: 4.Qxf7#.', themes: ['allowed-mate'] });
    expect(kindOf(verdicts, '4.Qxf7#')).toBe('best');
  });

  it("sees through Legal's trap", async () => {
    const { verdicts, explainMove } = await review('opening-traps.pgn', 0);
    expect(kindOf(verdicts, '6.Nxe5')).toBe('brilliant');
    expect(kindOf(verdicts, '6...Bxd1')).toBe('blunder');
    expect(explainMove(11).headline).toContain('leaves the queen on d1');
  });
});

describe('interruptions', () => {
  const line = lineOfTree(sample('opening-traps.pgn', 3).tree);

  /** Passes searches on to a pool and counts them. */
  const counting = (pool: EnginePool) => {
    const seen = { searches: 0 };
    const searcher: Searcher = {
      run: (requests, hooks) => {
        seen.searches += requests.length;
        return pool.run(requests, hooks);
      },
    };
    return { searcher, seen };
  };

  it('continues where it stopped and ends with the same evidence as an undisturbed review', async () => {
    const whole = await runReview({ line, settings, searcher: newPool() });

    const controller = new AbortController();
    let saved: GameEvidence | null = null;
    const interrupted = runReview({
      line,
      settings,
      searcher: newPool(2),
      signal: controller.signal,
      onUpdate: (evidence, { done }) => {
        saved = evidence;
        if (done === 6) controller.abort();
      },
    });
    await expect(interrupted).rejects.toMatchObject({ name: 'AbortError' });
    const known = saved!.positions.filter(Boolean).length;
    expect(known).toBeGreaterThanOrEqual(6);

    const { searcher, seen } = counting(newPool());
    const resumed = await runReview({ line, settings, searcher, previous: saved });
    expect(resumed.evidence).toEqual(whole.evidence);
    expect(seen.searches).toBeLessThan(line.moves.length + 6);

    // Everything is known now, so nothing is searched again.
    const { searcher: idle, seen: nothing } = counting(newPool(1));
    await runReview({ line, settings, searcher: idle, previous: resumed.evidence });
    expect(nothing.searches).toBe(0);
  });

  it('survives an engine that dies on the way', async () => {
    const whole = await runReview({ line, settings, searcher: newPool() });
    let killed = false;
    const pool = newPool(3);
    const before = processes.length;
    const outcome = await runReview({
      line,
      settings,
      searcher: pool,
      onUpdate: (_, { done }) => {
        if (done === 3 && !killed) {
          killed = true;
          processes.slice(before).forEach((child) => child.kill('SIGKILL'));
        }
      },
    });
    expect(killed).toBe(true);
    expect(pool.restarts).toBeGreaterThan(0);
    expect(outcome.failed).toEqual([]);
    expect(outcome.evidence).toEqual(whole.evidence);
  });

  it('reports positions that cannot be analysed and finishes the others', async () => {
    const pool = newPool();
    const searcher: Searcher = {
      run: async (requests, hooks) => {
        // The third position always fails, as if the engine crashed on it every time.
        const good = requests.map((_, index) => index).filter((index) => index !== 2 || requests.length < 5);
        if (requests.length >= 5) hooks.onFailure(2, new Error('crash'));
        await pool.run(good.map((index) => requests[index]!), { ...hooks, onResult: (index, result) => hooks.onResult(good[index]!, result) });
      },
    };
    const { evidence, failed } = await runReview({ line, settings, searcher });
    expect(failed).toEqual([2]);
    expect(evidence.positions[2]).toBeNull();
    expect(evidence.positions.filter(Boolean)).toHaveLength(line.moves.length);
    const verdicts = classifyGame({ line, evidence, bookPlies: 0, config: DEFAULT_CLASSIFICATION });
    expect(verdicts.map((verdict) => verdict === null).slice(0, 4)).toEqual([false, true, true, false]);
  });
});
