/** Says what went wrong in words that mean something to a chess player. */
export function describeError(error: unknown): string {
  if (!(error instanceof Error)) return typeof error === 'string' ? error : 'Something went wrong.';
  if (error.name === 'QuotaExceededError') return 'The browser has no room left, so this could not be saved. Deleting games or freeing disk space helps.';
  return error.message;
}

export const isCancelled = (error: unknown): boolean => error instanceof Error && error.name === 'AbortError';
