// Runs a TypeScript module of this project in Node: node scripts/run.mjs scripts/compare-labels.ts
// Vite loads it with the same "@" alias as the app. The module has to finish its work while it is being imported,
// because the loader closes afterwards.
import { fileURLToPath } from 'node:url';
import { runnerImport } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));
await runnerImport(`${root}${process.argv[2]}`, { root, configFile: false, logLevel: 'error', resolve: { alias: { '@': `${root}src` } } });
