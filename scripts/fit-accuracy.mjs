// Fits the score of a single move to Chess.com's accuracies and reports how far off the result is.
//   score = 200 * e^(-k * expected points lost) - 100, accuracy = average score
// The error is measured on games that were left out of the fit. data/accuracy/README.md describes the data.
import { readFileSync } from 'node:fs';

const CURVE = 0.00368208;
const OTHER_MATE = 80;
const MATE_SLIPS = 30;

const held = (text) => (text.endsWith('M') ? (text === 'M' ? 1000 : -1000) : Math.max(-1000, Math.min(1000, Number(text))));
const chances = (text) => 1 / (1 + Math.exp(-CURVE * held(text)));

/** Expected points lost, or a fixed score where the size of the loss does not matter. */
function readMove(token) {
  if (token === '=') return { fixed: 100 };
  if (token === '~') return { fixed: OTHER_MATE };
  const [before, after] = token.split('/');
  const mate = (text) => (text === 'M' ? 1 : text === '-M' ? -1 : 0);
  return { loss: Math.max(0, chances(before) - chances(after)), limit: mate(after) < mate(before) ? MATE_SLIPS : 100 };
}

const players = readFileSync(new URL('../data/accuracy/players.csv', import.meta.url), 'utf8')
  .trim()
  .split('\n')
  .slice(1)
  .map((line, index) => {
    const [speed, rating, accuracy, moves] = line.split(',');
    // The two players of a game follow each other.
    return { speed, rating: Number(rating), accuracy: Number(accuracy), moves: moves.split(' ').map(readMove), game: Math.floor(index / 2) };
  });

const score = ({ fixed, loss, limit }, k) => fixed ?? Math.min(limit, 200 * Math.exp(-k * loss) - 100);
const predict = ({ moves }, k) => Math.max(0, moves.reduce((sum, move) => sum + score(move, k), 0) / moves.length);
const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;

/** The steepness with the smallest typical error. */
function fit(sample) {
  let best = { k: 0, error: Infinity };
  for (let k = 3; k <= 7; k += 0.05) {
    const error = mean(sample.map((player) => Math.abs(predict(player, k) - player.accuracy)));
    if (error < best.error) best = { k, error };
  }
  return best.k;
}

console.log(`${players.length} players in ${players.length / 2} games`);
console.log(`score = 200 * e^(-${fit(players).toFixed(2)} * loss) - 100`);

const errors = [];
for (let part = 0; part < 10; part++) {
  const isTest = ({ game }) => (game * 7) % 10 === part;
  const k = fit(players.filter((player) => !isTest(player)));
  for (const player of players.filter(isTest)) errors.push({ ...player, error: predict(player, k) - player.accuracy });
}
const size = (list) => mean(list.map(({ error }) => Math.abs(error)));
const within = (limit, list = errors) => Math.round((100 * list.filter(({ error }) => Math.abs(error) <= limit).length) / list.length);
console.log(`games left out of the fit: typically ${size(errors).toFixed(1)} points off, ${within(5)}% within 5, ${within(10)}% within 10, on average ${mean(errors.map(({ error }) => error)).toFixed(1)}`);
for (const [low, high] of [[0, 800], [800, 1400], [1400, 2000], [2000, 2600], [2600, 4000]]) {
  const level = errors.filter(({ rating }) => rating >= low && rating < high);
  console.log(`  rated ${low} to ${high}: typically ${size(level).toFixed(1)} points off (${level.length} players)`);
}
