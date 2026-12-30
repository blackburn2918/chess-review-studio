/*
 * Runs a Stockfish build inside this worker.
 *
 *   new Worker('/engine-host.js?engine=<url of stockfish-18.js>#<encoded url of stockfish-18.wasm>')
 *
 * The multi-threaded build starts helper workers from its own script URL. Some embedded browsers refuse a
 * worker that is started by another worker over http, so the helpers are started from a blob copy instead.
 * The engine script itself is not modified.
 *
 * Commands are strings. The page also sends one object, { module }: the compiled engine file, which all engines
 * share, or null when the page could not load it. In that case the engine script loads the file by itself.
 */
'use strict';

(() => {
  const waiting = [];
  let receive;
  const shared = new Promise((resolve) => { receive = resolve; });
  self.onmessage = (event) => {
    if (typeof event.data === 'object') receive(event.data.module);
    else waiting.push(event);
  };

  // Thrown outside a promise, an error reaches the page as the worker's "error" event. Without this, the page would
  // only notice that the engine could not load its file when the time for starting is up.
  const report = (error) => setTimeout(() => { throw error; });
  self.addEventListener('unhandledrejection', (event) => {
    event.preventDefault();
    report(event.reason);
  });

  /** Answers the engine's request for its file with the copy that is already there. */
  const useShared = (module) => {
    const load = self.fetch.bind(self);
    self.fetch = (address, options) => (String(address).includes('.wasm') ? Promise.resolve(new Response(new Uint8Array(1))) : load(address, options));
    WebAssembly.instantiateStreaming = async (_, imports) => ({ module, instance: await WebAssembly.instantiate(module, imports) });
  };

  const start = async () => {
    const url = new URLSearchParams(self.location.search).get('engine');
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Engine script not found (HTTP ${response.status})`);
    const script = URL.createObjectURL(new Blob([await response.text()], { type: 'text/javascript' }));

    const NativeWorker = self.Worker;
    if (NativeWorker) {
      // The engine marks a helper with "#<wasm url>,worker", so the fragment has to survive.
      self.Worker = function EngineHelper(address, options) {
        return new NativeWorker(`${script}#${String(address).split('#')[1] || ''}`, options);
      };
    }

    const module = await shared;
    if (module) useShared(module);

    self.onmessage = null;
    importScripts(script);
    for (const event of waiting) self.onmessage(event);
  };

  start().catch(report);
})();
