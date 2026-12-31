import { version } from 'stockfish/package.json';
import { engineFile, forgetEngineFile, type DownloadListener } from './file';

/** The wire to one running engine. The client does not care whether it is a Web Worker or a Node process. */
export interface EngineTransport {
  send(command: string): void;
  onLine: ((line: string) => void) | null;
  /** Called at most once, when the engine has died. */
  onFailure: ((error: Error) => void) | null;
  /** Ends when the engine's file has been loaded, or could not be. Absent where the file is at hand. */
  loaded?: Promise<void>;
  close(): void;
}

export type TransportFactory = () => EngineTransport;

/**
 * `multi`: full nets, several threads, needs a cross-origin isolated page.
 * `single`: full nets, one thread. Plays and evaluates exactly like the official release.
 * `lite`: a much smaller net (7 MB instead of 113 MB). Weaker, only used when the user asks for it.
 */
export type EngineBuild = 'multi' | 'single' | 'lite';

const BUILD_FILE: Record<EngineBuild, string> = {
  multi: 'stockfish-18',
  single: 'stockfish-18-single',
  lite: 'stockfish-18-lite-single',
};

export const canUseThreads = (): boolean => typeof SharedArrayBuffer !== 'undefined' && globalThis.crossOriginIsolated === true;

let onDownload: DownloadListener = () => undefined;
/** Sets who is told while an engine's file is on its way from a website. */
export const watchDownloads = (listener: DownloadListener): void => {
  onDownload = listener;
};

const compiled = new Map<string, Promise<WebAssembly.Module | null>>();

/**
 * Loads an engine file once per page, for all engines that need it. If each engine loaded its own copy, most of
 * them would fail in Chromium: of several downloads of the same file at the same time it completes only one
 * when the file is too large for its cache. `null` means that it did not work; the engine then tries it alone.
 */
function compile(address: string): Promise<WebAssembly.Module | null> {
  const known = compiled.get(address);
  if (known) return known;
  const loading = WebAssembly.compileStreaming(engineFile(address, (download) => onDownload(download))).catch(async () => {
    compiled.delete(address);
    await forgetEngineFile(address).catch(() => undefined);
    return null;
  });
  compiled.set(address, loading);
  return loading;
}

export function workerTransport(build: EngineBuild, baseUrl: string): EngineTransport {
  const base = new URL(baseUrl, globalThis.location.href);
  const script = new URL(`engine/${BUILD_FILE[build]}.js`, base).href;
  const wasm = new URL(`engine/${BUILD_FILE[build]}.wasm?v=${version}`, base).href;
  const host = new URL('engine-host.js', base);
  host.searchParams.set('engine', script);
  host.hash = encodeURIComponent(wasm);

  const worker = new Worker(host, { name: `stockfish-${build}` });
  const transport: EngineTransport = {
    onLine: null,
    onFailure: null,
    loaded: compile(wasm).then((module) => worker.postMessage({ module })),
    send: (command) => worker.postMessage(command),
    close: () => {
      transport.onLine = null;
      transport.onFailure = null;
      worker.terminate();
    },
  };
  worker.onmessage = (event: MessageEvent<unknown>) => {
    if (typeof event.data === 'string') transport.onLine?.(event.data);
  };
  worker.onerror = (event) => {
    event.preventDefault();
    transport.onFailure?.(new Error(event.message || 'The engine worker stopped unexpectedly'));
  };
  return transport;
}
