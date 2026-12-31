import { capturesFor } from '@/chess/attacks';
import { parseBoard, rankOf } from '@/chess/board';
import { opposite, positionStatus, type AppliedMove } from '@/chess/position';
import { findThreat, type Threat } from '@/chess/tactics';
import type { Score } from '@/engine/types';
import type { ClassificationConfig } from './config';
import type { AcceptedOffer, EvidenceLine, GameEvidence, GameLine, PositionEvidence } from './evidence';
import { expectedPoints, sameScore } from './expectedPoints';
import { labelByMate, mateChange, type MateChange } from './mates';
import { acceptedLine, findOffer, isTempting, type Offer } from './offer';

/** From best to worst, the order in which lists show them. */
export const MOVE_CLASSES = ['brilliant', 'great', 'best', 'excellent', 'good', 'book', 'tricky', 'inaccuracy', 'mistake', 'miss', 'blunder'] as const;
export type MoveClass = (typeof MOVE_CLASSES)[number];

/** What makes a Tricky move tricky. */
export type Problem =
  /** The obvious capture is a mistake. */
  | { kind: 'bait'; offer: Offer; accepted: AcceptedOffer; cost: number }
  /** There is a threat, and only one answer that is hard to see. */
  | { kind: 'only-answer'; threat: Threat; answer: string; gap: number };

export interface MoveVerdict {
  ply: number;
  move: AppliedMove;
  kind: MoveClass;

  /** Expected points of the player who moved: with the engine's first choice, and with the move played. */
  bestPoints: number;
  playedPoints: number;
  /** What the move gave away. Zero for the engine's own choice. */
  loss: number;
  scoreBefore: Score;
  scoreAfter: Score;

  /** The engine's first choice, in UCI. */
  bestMove: string;
  isFirstChoice: boolean;
  /** The first choice, or a move that is worth exactly as much. */
  isBest: boolean;
  /** Expected points of the best other move. `null` when there is no other move. */
  alternative: { move: string; points: number; score: Score } | null;
  isOnlyLegal: boolean;

  offer: Offer | null;
  accepted: AcceptedOffer | null;
  /** The offer is a sound sacrifice in the sense of the Brilliant class, whatever class the move got. */
  isSacrifice: boolean;
  problem: Problem | null;
  /** Set when the class follows from what happened to a forced mate, and not from the points. */
  mate: MateChange | null;
  /** What the opponent's last move had given away. */
  gift: number;
}

interface Context {
  move: AppliedMove;
  previous: AppliedMove | undefined;
  before: PositionEvidence;
  after: PositionEvidence;
  /** The engine's first line before the opponent's last move. */
  earlier: EvidenceLine | undefined;
  config: ClassificationConfig;
}

const points = (score: Score, move: AppliedMove, config: ClassificationConfig) => expectedPoints(score, move.color, config.curve);

function byPoints(loss: number, config: ClassificationConfig): MoveClass {
  if (loss < config.excellent) return 'excellent';
  if (loss < config.good) return 'good';
  if (loss < config.inaccuracy) return 'inaccuracy';
  return loss < config.mistake ? 'mistake' : 'blunder';
}

const isRecapture = ({ move, previous }: Context): boolean => move.captured !== undefined && previous?.captured !== undefined && previous.to === move.to;

/** Who is better, as far as a turning point is concerned: 0 losing, 1 about equal, 2 winning. */
const standing = (value: number, { greatMinAfter }: ClassificationConfig) => (value < greatMinAfter ? 0 : value < 1 - greatMinAfter ? 1 : 2);

/** Whether the opponent's last move was an error that changed who is better. */
export const turnsGame = ({ bestPoints, gift }: Pick<MoveVerdict, 'bestPoints' | 'gift'>, config: ClassificationConfig): boolean =>
  gift >= config.missMinGift && standing(bestPoints, config) > standing(bestPoints - gift, config);

