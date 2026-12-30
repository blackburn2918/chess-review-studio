import { capturesFor, isHanging } from '@/chess/attacks';
import { parseBoard, rankOf } from '@/chess/board';
import { opposite, positionStatus, type AppliedMove } from '@/chess/position';
import { findThreat, type Threat } from '@/chess/tactics';
import type { Score } from '@/engine/types';
import type { ClassificationConfig } from './config';
import type { AcceptedOffer, EvidenceLine, GameEvidence, GameLine, PositionEvidence } from './evidence';
import { expectedPoints, sameScore } from './expectedPoints';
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

/** Moves that anyone would find: being the only good move does not make them great. */
function isObvious({ move, previous, before, earlier }: Context): boolean {
  if (move.mate || move.promotion === 'q') return true;
  const { legalMoves, inCheck } = positionStatus(move.before);
  if (legalMoves.length <= (inCheck ? 2 : 1)) return true;

  const board = parseBoard(move.before);
  const greedy = capturesFor(board, move.color);
  const own = greedy.find((capture) => capture.from === move.from && capture.to === move.to);
  if (own && own.value >= greedy[0]!.value) {
    const isRecapture = previous?.captured !== undefined && previous.to === move.to;
    if (isRecapture || own.value >= 2) return true;
  }
  // The player had to react to something, and even the shallowest search finds the answer.
  const wasPressed = inCheck || isHanging(board, move.from) || move.enPassant === true;
  if (wasPressed && before.settledAt <= 2) return true;
  // The later moves of a mating combination: the find was the move that started it.
  return mateIn(before.lines[0]!.score, move, false) !== null && earlier !== undefined && mateIn(earlier.score, move, false) !== null;
}

const isRetreat = (move: AppliedMove) =>
  !move.captured && move.piece !== 'p' && (move.color === 'w' ? rankOf(move.to) < rankOf(move.from) : rankOf(move.to) > rankOf(move.from));

function findProblem(context: Context, offer: Offer | null, accepted: AcceptedOffer | null): Problem | null {
  const { move, previous, before, after, config } = context;
  const isRecapture = move.captured !== undefined && previous?.captured !== undefined && previous.to === move.to;
  if (isRetreat(move) || isRecapture) return null;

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

/** Longest mate whose loss counts as a missed chance even without a mistake by the opponent. */
const SHORT_MATE = 5;
/** How far below its earlier level a position may be for a move still to count as a missed chance. */
const MISS_TOLERANCE = 0.05;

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
    !isObvious(context);
  if (great) return { ...verdict, kind: 'great' };
  if (isBest) return verdict;

  if (loss >= config.missMinLoss) {
    const wasGiven = gift >= config.missMinGift && playedPoints >= bestPoints - gift - MISS_TOLERANCE;
    const wasMate = bestMate !== null && bestMate <= SHORT_MATE && playedPoints >= 0.6;
    if (wasGiven || wasMate) return { ...verdict, kind: 'miss' };
  }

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
