/** A failure that can be shown to the user as it is. */
export class ImportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ImportError';
  }
}

interface RequestOptions {
  site: string;
  accept: string;
  signal?: AbortSignal | undefined;
  /** Shown when the site answers 404. */
  notFound: string;
}

const TIMEOUT_MS = 30_000;

export async function request(url: string, { site, accept, signal, notFound }: RequestOptions): Promise<Response> {
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  let response: Response;
  try {
    response = await fetch(url, { headers: { Accept: accept }, credentials: 'omit', signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
  } catch {
    signal?.throwIfAborted();
    if (timeout.aborted) throw new ImportError(`${site} did not answer in time. Try again in a moment.`);
    throw new ImportError(`Could not reach ${site}. Check your internet connection.`);
  }
  if (response.ok) return response;
  if (response.status === 404 || response.status === 410) throw new ImportError(notFound);
  if (response.status === 429) throw new ImportError(`${site} asks for a pause because of too many requests. Wait a minute and try again.`);
  if (response.status === 403) throw new ImportError(`${site} refused the request. The game or player may be private.`);
  throw new ImportError(`${site} answered with an error (HTTP ${response.status}).`);
}