/** Whether a capture is more than a trade, after the best exchange on that square. */
function winsMaterial(move: AppliedMove): boolean {
  // The exchanges leave out en passant, which takes a pawn at least for a pawn.
  if (move.enPassant) return true;
  const exchange = capturesFor(parseBoard(move.before), move.color).find((capture) => capture.from === move.from && capture.to === move.to);
  return exchange !== undefined && exchange.value >= 1;
}

/** Moves that Chess.com does not call Great even when they are the only good ones. */
function isRoutine(context: Context, turns: boolean): boolean {
  const { move, before, earlier } = context;
  if (move.mate || move.promotion === 'q') return true;
  const { legalMoves, inCheck } = positionStatus(move.before);
  if (legalMoves.length <= (inCheck ? 2 : 1)) return true;
  // Winning something is a find only when it punishes an error that turned the game.
  if (move.captured && (isRecapture(context) || (!turns && winsMaterial(move)))) return true;
  // The later moves of a mating combination: the find was the move that started it.
  return mateIn(before.lines[0]!.score, move, false) !== null && earlier !== undefined && mateIn(earlier.score, move, false) !== null;
}

const isRetreat = (move: AppliedMove) =>
  !move.captured && move.piece !== 'p' && (move.color === 'w' ? rankOf(move.to) < rankOf(move.from) : rankOf(move.to) > rankOf(move.from));

function findProblem(context: Context, offer: Offer | null, accepted: AcceptedOffer | null): Problem | null {
  const { move, before, after, config } = context;
  if (isRetreat(move) || isRecapture(context)) return null;

  const opponent = opposite(move.color);
  const holds = expectedPoints(after.lines[0]!.score, opponent, config.curve);
  if (offer && accepted) {
    const cost = holds - expectedPoints(accepted.line.score, opponent, config.curve);
    if (cost >= config.trickyMinTrap && isTempting(move, offer, accepted)) return { kind: 'bait', offer, accepted, cost };
  }

  const [answer, second] = after.lines;
  if (!answer?.pv[0] || !second || after.settledAt < config.trickyMinDepth) return null;
  const gap = holds - expectedPoints(second.score, opponent, config.curve);
  if (gap < config.trickyMinTrap) return null;
  const threat = findThreat(move);
  if (!threat) return null;
  // When the engine's own choice makes the same kind of threat, there was nothing special about this one.
  const best = positionStatus(move.before).legalMoves.find((other) => other.uci === before.lines[0]!.pv[0]);
  if (best && best.uci !== move.uci && findThreat(best)?.kind === threat.kind) return null;
  return { kind: 'only-answer', threat, answer: answer.pv[0], gap };
}

/** Mate distance counted from the position before the move, or null without a mate for the mover. */
function mateIn(score: Score, move: AppliedMove, played: boolean): number | null {
  if (score.kind === 'over') return score.winner === move.color ? 1 : null;
  if (score.kind !== 'mate') return null;
  const moves = move.color === 'w' ? score.moves : -score.moves;
  return moves > 0 ? moves + (played ? 1 : 0) : null;
}

/** How far below its earlier level a position may be for a move still to count as a missed chance. */
const MISS_TOLERANCE = 0.15;
/** Expected points that have to have been possible. Below, there was no chance to miss. */
const MISS_MIN_BEST = 0.35;

