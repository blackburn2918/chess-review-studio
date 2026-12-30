import { Chess, DEFAULT_POSITION, SQUARES, validateFen, type Color, type Move, type PieceSymbol, type Square } from 'chess.js';

export type { Color, PieceSymbol, Square };
export { SQUARES };

export const START_FEN = DEFAULT_POSITION;

export interface Piece {
  color: Color;
  type: PieceSymbol;
}

/** A move that chess.js has accepted as legal, with the position on both sides of it. */
export interface AppliedMove {
  san: string;
  uci: string;
  from: Square;
  to: Square;
  color: Color;
  piece: PieceSymbol;
  captured?: PieceSymbol;
  promotion?: PieceSymbol;
  castle?: 'king' | 'queen';
  enPassant?: boolean;
  check: boolean;
  mate: boolean;
  before: string;
  after: string;
}

export interface MoveRequest {
  from: Square;
  to: Square;
  promotion?: PieceSymbol;
}

export type GameEnd =
  | { kind: 'checkmate'; winner: Color }
  | { kind: 'stalemate' }
  | { kind: 'insufficient-material' }
  | { kind: 'fifty-moves' }
  | { kind: 'threefold-repetition' };

export interface PositionStatus {
  turn: Color;
  inCheck: boolean;
  /** Square of the king that is in check. */
  checkedKing: Square | null;
  /** How the game ended here, judged from this position alone (repetition needs the move history). */
  end: GameEnd | null;
  legalMoves: AppliedMove[];
}

export const opposite = (color: Color): Color => (color === 'w' ? 'b' : 'w');

export const isSquare = (text: string): text is Square => /^[a-h][1-8]$/.test(text);

const CASTLING_HOMES: Record<string, [king: Square, rook: Square, color: Color]> = {
  K: ['e1', 'h1', 'w'],
  Q: ['e1', 'a1', 'w'],
  k: ['e8', 'h8', 'b'],
  q: ['e8', 'a8', 'b'],
};

/** Keeps only the castling rights whose king and rook are still at home. chess.js accepts the others unchecked. */
function possibleCastling(placement: string, rights: string): string {
  const board = new Chess(`${placement} w - - 0 1`, { skipValidation: true });
  const holds = (square: Square, type: PieceSymbol, color: Color) => {
    const piece = board.get(square);
    return piece?.type === type && piece.color === color;
  };
  const kept = [...rights].filter((right) => {
    const home = CASTLING_HOMES[right];
    return home !== undefined && holds(home[0], 'k', home[2]) && holds(home[1], 'r', home[2]);
  });
  return kept.join('') || '-';
}

export type FenResult = { ok: true; fen: string } | { ok: false; error: string };

/**
 * Checks a FEN more strictly than chess.js does on its own. Accepts the four-field form without move counters.
 * Returns the normalised FEN, with castling rights that the piece placement cannot support removed.
 */
export function parseFen(text: string): FenResult {
  const fields = text.trim().split(/\s+/);
  if (fields.length === 4) fields.push('0', '1');
  const candidate = fields.join(' ');

  const basic = validateFen(candidate);
  if (basic.ok) fields[2] = possibleCastling(fields[0]!, fields[2]!);
  if (!basic.ok) return { ok: false, error: (basic.error ?? 'Invalid FEN').replace(/^Invalid FEN: /, '') };

  let chess: Chess;
  try {
    chess = new Chess(fields.join(' '));
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'Invalid FEN' };
  }

  for (const color of ['w', 'b'] as const) {
    const count = (type: PieceSymbol) => chess.findPiece({ type, color }).length;
    const pawns = count('p');
    const extra = Math.max(0, count('q') - 1) + (['r', 'b', 'n'] as const).reduce((sum, type) => sum + Math.max(0, count(type) - 2), 0);
    if (pawns + extra > 8) return { ok: false, error: `${color === 'w' ? 'White' : 'Black'} has more pieces than a game allows` };
  }

  const waiting = opposite(chess.turn());
  const king = chess.findPiece({ type: 'k', color: waiting })[0];
  if (king && chess.isAttacked(king, chess.turn())) {
    return { ok: false, error: `${waiting === 'w' ? 'White' : 'Black'} is in check, but it is the other side's turn` };
  }
  return { ok: true, fen: chess.fen() };
}

