import { followBook, type OpeningBook } from '@/chess/openings';
import { parsePgn } from '@/chess/pgn';
import { gameNodes } from '@/chess/tree';
import { classifyGame, MOVE_CLASSES, type MoveClass } from '@/classification/classify';
import { DEFAULT_CLASSIFICATION } from '@/classification/config';
import { fenAt, type GameEvidence, type GameLine } from '@/classification/evidence';
import { CLASS_NAME, moveText } from '@/classification/explain';
import { atLevel, levelOf } from '@/classification/level';
import { lineOfTree } from '@/library/record';

/** A game with the labels that Chess.com's Game Review gave its moves. data/labels/README.md describes the format. */
export interface LabelledGame {
  /** Also the name of the file with the engine's output. */
  id: string;
  title: string;
  line: GameLine;
  /** What the ratings say, see levelOf. */
  level: number | null;
  /** Whether every move has a label. Otherwise Chess.com's list showed only the notable ones. */
  complete: boolean;
  labels: Label[];
}

/** `undefined`: shown without a label, so it was nothing notable. `unknown`: nobody has seen it. */
type Label = MoveClass | 'unknown' | undefined;

/** The engine's output for a game, with the moves it belongs to. */
export interface StoredEvidence extends GameEvidence {
  moves: string[];
  depth: number;
}

export interface LabelCount {
  /** Moves that have this label on Chess.com. */
  theirs: number;
  /** Those of them that have it here too. */
  right: number;
  /** Moves that have it only here. */
  extra: number;
}

export interface Comparison {
  game: LabelledGame;
  kinds: readonly MoveClass[];
  /** Labels that could be compared: all of them, or the notable ones where Chess.com showed no others. */
  compared: number;
  same: number;
  /** The same or one step apart. */
  near: number;
  counts: Record<MoveClass, LabelCount>;
}

/** Labels that Chess.com's short list of moves leaves out most of the time. */
const PLAIN: ReadonlySet<Label> = new Set<Label>([undefined, 'best', 'excellent', 'good', 'book']);

/** Where a label stands between Best (0) and Blunder (5). Special labels stand with the plain ones they are made from. */
const STEP: Record<MoveClass, number> = { brilliant: 0, great: 0, book: 0, best: 0, excellent: 1, good: 2, tricky: 2.5, inaccuracy: 3, mistake: 4, miss: 4, blunder: 5 };

/** Chess.com calls the only legal move Forced. This app has no such class and calls it Best. */
const OTHER_LABELS: Record<string, Label> = { Forced: 'best', '?': 'unknown' };
const readLabel = (text: string): Label => OTHER_LABELS[text] ?? MOVE_CLASSES.find((kind) => CLASS_NAME[kind] === text);

export function readLabelledGames(pgn: string): LabelledGame[] {
  return parsePgn(pgn).map(({ headers, tree, problems }) => {
    const { Id: id, Labels: extent, White = '?', Black = '?' } = headers;
    const title = `${White} - ${Black}`;
    if (!id) throw new Error(`${title}: the tag Id is missing`);
    if (extent !== 'all' && extent !== 'notable') throw new Error(`${id}: the tag Labels has to be "all" or "notable"`);
    // The reader stops at a move it cannot play. Half a game would be compared without anybody noticing.
    if (problems.length > 0) throw new Error(`${id}: ${problems.join(' ')}`);
    const complete = extent === 'all';
    const labels = gameNodes(tree)
      .slice(1)
      .map(({ move, comment }) => {
        const label = comment === undefined ? undefined : readLabel(comment);
        if (comment !== undefined && !label) throw new Error(`${id}, ${moveText(move!)}: "${comment}" is no label`);
        if (complete && !label) throw new Error(`${id}, ${moveText(move!)}: the label is missing`);
        return label;
      });
    return { id, title, line: lineOfTree(tree), level: levelOf(headers), complete, labels };
  });
}

/** Whether stored output was made for exactly these moves. */
export const fits = ({ line: { moves } }: LabelledGame, stored: StoredEvidence): boolean =>
  stored.positions.length === moves.length + 1 && stored.moves.length === moves.length && moves.every((move, index) => move.uci === stored.moves[index]);

/** The app's own labels for a game, with the standard limits at its level. */
export function classify({ id, line, level }: LabelledGame, evidence: GameEvidence, book: OpeningBook): MoveClass[] {
  const { bookPlies } = followBook(book, Array.from({ length: line.moves.length + 1 }, (_, ply) => fenAt(line, ply)));
  return classifyGame({ line, evidence, bookPlies, config: atLevel(DEFAULT_CLASSIFICATION, level) }).map((verdict, index) => {
    if (!verdict) throw new Error(`${id}, ${moveText(line.moves[index]!)}: the engine's output is missing`);
    return verdict.kind;
  });
}

export function compareLabels(game: LabelledGame, kinds: readonly MoveClass[]): Comparison {
  const counts = Object.fromEntries(MOVE_CLASSES.map((kind) => [kind, { theirs: 0, right: 0, extra: 0 }])) as Record<MoveClass, LabelCount>;
  let [compared, same, near] = [0, 0, 0];
  kinds.forEach((kind, index) => {
    const label = game.labels[index];
    if (label === 'unknown') return;
    if (label && (game.complete || !PLAIN.has(label))) {
      compared++;
      counts[label].theirs++;
      if (label === kind) {
        same++;
        counts[label].right++;
      }
      if (Math.abs(STEP[label] - STEP[kind]) <= 1) near++;
    }
    if (label !== kind && (game.complete || !PLAIN.has(kind))) counts[kind].extra++;
  });
  return { game, kinds, compared, same, near, counts };
}

const percent = (part: number, whole: number) => `${Math.round((100 * part) / Math.max(1, whole))}%`;

function differingMoves({ game, kinds }: Comparison): string[] {
  return kinds.flatMap((kind, index) => {
    const label = game.labels[index];
    if (label === kind || label === 'unknown' || (!game.complete && PLAIN.has(label) && PLAIN.has(kind))) return [];
    return `  ${moveText(game.line.moves[index]!).padEnd(12)} ${label ? CLASS_NAME[label] : 'no label'} there, ${CLASS_NAME[kind]} here`;
  });
}

/** One line per game, a table of all labels, and with `withMoves` every move that has another label. */
export function formatReport(results: readonly Comparison[], withMoves: boolean): string {
  const games = results.map(({ game, compared, same, near }) =>
    game.complete
      ? `${game.title}: ${same} of ${compared} labels the same (${percent(same, compared)}), ${percent(near, compared)} the same or one step apart`
      : `${game.title}: notable labels only, ${same} of ${compared} the same`,
  );
  const row = (name: string, cells: readonly (string | number)[]) => name.padEnd(12) + cells.map((cell) => String(cell).padStart(10)).join('');
  const table = MOVE_CLASSES.map((kind) => {
    const sum = (part: keyof LabelCount) => results.reduce((total, { counts }) => total + counts[kind][part], 0);
    return row(CLASS_NAME[kind], [sum('theirs'), sum('right'), sum('theirs') - sum('right'), sum('extra')]);
  });
  const moves = withMoves ? results.flatMap((result) => ['', result.game.title, ...differingMoves(result)]) : [];
  return `${[...games, '', row('Label', ['Chess.com', 'right', 'missed', 'extra']), ...table, ...moves].join('\n')}\n`;
}
