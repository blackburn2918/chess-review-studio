import type { Opening } from '@/chess/openings';
import { writePgn, type GameResult, type Headers, type MoveNotes } from '@/chess/pgn';
import { applyLine, applyMove, type AppliedMove } from '@/chess/position';
import { isInGame, type GameTree } from '@/chess/tree';
import type { MoveClass, MoveVerdict } from '@/classification/classify';
import { CLASS_NAME, ERROR_CLASSES, type Explanation } from '@/classification/explain';
import type { Score } from '@/engine/types';
import type { GameStats } from '@/review/statistics';

export interface ReviewedGame {
  headers: Headers;
  tree: GameTree;
  result: GameResult;
  opening: Opening | null;
  /** Entry 0 is the first move. */
  verdicts: readonly (MoveVerdict | null)[];
  stats: GameStats | null;
  explain: (verdict: MoveVerdict) => Explanation;
  /** "Stockfish 18 at depth 16", or null without a review. */
  analysedBy: string | null;
}

export interface AnnotationOptions {
  /** Evaluations as [%eval], which Lichess and ChessBase understand. */
  evaluations: boolean;
  /** Class names and explanations. */
  comments: boolean;
  /** The better line after errors, and the lines behind sacrifices. */
  variations: boolean;
}

/** Standard move symbols. PGN knows no "Miss", so it is written as a mistake and named in the comment. */
const NAG: Partial<Record<MoveClass, number>> = { great: 1, mistake: 2, miss: 2, brilliant: 3, blunder: 4, tricky: 5, inaccuracy: 6 };
const LINE_LENGTH = 9;

/** "[%eval 1.35]" or "[%eval #-3]". Finished games have no evaluation. */
function evalCommand(score: Score): string {
  if (score.kind === 'over') return '';
  return score.kind === 'mate' ? `[%eval #${score.moves}]` : `[%eval ${(score.value / 100).toFixed(2)}]`;
}

/** The capture that accepts a sacrifice and what follows, unless that is what happened in the game. */
function acceptedVariation(verdict: MoveVerdict, played: AppliedMove | undefined): AppliedMove[] {
  const { offer, accepted, move } = verdict;
  if (!offer || !accepted || played?.uci === accepted.move) return [];
  const capture = applyMove(move.after, accepted.move);
  return capture ? [capture, ...applyLine(capture.after, accepted.line.pv, LINE_LENGTH - 1)] : [];
}

/** The game with symbols, evaluations, explanations and the lines that matter, readable by any chess program. */
export function annotatedPgn({ headers, tree, result, opening, verdicts, stats, explain, analysedBy }: ReviewedGame, options: AnnotationOptions): string {
  const tags: Headers = { ...headers };
  if (opening) {
    tags.ECO = opening.eco;
    tags.Opening = opening.name;
  }
  if (analysedBy) tags.Annotator = `Chess Review Studio (${analysedBy})`;

  return writePgn(tags, tree, result, (node): MoveNotes | null => {
    if (!isInGame(tree, node.id)) return null;
    if (!node.move) {
      const figures = stats && options.comments ? `Accuracy: White ${stats.w.accuracy?.toFixed(1) ?? '-'}, Black ${stats.b.accuracy?.toFixed(1) ?? '-'}.` : '';
      return figures ? { comment: figures } : null;
    }
    const verdict = verdicts[node.ply - 1];
    if (!verdict) return null;
    const nag = NAG[verdict.kind];
    const isNotable = nag !== undefined;
    const explanation = isNotable && (options.comments || options.variations) ? explain(verdict) : null;

    const comment = [
      options.evaluations ? evalCommand(verdict.scoreAfter) : '',
      options.comments && explanation ? `${CLASS_NAME[verdict.kind]}. ${[explanation.headline, ...explanation.details].join(' ')}` : '',
    ]
      .filter(Boolean)
      .join(' ');

    const variations: { moves: AppliedMove[] }[] = [];
    if (options.variations) {
      if (ERROR_CLASSES.has(verdict.kind) || verdict.kind === 'tricky') {
        const best = explanation?.lines.find((line) => line.label === 'Best');
        if (best) variations.push({ moves: best.moves.slice(0, LINE_LENGTH) });
      }
      // An accepted sacrifice is an alternative to the reply, so it is written after the reply.
      const before = verdicts[node.ply - 2];
      if (before && (before.kind === 'brilliant' || before.kind === 'tricky')) {
        const line = acceptedVariation(before, node.move);
        if (line.length > 0) variations.push({ moves: line });
      }
    }
    return { ...(nag ? { nags: [nag] } : {}), ...(comment ? { comment } : {}), ...(variations.length > 0 ? { variations } : {}) };
  });
}

/** "Morphy-DukeKarl-1858.pgn": a file name from the players and the year. */
export function fileName(headers: Headers, extension: string): string {
  const clean = (value: string | undefined) =>
    (value ?? '')
      .normalize('NFD')
      .replace(/\p{Diacritic}/gu, '')
      .replace(/[^\p{L}\p{N}]+/gu, '')
      .slice(0, 24);
  const year = /^\d{4}/.exec(headers.Date ?? '')?.[0];
  const parts = [clean(headers.White), clean(headers.Black), year].filter(Boolean);
  return `${parts.length > 0 ? parts.join('-') : 'chess-game'}.${extension}`;
}
