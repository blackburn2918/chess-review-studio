import type { Opening } from '@/chess/openings';
import type { GameResult, Headers } from '@/chess/pgn';
import type { Phase } from '@/chess/phases';
import type { Color, PieceSymbol } from '@/chess/position';
import type { MoveClass } from '@/classification/classify';
import type { GameEvidence } from '@/classification/evidence';
import type { Theme } from '@/classification/explain';
import type { ReviewSettings } from '@/review/settings';

export type GameSite = 'pgn' | 'lichess' | 'chess.com' | 'manual' | 'sample';

/** What a review found, small enough to list and search without loading the engine's evidence. */
export interface ReviewSummary {
  accuracy: Record<Color, number | null>;
  averageLoss: Record<Color, number | null>;
  counts: Record<Color, Record<MoveClass, number>>;
  /** Every error with its reason. This is what the search for recurring mistakes reads. */
  errors: ErrorRecord[];
  /** Moves that were judged, by side and phase. Needed to turn error counts into rates. */
  moves: Record<Color, Record<Phase, number>>;
  depth: number;
  finishedAt: number;
  /** Which version of the formulas these figures come from (see FORMULAS). Missing in the oldest ones. */
  formulas?: number;
}

export interface ErrorRecord {
  ply: number;
  color: Color;
  kind: MoveClass;
  themes: Theme[];
  phase: Phase;
  piece: PieceSymbol;
  /** Expected points lost. */
  loss: number;
  /** "24.Rxd4" and the engine's choice in the same form. */
  played: string;
  best: string;
  /** Seconds left on the clock, when the PGN has clock times. */
  clock?: number;
}

export interface GameRecord {
  id: string;
  /** Same players, date and moves give the same fingerprint, so importing a game twice does not double it. */
  fingerprint: string;
  headers: Headers;
  result: GameResult;
  /** The whole game with side lines, comments and arrows. PGN keeps it readable outside this app. */
  pgn: string;
  plies: number;
  opening: Opening | null;
  site: GameSite;
  url?: string;
  addedAt: number;
  openedAt: number;
  review: ReviewSummary | null;
  /** Share of positions analysed, for a review that was interrupted. */
  progress: number;
}

/** The engine's evidence for a game. Stored apart from the game, because it is much larger. */
export interface ReviewRecord {
  gameId: string;
  /** The analysed moves in UCI. Evidence for other moves is worthless. */
  moves: string[];
  startFen: string;
  engine: string;
  settings: ReviewSettings;
  evidence: GameEvidence;
  complete: boolean;
  updatedAt: number;
}