function toAppliedMove(move: Move): AppliedMove {
  const applied: AppliedMove = {
    san: move.san,
    uci: move.from + move.to + (move.promotion ?? ''),
    from: move.from,
    to: move.to,
    color: move.color,
    piece: move.piece,
    check: /[+#]$/.test(move.san),
    mate: move.san.endsWith('#'),
    before: move.before,
    after: move.after,
  };
  if (move.captured) applied.captured = move.captured;
  if (move.promotion) applied.promotion = move.promotion;
  if (move.isKingsideCastle()) applied.castle = 'king';
  if (move.isQueensideCastle()) applied.castle = 'queen';
  if (move.isEnPassant()) applied.enPassant = true;
  return applied;
}

const UCI_PATTERN = /^([a-h][1-8])([a-h][1-8])([qrbn])?$/;

export function parseUci(uci: string): MoveRequest | null {
  const match = UCI_PATTERN.exec(uci);
  if (!match) return null;
  const request: MoveRequest = { from: match[1] as Square, to: match[2] as Square };
  if (match[3]) request.promotion = match[3] as PieceSymbol;
  return request;
}

/** Plays a move given as squares, UCI ("e7e8q") or SAN ("exd8=N+"). Returns null when the move is not legal. */
export function applyMove(fen: string, move: MoveRequest | string): AppliedMove | null {
  const request = typeof move === 'string' ? (parseUci(move) ?? move) : move;
  try {
    return toAppliedMove(new Chess(fen).move(request));
  } catch {
    return null;
  }
}

/** Plays a whole line on one board, which is much faster than setting up a new board for every move. */
export class LinePlayer {
  private readonly chess: Chess;

  constructor(fen: string) {
    this.chess = new Chess(fen);
  }

  /** Returns null, and leaves the position alone, when the move is not legal. */
  play(move: MoveRequest | string): AppliedMove | null {
    const request = typeof move === 'string' ? (parseUci(move) ?? move) : move;
    try {
      return toAppliedMove(this.chess.move(request));
    } catch {
      return null;
    }
  }
}

/** Plays UCI moves one after another and stops at the first one that is not legal. */
export function applyLine(fen: string, uciMoves: readonly string[], limit = Infinity): AppliedMove[] {
  const player = new LinePlayer(fen);
  const line: AppliedMove[] = [];
  for (const uci of uciMoves) {
    if (line.length >= limit) break;
    const move = player.play(uci);
    if (!move) break;
    line.push(move);
  }
  return line;
}

function detectEnd(chess: Chess): GameEnd | null {
  if (chess.isCheckmate()) return { kind: 'checkmate', winner: opposite(chess.turn()) };
  if (chess.isStalemate()) return { kind: 'stalemate' };
  if (chess.isInsufficientMaterial()) return { kind: 'insufficient-material' };
  if (chess.isDrawByFiftyMoves()) return { kind: 'fifty-moves' };
  return null;
}

const statusCache = new Map<string, PositionStatus>();
const STATUS_CACHE_LIMIT = 600;

/** Everything the board and the engine need to know about a position. Results are cached by FEN. */
export function positionStatus(fen: string): PositionStatus {
  const cached = statusCache.get(fen);
  if (cached) return cached;

  const chess = new Chess(fen);
  const turn = chess.turn();
  const inCheck = chess.inCheck();
  const status: PositionStatus = {
    turn,
    inCheck,
    checkedKing: inCheck ? (chess.findPiece({ type: 'k', color: turn })[0] ?? null) : null,
    end: detectEnd(chess),
    legalMoves: chess.moves({ verbose: true }).map(toAppliedMove),
  };

  if (statusCache.size >= STATUS_CACHE_LIMIT) statusCache.delete(statusCache.keys().next().value!);
  statusCache.set(fen, status);
  return status;
}

/** The part of a FEN that decides whether two positions count as the same one (no move counters). */
export const positionKey = (fen: string): string => fen.split(' ', 4).join(' ');

/**
 * Turns a drop or a second click on the board into a legal move. Dropping the king on its own rook castles.
 * `promotes` means a promotion piece still has to be chosen.
 */
export function resolveMove(fen: string, from: Square, to: Square): { move: MoveRequest; promotes: boolean } | null {
  const { legalMoves } = positionStatus(fen);
  const direct = legalMoves.find((move) => move.from === from && move.to === to);
  if (direct) return { move: { from, to }, promotes: direct.promotion !== undefined };

  const rookFile = to[0];
  const castle = legalMoves.find(
    (move) => move.from === from && move.castle === (rookFile === 'h' ? 'king' : 'queen') && to[1] === from[1],
  );
  if (castle && (rookFile === 'h' || rookFile === 'a')) return { move: { from, to: castle.to }, promotes: false };
  return null;
}

export const moveNumber = (fen: string): number => Number(fen.split(' ')[5] ?? 1);
export const sideToMove = (fen: string): Color => (fen.split(' ')[1] === 'b' ? 'b' : 'w');
