import type { Color } from '@/chess/position';

/** An evaluation. Everything outside `uci.ts` sees scores from White's side: positive is good for White. */
export type Score =
  | { kind: 'cp'; value: number }
  /** Forced mate in this many moves. Positive: White mates. Never zero. */
  | { kind: 'mate'; moves: number }
  /** The game is over here. `null` is a draw. */
  | { kind: 'over'; winner: Color | null };

export interface EngineLine {
  /** 1 for the engine's first choice, 2 for its second, and so on. */
  rank: number;
  depth: number;
  selDepth: number;
  score: Score;
  /** The line itself, in UCI notation. */
  pv: string[];
}

export interface SearchLimit {
  depth?: number;
  nodes?: number;
  timeMs?: number;
}

export interface SearchRequest {
  /** The position to search. Must be legal: the engine does not check it. */
  fen: string;
  /** The game so far, so that the engine can see repetitions. Without it only `fen` is sent. */
  history?: { fen: string; moves: readonly string[] } | undefined;
  multiPv: number;
  /** An empty limit searches until it is stopped. */
  limit: SearchLimit;
  /** Clears the hash first, which makes a single-threaded search repeatable. */
  fresh?: boolean;
}

export interface SearchProgress {
  /** Sorted by rank. Lines from the previous depth stay until the new depth replaces them. */
  lines: EngineLine[];
  depth: number;
  nodes: number;
  nps: number;
  timeMs: number;
}

export interface SearchResult extends SearchProgress {
  /**
   * The engine's first choice at every finished depth, index 0 being depth 1. A move that only appears
   * late is one that is hard to find.
   */
  bestByDepth: string[];
}