function judge(ply: number, context: Context, evidence: GameEvidence, next: AppliedMove | undefined, inBook: boolean, rewarded: Set<string>): MoveVerdict {
  const { move, before, after, earlier, config } = context;
  const first = before.lines[0]!;
  const scoreAfter = after.lines[0]!.score;
  const { legalMoves } = positionStatus(move.before);

  const bestPoints = points(first.score, move, config);
  const own = before.lines.find((line) => line.pv[0] === move.uci);
  const isFirstChoice = own === first;
  const bestMate = mateIn(first.score, move, false);
  const playedMate = mateIn(scoreAfter, move, true);
  const isBest = isFirstChoice || (own !== undefined && sameScore(own.score, first.score)) || (bestMate !== null && playedMate !== null && playedMate <= bestMate);
  const pointsAfter = points(scoreAfter, move, config);
  const playedPoints = isBest ? bestPoints : Math.min(bestPoints, pointsAfter);
  const loss = bestPoints - playedPoints;

  const other = before.lines.find((line) => line.pv[0] !== move.uci);
  const alternative = other?.pv[0] ? { move: other.pv[0], points: points(other.score, move, config), score: other.score } : null;

  const offer = findOffer(move);
  const accepted = offer && acceptedLine(evidence, ply, offer, next);
  const offerKey = offer ? `${offer.piece}${offer.square}` : '';
  const isSacrifice = offer !== null && offer.isSacrifice && loss <= config.brilliantMaxLoss;

  const gift = earlier ? bestPoints - points(earlier.score, move, config) : 0;

  const verdict: MoveVerdict = {
    ply,
    move,
    kind: isBest ? 'best' : byPoints(loss, config),
    bestPoints,
    playedPoints,
    loss,
    scoreBefore: first.score,
    scoreAfter,
    bestMove: first.pv[0] ?? move.uci,
    isFirstChoice,
    isBest,
    alternative,
    isOnlyLegal: legalMoves.length === 1,
    offer,
    accepted,
    isSacrifice,
    problem: null,
    mate: null,
    gift,
  };

  if (inBook && loss < config.bookMaxLoss && !move.mate) return { ...verdict, kind: 'book' };

  const brilliant =
    isSacrifice &&
    pointsAfter >= config.brilliantMinAfter &&
    (alternative === null || alternative.points <= config.brilliantMaxAlternative) &&
    // The same piece left on the same square again is the same idea, not a new one.
    !(offer?.how === 'left' && rewarded.has(offerKey));
  if (brilliant) {
    rewarded.add(offerKey);
    return { ...verdict, kind: 'brilliant' };
  }

  const great =
    isBest &&
    alternative !== null &&
    bestPoints - alternative.points >= config.greatMinGap &&
    alternative.points <= config.greatMaxAlternative &&
    pointsAfter >= config.greatMinAfter &&
    !isRoutine(context, turnsGame(verdict, config));
  if (great) return { ...verdict, kind: 'great' };
  if (isBest) return verdict;

  const change = mateChange(first.score, scoreAfter, move.color);
  const byMate = change && { ...verdict, kind: labelByMate(change, first.score, scoreAfter, move.color, verdict.kind), mate: change };
  if (byMate && change.kind !== 'allowed') return byMate;

  const wasGiven = gift >= config.missMinGift && bestPoints >= MISS_MIN_BEST && playedPoints >= bestPoints - gift - MISS_TOLERANCE;
  if (loss >= config.missMinLoss && wasGiven) return { ...verdict, kind: 'miss' };
  // Where the points alone are as severe, they decide.
  if (byMate && byMate.kind !== verdict.kind) return byMate;

  if (loss >= config.excellent && loss < config.inaccuracy) {
    const problem = findProblem(context, offer, accepted);
    if (problem) return { ...verdict, kind: 'tricky', problem };
  }
  return verdict;
}

export interface ClassifyInput {
  line: GameLine;
  evidence: GameEvidence;
  /** Half-moves from the start that are opening theory. */
  bookPlies: number;
  config: ClassificationConfig;
}

/** Classifies every move that has evidence on both sides of it. Entry 0 is the first move. */
export function classifyGame({ line, evidence, bookPlies, config }: ClassifyInput): (MoveVerdict | null)[] {
  const rewarded = { w: new Set<string>(), b: new Set<string>() };
  let inBook = true;
  return line.moves.map((move, index) => {
    const [before, after] = [evidence.positions[index], evidence.positions[index + 1]];
    if (!before?.lines[0] || !after?.lines[0]) return null;
    const context: Context = { move, previous: line.moves[index - 1], before, after, earlier: evidence.positions[index - 1]?.lines[0], config };
    const verdict = judge(index + 1, context, evidence, line.moves[index + 1], inBook && index < bookPlies, rewarded[move.color]);
    // Theory is an unbroken line from the first move.
    inBook &&= verdict.kind === 'book';
    return verdict;
  });
}
