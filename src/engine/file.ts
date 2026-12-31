/**
 * Where an engine's file comes from. It is too large for the browser's own cache, so a website would send its 113 MB
 * again on every visit. The page therefore keeps it in its own storage. On the own computer and in the Android app that
 * would only be a second copy, so there the file is read from the disk each time.
 */

export interface Download {
  received: number;
  /** Null when the server does not say how large the file is. */
  total: number | null;
}

/** Told how far a download is, and null when it has ended. */
export type DownloadListener = (download: Download | null) => void;

const STORE = 'chess-review-studio-engine';
/** A download may take long, but something has to arrive now and then. */
const SILENCE_MS = 45_000;

/** The last one is the address under which the Android app shows the files that it contains. */
const AT_HAND = ['localhost', '127.0.0.1', '[::1]', 'appassets.androidplatform.net'];

/** The page's storage for files, or null when the browser has none or refuses it, as in some private windows. */
const openStore = async (): Promise<Cache | null> => (typeof caches === 'undefined' ? null : caches.open(STORE).catch(() => null));

/** The same file, but one can see it arrive. It fails when nothing comes any more. */
function watched({ body, headers }: Response, onProgress: DownloadListener): Response {
  const reader = body!.getReader();
  // The length of a packed file says nothing about the bytes that come out of it.
  const total = headers.get('Content-Encoding') ? null : Number(headers.get('Content-Length')) || null;
  let received = 0;
  const next = () =>
    new Promise<Awaited<ReturnType<typeof reader.read>>>((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error('The download of the engine stopped'));
        void reader.cancel();
      }, SILENCE_MS);
      void reader.read().then(resolve, reject).finally(() => clearTimeout(timer));
    });

  onProgress({ received, total });
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const { done, value } = await next();
        if (done) {
          onProgress(null);
          controller.close();
          return;
        }
        received += value.byteLength;
        onProgress({ received, total });
        controller.enqueue(value);
      } catch (error) {
        onProgress(null);
        throw error;
      }
    },
    cancel(reason) {
      onProgress(null);
      return reader.cancel(reason);
    },
  });
  return new Response(stream, { headers: { 'Content-Type': headers.get('Content-Type') ?? 'application/wasm' } });
}

/** The file at this address. A new version needs a new address, because the page does not ask for the same one twice. */
export async function engineFile(address: string, onProgress: DownloadListener = () => undefined): Promise<Response> {
  if (AT_HAND.includes(globalThis.location.hostname)) return fetch(address);
  const store = await openStore();
  const kept = await store?.match(address);
  if (kept) return kept;

  const response = await fetch(address);
  if (!response.ok) return response;
  if (!store) return watched(response, onProgress);
  try {
    // First into the storage and then from there. Done at the same time, the whole file could end up in memory.
    await store.put(address, watched(response, onProgress));
    const version = new URL(address).search;
    for (const { url } of await store.keys()) if (new URL(url).search !== version) await store.delete(url);
    return (await store.match(address))!;
  } catch (error) {
    if (!(error instanceof Error) || error.name !== 'QuotaExceededError') throw error;
    // No room for the file is no reason to do without the engine.
    return watched(await fetch(address), onProgress);
  }
}

/** Forgets a file that turned out to be unusable. */
export async function forgetEngineFile(address: string): Promise<void> {
  await (await openStore())?.delete(address);
}
