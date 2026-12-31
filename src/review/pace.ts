import type { ReviewProgress } from './run';

/**
 * Estimates how many milliseconds the first stage of a review still needs. The clock starts with the first result:
 * before that the engines are being loaded, and on a website that can take longer than the review.
 */
export function stageClock(): (progress: ReviewProgress, now: number) => number | null {
  let first: { done: number; at: number } | null = null;
  return ({ stage, done, total }, now) => {
    if (stage !== 'survey' || done === 0) return null;
    first ??= { done, at: now };
    const finished = done - first.done;
    return finished >= 2 ? ((now - first.at) / finished) * (total - done) : null;
  };
}
