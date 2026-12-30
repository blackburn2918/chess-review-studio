// Fits the performance estimate from data/performance/players.csv and reports how far off it is.
//   rating = a + b * ln(average loss + 5) + c * ln(moves)
// Every 200-point rating level gets the same total weight, so the many players around 1600 do not pull the
// result towards themselves. The error is measured on games that were left out of the fit.
import { readFileSync } from 'node:fs';

const rows = readFileSync(new URL('../data/performance/players.csv', import.meta.url), 'utf8')
  .trim()
  .split('\n')
  .slice(1)
  .map((line, index) => {
    const [speed, rating, moves, loss] = line.split(',');
    return { speed, rating: Number(rating), x: [1, Math.log(Number(loss) + 5), Math.log(Number(moves))], index };
  });
const level = ({ rating }) => Math.min(2800, Math.max(800, Math.floor(rating / 200) * 200));
const size = new Map();
for (const row of rows) size.set(level(row), (size.get(level(row)) ?? 0) + 1);
for (const row of rows) row.weight = rows.length / size.size / size.get(level(row));

/** Weighted least squares for three coefficients, solved with Cramer's rule. */
function fit(sample) {
  const m = [0, 1, 2].map(() => [0, 0, 0]);
  const v = [0, 0, 0];
  for (const { x, rating, weight } of sample) {
    for (let i = 0; i < 3; i++) {
      v[i] += weight * x[i] * rating;
      for (let j = 0; j < 3; j++) m[i][j] += weight * x[i] * x[j];
    }
  }
  const det = (a) => a[0][0] * (a[1][1] * a[2][2] - a[1][2] * a[2][1]) - a[0][1] * (a[1][0] * a[2][2] - a[1][2] * a[2][0]) + a[0][2] * (a[1][0] * a[2][1] - a[1][1] * a[2][0]);
  const whole = det(m);
  return [0, 1, 2].map((column) => det(m.map((row, i) => row.map((value, j) => (j === column ? v[i] : value)))) / whole);
}
const predict = (w, { x }) => w[0] + w[1] * x[1] + w[2] * x[2];

const weights = fit(rows);
console.log(`${rows.length} players`);
console.log(`rating = ${weights[0].toFixed(0)} ${weights[1].toFixed(0)} * ln(loss + 5) + ${weights[2].toFixed(0)} * ln(moves)`);

// Ten parts. Both players of a game are in the same part, because their results depend on each other.
const errors = [];
for (let part = 0; part < 10; part++) {
  const isTest = (row) => Math.floor(row.index / 2) % 10 === part;
  const w = fit(rows.filter((row) => !isTest(row)));
  for (const row of rows.filter(isTest)) errors.push({ error: Math.abs(predict(w, row) - row.rating), weight: row.weight, speed: row.speed });
}
const total = (list) => list.reduce((sum, { weight }) => sum + weight, 0);
const within = (limit, list = errors) => total(list.filter(({ error }) => error <= limit)) / total(list);
let twoThirds = 0;
while (within(twoThirds) < 2 / 3) twoThirds += 5;
console.log(`two out of three players are within ${twoThirds} points of their estimate`);
for (const speed of ['bullet', 'blitz', 'rapid']) console.log(`  ${speed}: ${Math.round(100 * within(490, errors.filter((entry) => entry.speed === speed)))}% within 490`);
