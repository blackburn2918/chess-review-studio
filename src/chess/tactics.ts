import { attackersOf, attacksFrom, capturesFor, exchangeValue, isHanging, kingIndex, xrayTargets } from './attacks';
import { indexSquare, parseBoard, PIECE_NAME, PIECE_VALUE, rankOf, squareIndex, type BoardArray } from './board';
import { opposite, positionStatus, type AppliedMove, type Color, type PieceSymbol, type Square } from './position';

export type Motif =
  | 'fork'
  | 'pin'
  | 'skewer'
  | 'discovered-attack'
  | 'discovered-check'
  | 'double-check'
  | 'undefended-piece'
  | 'trapped-piece'
  | 'removes-defender'
  | 'back-rank'
  | 'promotion';

export interface Tactic {
  motif: Motif;
  /** Completes a sentence about the move: "forks the king and the rook". */
  text: string;
  squares: Square[];
}

const WORTH = (type: PieceSymbol) => (type === 'k' ? 100 : PIECE_VALUE[type]);
const list = (names: string[]) => (names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);
const the = (type: PieceSymbol) => `the ${PIECE_NAME[type]}`;

function names(board: BoardArray, squares: number[]): string {
  const types = squares.map((index) => board[index]!.type).sort((a, b) => WORTH(b) - WORTH(a));
  const [first, second] = types;
  if (types.length === 2 && first === second) return `two ${PIECE_NAME[first!]}s`;
  return list(types.map(the));
}

/** Enemy pieces on `targets` that the attacker really threatens: the king, dearer pieces and loose ones. */
function threatened(board: BoardArray, attacker: number, targets: number[]): number[] {
  const piece = board[attacker]!;
  return targets.filter((target) => {
    const victim = board[target];
    if (victim?.color !== opposite(piece.color)) return false;
    return victim.type === 'k' || (victim.type !== 'p' && exchangeValue(board, attacker, target) > 0);
  });
}

function findFork(board: BoardArray, move: AppliedMove): Tactic | null {
  const at = squareIndex(move.to);
  const targets = threatened(board, at, attacksFrom(board, at));
  if (targets.length < 2) return null;
  // A forking piece that can simply be taken forks nothing, unless the king has to deal with a check first.
  if (isHanging(board, move.to) && !targets.some((index) => board[index]!.type === 'k')) return null;
  return { motif: 'fork', text: `forks ${names(board, targets)}`, squares: [move.to, ...targets.map(indexSquare)] };
}

function findLineTactics(board: BoardArray, move: AppliedMove): Tactic[] {
  const at = squareIndex(move.to);
  const own = board[at]!;
  if (!'brq'.includes(own.type) || isHanging(board, move.to)) return [];
  return xrayTargets(board, at).flatMap(({ front, behind }): Tactic[] => {
    const [near, far] = [board[front]!, board[behind]!];
    if (near.color === own.color || far.color === own.color) return [];
    const squares = [move.to, indexSquare(front), indexSquare(behind)];
    if (near.type !== 'p' && near.type !== 'k' && WORTH(far.type) > WORTH(near.type) && WORTH(far.type) > WORTH(own.type)) {
      return [{ motif: 'pin', text: `pins ${the(near.type)} to ${the(far.type)}`, squares }];
    }
    const frontMustMove = near.type === 'k' || WORTH(near.type) > WORTH(own.type);
    if (frontMustMove && far.type !== 'p' && WORTH(near.type) > WORTH(far.type) && (WORTH(far.type) > WORTH(own.type) || isLoose(board, behind))) {
      return [{ motif: 'skewer', text: `skewers ${the(near.type)} and ${the(far.type)}`, squares }];
    }
    return [];
  });
}

const isLoose = (board: BoardArray, index: number) => attackersOf(board, index, board[index]!.color).length === 0;

/** Lines that open because the moving piece left its square. */
function findDiscoveries(before: BoardArray, after: BoardArray, move: AppliedMove): Tactic[] {
  const enemy = opposite(move.color);
  const king = kingIndex(after, enemy);
  const found: Tactic[] = [];
  const movedChecks = king >= 0 && attackersOf(after, king, move.color).includes(squareIndex(move.to));
  after.forEach((piece, index) => {
    if (piece?.color !== move.color || !'brq'.includes(piece.type) || indexSquare(index) === move.to) return;
    const already = new Set(attacksFrom(before, index));
    for (const target of threatened(after, index, attacksFrom(after, index))) {
      if (already.has(target) && before[target]) continue;
      const squares = [indexSquare(index), indexSquare(target)];
      const victim = after[target]!;
      if (victim.type !== 'k') found.push({ motif: 'discovered-attack', text: `opens a line for the ${PIECE_NAME[piece.type]} against ${the(victim.type)}`, squares });
      else if (movedChecks) found.push({ motif: 'double-check', text: 'gives double check', squares: [...squares, move.to] });
      else found.push({ motif: 'discovered-check', text: `discovers a check from the ${PIECE_NAME[piece.type]}`, squares });
    }
  });
  return found;
}

