import { PHASES, type Phase } from '@/chess/phases';
import type { Color, PieceSymbol } from '@/chess/position';
import type { Theme } from '@/classification/explain';
import { fold } from './search';
import type { ErrorRecord, GameRecord, ReviewSummary } from './types';

export interface MistakeExample {
  gameId: string;
  ply: number;
  played: string;
  best: string;
  loss: number;
}

export interface RecurringMistake {
  theme: Theme;
  count: number;
  /** In how many different games it happened. Two or more make it a habit rather than an accident. */
  games: number;
  /** Expected points it cost in total: how much there is to win by fixing it. */
  cost: number;
  examples: MistakeExample[];
}

export interface PhaseInsight {
  moves: number;
  errors: number;
  /** Errors per 100 moves. */
  rate: number;
}

export interface OpeningInsight {
  name: string;
  games: number;
  accuracy: number;
  /** Points per game, 0 to 1. Null when no game has a result. */
  score: number | null;
}

export interface Insights {
  games: number;
  moves: number;
  errors: number;
  accuracy: number | null;
  recurring: RecurringMistake[];
  phases: Record<Phase, PhaseInsight>;
  /** Errors by the piece that was moved, most frequent first. */
  pieces: { piece: PieceSymbol; errors: number }[];
  openings: OpeningInsight[];
  /** Share of errors made with less than 30 seconds left, among errors with a known clock. */
  timePressure: { share: number; known: number } | null;
  /** One entry per game, oldest first. */
  trend: { gameId: string; date: string; accuracy: number; color: Color }[];
}

type ReviewedGame = GameRecord & { review: ReviewSummary };

const isReviewed = (game: GameRecord): game is ReviewedGame => game.review !== null;
const sameName = (a: string | undefined, b: string) => a !== undefined && fold(a.trim()) === fold(b.trim());

/** The sides a player had in a game. Without names both sides count. */
export function sidesOf(game: Pick<GameRecord, 'headers'>, names: readonly string[]): Color[] {
  if (names.length === 0) return ['w', 'b'];
  const sides: Color[] = [];
  if (names.some((name) => sameName(game.headers.White, name))) sides.push('w');
  if (names.some((name) => sameName(game.headers.Black, name))) sides.push('b');
  return sides;
}

/** Players by number of reviewed games, to suggest whose mistakes to look at. */
export function frequentPlayers(games: readonly GameRecord[], limit = 12): { name: string; games: number }[] {
  const found = new Map<string, { name: string; games: number }>();
  for (const { headers } of games.filter(isReviewed)) {
    for (const name of [headers.White, headers.Black]) {
      if (!name || /^(\?*|white|black)$/i.test(name.trim())) continue;
      const entry = found.get(fold(name)) ?? { name: name.trim(), games: 0 };
      entry.games++;
      found.set(fold(name), entry);
    }
  }
  return [...found.values()].sort((a, b) => b.games - a.games || a.name.localeCompare(b.name)).slice(0, limit);
}

const EXAMPLES = 6;
const LOW_CLOCK_SECONDS = 30;
/** A clock says nothing about time pressure at the start of a one-minute game. */
const FIRST_PLY_WITH_PRESSURE = 20;
const average = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
/** "Sicilian Defense: Najdorf Variation" belongs to the family "Sicilian Defense". */
const familyOf = (name: string) => name.split(':')[0]!.trim();

export function findInsights(games: readonly GameRecord[], names: readonly string[]): Insights {
  const views = games.filter(isReviewed).flatMap((game) => sidesOf(game, names).map((color) => ({ game, color })));
  const errors = views.flatMap(({ game, color }) => game.review.errors.filter((error) => error.color === color).map((error) => ({ game, error })));

  const byTheme = new Map<Theme, { game: ReviewedGame; error: ErrorRecord }[]>();
  for (const entry of errors) {
    // Only the main reason counts, otherwise one bad move would show up under several headings.
    const [theme] = entry.error.themes;
    if (theme) byTheme.set(theme, [...(byTheme.get(theme) ?? []), entry]);
  }
  const recurring = [...byTheme].map(([theme, entries]): RecurringMistake => ({
    theme,
    count: entries.length,
    games: new Set(entries.map(({ game }) => game.id)).size,
    cost: entries.reduce((sum, { error }) => sum + error.loss, 0),
    examples: [...entries]
      .sort((a, b) => b.error.loss - a.error.loss)
      .slice(0, EXAMPLES)
      .map(({ game, error }) => ({ gameId: game.id, ply: error.ply, played: error.played, best: error.best, loss: error.loss })),
  }));

  const phases = Object.fromEntries(
    PHASES.map((phase): [Phase, PhaseInsight] => {
      const moves = views.reduce((sum, { game, color }) => sum + game.review.moves[color][phase], 0);
      const count = errors.filter(({ error }) => error.phase === phase).length;
      return [phase, { moves, errors: count, rate: moves > 0 ? (100 * count) / moves : 0 }];
    }),
  ) as Record<Phase, PhaseInsight>;

  const pieces = new Map<PieceSymbol, number>();
  for (const { error } of errors) pieces.set(error.piece, (pieces.get(error.piece) ?? 0) + 1);

  const openings = new Map<string, { accuracy: number[]; scores: number[] }>();
  for (const { game, color } of views) {
    const accuracy = game.review.accuracy[color];
    if (!game.opening || accuracy === null) continue;
    const entry = openings.get(familyOf(game.opening.name)) ?? { accuracy: [], scores: [] };
    entry.accuracy.push(accuracy);
    if (game.result !== '*') entry.scores.push(game.result === '1/2-1/2' ? 0.5 : (game.result === '1-0') === (color === 'w') ? 1 : 0);
    openings.set(familyOf(game.opening.name), entry);
  }

  const timed = errors.filter(({ error }) => error.clock !== undefined && error.ply >= FIRST_PLY_WITH_PRESSURE);
  const accuracies = views.flatMap(({ game, color }) => game.review.accuracy[color] ?? []);
  return {
    games: new Set(views.map(({ game }) => game.id)).size,
    moves: PHASES.reduce((sum, phase) => sum + phases[phase].moves, 0),
    errors: errors.length,
    accuracy: accuracies.length > 0 ? average(accuracies) : null,
    recurring: recurring.sort((a, b) => b.cost - a.cost),
    phases,
    pieces: [...pieces].map(([piece, count]) => ({ piece, errors: count })).sort((a, b) => b.errors - a.errors),
    openings: [...openings]
      .map(([name, entry]) => ({ name, games: entry.accuracy.length, accuracy: average(entry.accuracy), score: entry.scores.length > 0 ? average(entry.scores) : null }))
      .sort((a, b) => b.games - a.games || a.name.localeCompare(b.name)),
    timePressure: timed.length > 0 ? { share: timed.filter(({ error }) => error.clock! < LOW_CLOCK_SECONDS).length / timed.length, known: timed.length } : null,
    trend: views
      .flatMap(({ game, color }) => {
        const accuracy = game.review.accuracy[color];
        return accuracy === null ? [] : [{ gameId: game.id, date: game.headers.Date ?? game.headers.UTCDate ?? '', accuracy, color, addedAt: game.addedAt }];
      })
      .sort((a, b) => a.date.localeCompare(b.date) || a.addedAt - b.addedAt)
      .map(({ addedAt: _addedAt, ...entry }) => entry),
  };
}
