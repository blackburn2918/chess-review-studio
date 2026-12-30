// Puts the Stockfish 18 WASM builds from node_modules where the dev server and the build can serve them.
// Hard links are used when possible, so the 113 MB files are not stored twice.
import { copyFileSync, existsSync, linkSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const source = join(root, 'node_modules', 'stockfish', 'bin');
const target = join(root, 'public', 'engine');

const files = ['stockfish-18', 'stockfish-18-single', 'stockfish-18-lite-single'].flatMap((name) => [`${name}.js`, `${name}.wasm`]);
/** The licence travels with the engine, wherever a build of this app is copied. */
const licence = 'COPYING.txt';

const missing = files.filter((file) => !existsSync(join(source, file)));
if (missing.length > 0) {
  console.error(`Stockfish 18 files are missing from ${source}:\n  ${missing.join('\n  ')}\nRun "npm install" again.`);
  process.exit(1);
}

mkdirSync(target, { recursive: true });
for (const old of readdirSync(target)) if (!files.includes(old)) rmSync(join(target, old));
copyFileSync(join(source, '..', 'Copying.txt'), join(target, licence));

for (const file of files) {
  const from = join(source, file);
  const to = join(target, file);
  if (existsSync(to) && statSync(to).size === statSync(from).size) continue;
  rmSync(to, { force: true });
  try {
    linkSync(from, to);
  } catch {
    copyFileSync(from, to);
  }
}
console.log(`Stockfish 18 is ready in public/engine (${files.length} files).`);