/** An attacked piece that loses material wherever it goes. */
function findTrapped(board: BoardArray, move: AppliedMove, fenAfter: string): Tactic | null {
  const at = squareIndex(move.to);
  const status = positionStatus(fenAfter);
  if (status.inCheck) return null;
  for (const target of threatened(board, at, attacksFrom(board, at))) {
    const victim = board[target]!;
    if (PIECE_VALUE[victim.type] < 3) continue;
    const square = indexSquare(target);
    const escapes = status.legalMoves.filter((reply) => reply.from === square);
    const escapesSafely = escapes.some((reply) => (reply.captured ? PIECE_VALUE[reply.captured] : 0) >= PIECE_VALUE[victim.type] - 1 || !isHanging(parseBoard(reply.after), reply.to));
    if (escapesSafely) continue;
    // Capturing the attacker or blocking also saves the piece.
    const rescued = status.legalMoves.some((reply) => reply.from !== square && !isHanging(parseBoard(reply.after), square));
    if (!rescued) return { motif: 'trapped-piece', text: `traps ${the(victim.type)} on ${square}`, squares: [move.to, square] };
  }
  return null;
}

function findBackRank(move: AppliedMove, line: readonly AppliedMove[]): Tactic | null {
  const mate = [move, ...line].find((entry) => entry.mate && entry.color === move.color);
  if (!mate || (mate.piece !== 'r' && mate.piece !== 'q' && !mate.promotion)) return null;
  const board = parseBoard(mate.after);
  const enemy = opposite(move.color);
  const home = enemy === 'w' ? 0 : 7;
  const king = indexSquare(kingIndex(board, enemy));
  if (rankOf(king) !== home || rankOf(mate.to) !== home) return null;
  const forward = attacksFrom(board, squareIndex(king)).filter((index) => rankOf(indexSquare(index)) !== home);
  const boxedIn = forward.every((index) => board[index]?.color === enemy);
  return boxedIn ? { motif: 'back-rank', text: 'uses the weak back rank', squares: [mate.to, king] } : null;
}

/** A capture that takes away the protection of the piece that falls next. */
function findRemovedDefender(before: BoardArray, move: AppliedMove, line: readonly AppliedMove[]): Tactic | null {
  const next = line[1];
  if (!move.captured || !next?.captured || next.color !== move.color || next.captured === 'p') return null;
  const defended = attackersOf(before, squareIndex(next.to), opposite(move.color));
  if (next.to === move.to || !defended.includes(squareIndex(move.to))) return null;
  return { motif: 'removes-defender', text: `removes the defender of ${the(next.captured)} on ${next.to}`, squares: [move.to, next.to] };
}

/**
 * Names the tactical ideas behind a strong move. `line` is the engine's continuation after it. Only call it
 * for moves that the engine considers good: a fork in a bad line is not a tactic.
 */
export function findTactics(move: AppliedMove, line: readonly AppliedMove[] = []): Tactic[] {
  const before = parseBoard(move.before);
  const after = parseBoard(move.after);
  const found: (Tactic | null)[] = [];

  found.push(findBackRank(move, line));
  if (move.promotion || line.some((entry) => entry.color === move.color && entry.promotion)) {
    found.push({ motif: 'promotion', text: move.promotion ? `promotes to a ${PIECE_NAME[move.promotion]}` : 'clears the way for a pawn to promote', squares: [move.to] });
  }
  if (!move.mate) {
    found.push(...findDiscoveries(before, after, move));
    found.push(findFork(after, move));
    found.push(...findLineTactics(after, move));
    found.push(findTrapped(after, move, move.after));
    found.push(findRemovedDefender(before, move, line));
  }
  if (move.captured && move.captured !== 'p' && !move.enPassant && isLoose(before, squareIndex(move.to))) {
    found.push({ motif: 'undefended-piece', text: `takes an undefended ${PIECE_NAME[move.captured]}`, squares: [move.to] });
  }
  return found.filter((entry) => entry !== null);
}

export type Threat = { kind: 'mate'; move: AppliedMove } | { kind: 'fork' | 'capture'; value: number; squares: Square[] };

