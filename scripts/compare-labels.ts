/**
 * `npm run compare:labels` shows how close the app's labels come to Chess.com's on the games in data/labels.
 * With `-- --moves` it also lists every move that has another label. A game without engine output is analysed
 * first, with the settings that the app starts with, and the output is stored next to the games.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { loadBook } from '@/chess/openings';
import { EnginePool } from '@/engine/pool';
import { runReview } from '@/review/run';
import { STRENGTHS } from '@/review/settings';
import { nodeEngine } from '../tests/support/nodeEngine';
import { classify, compareLabels, fits, formatReport, readLabelledGames, type LabelledGame, type StoredEvidence } from './labels';

const folder = fileURLToPath(new URL('../data/labels/', import.meta.url));

/** One position per line, so that a change to a file can be read. */
const toText = ({ moves, depth, accepted, positions }: StoredEvidence): string =>
  `{"depth":${depth},\n"moves":${JSON.stringify(moves)},\n"accepted":${JSON.stringify(accepted)},\n"positions":[\n${positions.map((position) => JSON.stringify(position)).join(',\n')}\n]}\n`;

async function analyse({ title, line }: LabelledGame): Promise<StoredEvidence> {
  const { depth, nodes } = STRENGTHS.standard;
  const pool = new EnginePool(nodeEngine, Math.min(4, availableParallelism()));
  try {
    console.log(`Analysing ${title}, ${line.moves.length} half-moves at depth ${depth} ...`);
    const { evidence, failed } = await runReview({ line, settings: { depth, nodes, multiPv: 3 }, searcher: pool });
    if (failed.length > 0) throw new Error(`The engine could not analyse the positions after half-move ${failed.join(', ')}`);
    return { depth, moves: line.moves.map((move) => move.uci), ...evidence };
  } finally {
    pool.dispose();
  }
}

async function evidenceOf(game: LabelledGame): Promise<StoredEvidence> {
  const file = `${folder}evidence/${game.id}.json`;
  if (existsSync(file)) {
    const stored = JSON.parse(readFileSync(file, 'utf8')) as StoredEvidence;
    if (fits(game, stored)) return stored;
  }
  const fresh = await analyse(game);
  writeFileSync(file, toText(fresh));
  return fresh;
}

const book = await loadBook();
const results = [];
for (const game of readLabelledGames(readFileSync(`${folder}games.pgn`, 'utf8'))) {
  results.push(compareLabels(game, classify(game, await evidenceOf(game), book)));
}
console.log(`\n${formatReport(results, process.argv.includes('--moves'))}`);
