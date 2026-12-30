// Turns the openings table into a lookup from position to opening name: data/openings/*.tsv -> src/assets/openings.json
// Every position on the way to a named opening counts as a book position, even when it has no name of its own.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Chess } from 'chess.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const folder = join(root, 'data', 'openings');
const positionKey = (fen) => fen.split(' ', 4).join(' ');

const names = [];
const positions = new Map();

for (const file of readdirSync(folder).filter((name) => name.endsWith('.tsv')).sort()) {
  const [header, ...rows] = readFileSync(join(folder, file), 'utf8').trim().split('\n');
  if (header !== 'eco\tname\tpgn') throw new Error(`Unexpected columns in ${file}: ${header}`);
  for (const row of rows) {
    const [eco, name, pgn] = row.split('\t');
    const chess = new Chess();
    for (const word of pgn.split(' ')) {
      if (/^\d+\.$/.test(word)) continue;
      chess.move(word);
      const key = positionKey(chess.fen());
      if (!positions.has(key)) positions.set(key, -1);
    }
    names.push([eco, name]);
    positions.set(positionKey(chess.fen()), names.length - 1);
  }
}

writeFileSync(join(root, 'src', 'assets', 'openings.json'), JSON.stringify({ names, positions: Object.fromEntries(positions) }));
console.log(`${names.length} openings, ${positions.size} book positions`);
