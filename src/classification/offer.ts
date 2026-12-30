import { capturesFor, type Capture } from '@/chess/attacks';
import { parseBoard, PIECE_VALUE } from '@/chess/board';
import { applyLine, applyMove, opposite, positionStatus, type AppliedMove, type PieceSymbol, type Square } from '@/chess/position';
import { findThreat } from '@/chess/tactics';
import type { AcceptedOffer, GameEvidence } from './evidence';

/** Something the opponent can take after a move. */
export interface Offer {
  /** Pawns' worth given up if it is taken, after what the move itself captured. At least 1. */
  value: number;
  piece: PieceSymbol;
  square: Square;
  /** The most profitable capture for the opponent, in UCI. */
  acceptance: string;
  /** `moved`: the piece that just moved is on offer. `left`: another piece can be taken. */
  how: 'moved' | 'left';
  /**
   * A piece for clearly less than it is worth: for pawns only, or at a loss of two pawns or more. An offer
   * that could not have been avoided is no sacrifice, because one of two attacked pieces is always lost.
   */
  isSacrifice: boolean;
}

/** What the move itself wins on the spot. */
const taken = (move: AppliedMove): number =>
  (move.captured ? PIECE_VALUE[move.captured] : 0) + (move.promotion ? PIECE_VALUE[move.promotion] - PIECE_VALUE.p : 0);

const repliesTo = (move: AppliedMove): Capture[] => capturesFor(parseBoard(move.after), opposite(move.color));

/** A piece is given for pawns when nothing but pawns comes back, in the exchange or with the move itself. */
function isPieceForLess(move: AppliedMove, capture: Capture): boolean {
  if (capture.victim === 'p') return false;
  const value = capture.value - taken(move);
  const comesBack = [...capture.taken.filter((_, index) => index % 2 === 1), ...(move.captured ? [move.captured] : [])];
  return value >= 2 || (value >= 1 && comesBack.every((type) => type === 'p'));
}

/** With this few answers to a check, a player takes what there is. */
const HARDLY_A_CHOICE = 5;

/** Whether the player had a real choice, and another legal move would have kept (nearly) everything. */
function wasAvoidable(move: AppliedMove, value: number): boolean {
  const { inCheck, legalMoves } = positionStatus(move.before);
  if (inCheck && legalMoves.length <= HARDLY_A_CHOICE) return false;
  return legalMoves.some((other) => {
    if (other.uci === move.uci) return false;
    const worst = repliesTo(other).find((capture) => capture.victim !== 'p')?.value ?? 0;
    return worst - taken(other) <= Math.max(0, value - 2);
  });
}

function searchOffer(move: AppliedMove): Offer | null {
  if (move.mate) return null;
  const captures = repliesTo(move);
  const build = (capture: Capture, isSacrifice: boolean): Offer => ({
    value: capture.value - taken(move),
    piece: capture.victim,
    square: capture.to,
    acceptance: capture.from + capture.to + (capture.attacker === 'p' && /[18]$/.test(capture.to) ? 'q' : ''),
    how: capture.to === move.to ? 'moved' : 'left',
    isSacrifice,
  });
  const given = captures.find((capture) => isPieceForLess(move, capture));
  if (given && wasAvoidable(move, given.value - taken(move))) return build(given, true);
  const best = captures[0];
  return best && best.value - taken(move) >= 1 ? build(best, false) : null;
}

const offers = new Map<string, Offer | null>();
const CACHE_LIMIT = 5000;

/**
 * What a move leaves to be taken, or null. It depends on nothing but the move and its position, and a running
 * review asks for it several times per second, so the answers are kept.
 */
export function findOffer(move: AppliedMove): Offer | null {
  const key = `${move.before}|${move.uci}`;
  const known = offers.get(key);
  if (known !== undefined) return known;
  if (offers.size >= CACHE_LIMIT) offers.clear();
  const found = searchOffer(move);
  offers.set(key, found);
  return found;
}

/** The engine's view of what follows when the offer is taken, if it is known already. */
export function acceptedLine(evidence: GameEvidence, ply: number, offer: Offer, played: AppliedMove | undefined): AcceptedOffer | null {
  const stored = evidence.accepted[ply];
  if (stored?.move === offer.acceptance) return stored;
  const position = evidence.positions[ply];
  // If it was taken in the game, the next position has its own full analysis.
  const next = played?.uci === offer.acceptance ? evidence.positions[ply + 1] : null;
  if (next?.lines[0]) return { move: offer.acceptance, line: next.lines[0], depth: next.depth };
  const listed = position?.lines.find((line) => line.pv[0] === offer.acceptance && line.pv.length > 3);
  return listed && position ? { move: offer.acceptance, line: { score: listed.score, pv: listed.pv.slice(1) }, depth: position.depth } : null;
}

/**
 * Whether taking the offer walks into something hidden. If the punishment was already there for everyone to
 * see, such as an attacked queen or a mate in one, the opponent has every reason to deal with that first.
 */
export function isTempting(move: AppliedMove, offer: Offer, accepted: AcceptedOffer): boolean {
  if (findThreat(move)?.kind === 'mate') return false;
  const capture = applyMove(move.after, offer.acceptance);
  const [answer] = capture ? applyLine(capture.after, accepted.line.pv, 1) : [];
  if (!answer) return true;
  const visible = capturesFor(parseBoard(move.after), move.color).find((entry) => entry.from === answer.from && entry.to === answer.to);
  return !visible || visible.value < 2;
}
