import { spawn, type ChildProcess } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline';
import type { EngineTransport } from '@/engine/transport';

/** The files in public/engine are hard links to these. Node needs them here, where they count as CommonJS. */
const binary = (name: string) => fileURLToPath(new URL(`../../node_modules/stockfish/bin/${name}.js`, import.meta.url));

/** Handles to the running processes, so that a test can kill an engine from outside. */
export const processes: ChildProcess[] = [];

/** Runs the same WASM build that the browser uses, as a separate Node process. */
export function nodeEngine(name = 'stockfish-18-single'): EngineTransport {
  const child = spawn(process.execPath, [binary(name)], { stdio: ['pipe', 'pipe', 'ignore'] });
  processes.push(child);
  const transport: EngineTransport = {
    onLine: null,
    onFailure: null,
    send: (command) => {
      if (child.stdin?.writable) child.stdin.write(`${command}\n`);
    },
    close: () => {
      transport.onLine = null;
      transport.onFailure = null;
      child.kill('SIGKILL');
    },
  };
  createInterface({ input: child.stdout }).on('line', (line) => transport.onLine?.(line));
  child.stdin?.on('error', () => undefined);
  child.on('exit', (code, signal) => transport.onFailure?.(new Error(`Engine exited (${signal ?? code})`)));
  child.on('error', (error) => transport.onFailure?.(error));
  return transport;
}