/**
 * What a move threatens to do next if the opponent does nothing. Checks are left out: they have to be
 * answered, so there is no "next" to threaten with.
 */
export function findThreat(move: AppliedMove): Threat | null {
  if (move.check) return null;
  const fields = move.after.split(' ');
  fields[1] = move.color;
  fields[3] = '-';
  const mate = positionStatus(fields.join(' ')).legalMoves.find((next) => next.mate);
  if (mate) return { kind: 'mate', move: mate };

  const before = capturesFor(parseBoard(move.before), move.color);
  const worthBefore = (to: Square) => before.find((capture) => capture.to === to)?.value ?? 0;
  const targets = new Map<Square, number>();
  for (const capture of capturesFor(parseBoard(move.after), move.color)) {
    if (capture.value >= 2 && capture.value > worthBefore(capture.to) + 1 && !targets.has(capture.to)) targets.set(capture.to, capture.value);
  }
  if (targets.size === 0) return null;
  return { kind: targets.size > 1 ? 'fork' : 'capture', value: Math.max(...targets.values()), squares: [...targets.keys()] };
}

/* -------------------------------------------------------------- material */

export interface MaterialOutcome {
  /** Pawns' worth won by `side`. Negative when it loses material. */
  value: number;
  /** What each side has taken, after equal pieces cancel out. */
  won: PieceSymbol[];
  lost: PieceSymbol[];
  /** Number of moves in the line after which things are settled. */
  plies: number;
}

const ORDER: PieceSymbol[] = ['q', 'r', 'b', 'n', 'p'];

/** Leaves out pieces of the same type that both sides have lost, and sorts the rest by value. */
export function netMaterial(won: readonly PieceSymbol[], lost: readonly PieceSymbol[]): Pick<MaterialOutcome, 'won' | 'lost'> {
  const [gains, losses] = [[...won], [...lost]];
  for (const type of ORDER) {
    while (gains.includes(type) && losses.includes(type)) {
      gains.splice(gains.indexOf(type), 1);
      losses.splice(losses.indexOf(type), 1);
    }
  }
  const byValue = (a: PieceSymbol, b: PieceSymbol) => ORDER.indexOf(a) - ORDER.indexOf(b);
  return { won: gains.sort(byValue), lost: losses.sort(byValue) };
}

/** What a line does to the material balance, judged at a moment when no exchange is half finished. */
export function materialOutcome(moves: readonly AppliedMove[], side: Color, limit = 12): MaterialOutcome {
  let end = Math.min(moves.length, limit);
  while (end > 0) {
    const last = moves[end - 1]!;
    const next = moves[end];
    const unfinished = last.captured && attackersOf(parseBoard(last.after), squareIndex(last.to), opposite(last.color)).length > 0;
    if (!last.mate && (next?.captured || (unfinished && !next))) end--;
    else break;
  }
  const won: PieceSymbol[] = [];
  const lost: PieceSymbol[] = [];
  for (const move of moves.slice(0, end)) {
    const [gains, losses] = move.color === side ? [won, lost] : [lost, won];
    if (move.captured) gains.push(move.captured);
    if (move.promotion) {
      gains.push(move.promotion);
      losses.push('p');
    }
  }
  const total = (pieces: PieceSymbol[]) => pieces.reduce((sum, type) => sum + PIECE_VALUE[type], 0);
  return { value: total(won) - total(lost), ...netMaterial(won, lost), plies: end };
}

const COUNT = ['', 'a', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'];

function describePieces(pieces: readonly PieceSymbol[]): string {
  // Bishop and knight count the same, so "a piece" would be vaguer without being shorter.
  return list(
    ORDER.flatMap((type) => {
      const count = pieces.filter((piece) => piece === type).length;
      return count === 0 ? [] : [`${COUNT[count] ?? count} ${PIECE_NAME[type]}${count > 1 ? 's' : ''}`];
    }),
  );
}

/** "a knight", "the exchange", "a queen for a rook". Empty when nothing changes hands. */
export function describeMaterial({ won, lost }: Pick<MaterialOutcome, 'won' | 'lost'>): string {
  if (won.length === 0) return '';
  const [prize, price] = [won.join(''), lost.join('')];
  if (prize === 'r' && (price === 'b' || price === 'n')) return 'the exchange';
  if (prize === 'rp' && (price === 'b' || price === 'n')) return 'the exchange and a pawn';
  return lost.length > 0 ? `${describePieces(won)} for ${describePieces(lost)}` : describePieces(won);
}
