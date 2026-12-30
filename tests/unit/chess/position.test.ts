import { describe, expect, it } from 'vitest';
import { applyLine, applyMove, parseFen, positionStatus, resolveMove, START_FEN } from '@/chess/position';

/** Counts leaf positions through the app's own wrappers, so a mistake in them shows up as a wrong total. */
function perft(fen: string, depth: number): number {
  if (depth === 0) return 1;
  let nodes = 0;
  for (const move of positionStatus(fen).legalMoves) nodes += perft(move.after, depth - 1);
  return nodes;
}

describe('legal move generation', () => {
  // Reference counts: https://www.chessprogramming.org/Perft_Results
  it.each([
    ['start position', START_FEN, [20, 400, 8902]],
    ['castling, pins and en passant', 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', [48, 2039]],
    ['en passant that would expose the king', '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', [14, 191, 2812]],
    ['promotions', 'r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', [6, 264, 9467]],
    ['promotion with check', 'rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', [44, 1486]],
    ['quiet middlegame', 'r4rk1/1pp1qppp/p1np1n2/2b1p1B1/2B1P1b1/P1NP1N2/1PP1QPPP/R4RK1 w - - 0 10', [46, 2079]],
  ])('%s', (_name, fen, counts) => {
    counts.forEach((expected, index) => expect(perft(fen, index + 1)).toBe(expected));
  });
});

describe('applyMove', () => {
  it('accepts squares, UCI and SAN for the same move', () => {
    const expected = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
    expect(applyMove(START_FEN, { from: 'e2', to: 'e4' })?.after).toBe(expected);
    expect(applyMove(START_FEN, 'e2e4')?.after).toBe(expected);
    expect(applyMove(START_FEN, 'e4')?.after).toBe(expected);
  });

  it('returns null for illegal and meaningless moves', () => {
    expect(applyMove(START_FEN, 'e2e5')).toBeNull();
    expect(applyMove(START_FEN, 'Ke2')).toBeNull();
    expect(applyMove(START_FEN, 'hello')).toBeNull();
    expect(applyMove(START_FEN, '')).toBeNull();
  });

  it('refuses a promotion without a chosen piece, and records the piece when it is given', () => {
    const fen = '8/P6k/8/8/8/8/8/K7 w - - 0 1';
    expect(applyMove(fen, { from: 'a7', to: 'a8' })).toBeNull();
    expect(applyMove(fen, 'a7a8n')).toMatchObject({ san: 'a8=N', promotion: 'n', uci: 'a7a8n' });
  });

  it('describes captures, en passant, castling, check and mate', () => {
    expect(applyMove('rnbqkbnr/ppp1p1pp/8/3pPp2/8/8/PPPP1PPP/RNBQKBNR w KQkq f6 0 3', 'exf6')).toMatchObject({
      captured: 'p',
      enPassant: true,
    });
    expect(applyMove('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1', 'O-O-O')).toMatchObject({ castle: 'queen', uci: 'e1c1' });
    expect(applyMove('rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq g3 0 2', 'Qh4')).toMatchObject({
      san: 'Qh4#',
      check: true,
      mate: true,
    });
  });
});

describe('applyLine', () => {
  it('stops at the first illegal move instead of throwing', () => {
    expect(applyLine(START_FEN, ['e2e4', 'e7e5', 'e4e5', 'g1f3']).map((move) => move.san)).toEqual(['e4', 'e5']);
    expect(applyLine(START_FEN, ['e2e4', 'e7e5', 'g1f3'], 2)).toHaveLength(2);
  });
});

describe('parseFen', () => {
  it('accepts a normal FEN and the short form without counters', () => {
    expect(parseFen(START_FEN)).toEqual({ ok: true, fen: START_FEN });
    expect(parseFen('  8/8/8/4k3/8/4K3/4P3/8 w - -  ')).toEqual({ ok: true, fen: '8/8/8/4k3/8/4K3/4P3/8 w - - 0 1' });
  });

  it.each([
    ['nonsense', 'not a fen'],
    ['no black king', '8/8/8/8/8/4K3/4P3/8 w - - 0 1'],
    ['two white kings', '4k3/8/8/8/8/8/8/K3K3 w - - 0 1'],
    ['a pawn on the last rank', 'P3k3/8/8/8/8/8/8/4K3 w - - 0 1'],
    ['nine squares in a rank', '4k4/8/8/8/8/8/8/4K3 w - - 0 1'],
    ['the side that just moved is in check', '4k3/8/8/8/8/8/4R3/4K3 w - - 0 1'],
  ])('rejects %s', (_name, fen) => {
    const result = parseFen(fen);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.length).toBeGreaterThan(5);
  });

  it('drops castling rights that the pieces cannot support', () => {
    expect(parseFen('4k3/8/8/8/8/8/8/4K2R w KQkq - 0 1')).toEqual({ ok: true, fen: '4k3/8/8/8/8/8/8/4K2R w K - 0 1' });
  });
});

describe('positionStatus', () => {
  it.each([
    ['checkmate', 'rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3', { kind: 'checkmate', winner: 'b' }],
    ['stalemate', '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1', { kind: 'stalemate' }],
    ['insufficient material', '8/8/4k3/8/8/3NK3/8/8 w - - 0 1', { kind: 'insufficient-material' }],
    ['fifty moves', '8/8/4k3/8/8/3RK3/8/8 w - - 100 90', { kind: 'fifty-moves' }],
  ])('recognises %s', (_name, fen, end) => expect(positionStatus(fen).end).toEqual(end));

  it('points at the king that is in check', () => {
    expect(positionStatus('4k3/8/8/8/8/8/4R3/4K3 b - - 0 1')).toMatchObject({ inCheck: true, checkedKing: 'e8', end: null });
    expect(positionStatus(START_FEN)).toMatchObject({ inCheck: false, checkedKing: null, end: null });
  });
});

describe('resolveMove', () => {
  const castling = 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1';

  it('accepts castling by dropping the king on its target or on its own rook', () => {
    expect(resolveMove(castling, 'e1', 'g1')).toEqual({ move: { from: 'e1', to: 'g1' }, promotes: false });
    expect(resolveMove(castling, 'e1', 'h1')).toEqual({ move: { from: 'e1', to: 'g1' }, promotes: false });
    expect(resolveMove(castling, 'e1', 'a1')).toEqual({ move: { from: 'e1', to: 'c1' }, promotes: false });
  });

  it('flags promotions and rejects illegal drops', () => {
    expect(resolveMove('8/P6k/8/8/8/8/8/K7 w - - 0 1', 'a7', 'a8')?.promotes).toBe(true);
    expect(resolveMove(START_FEN, 'e2', 'e5')).toBeNull();
    expect(resolveMove(START_FEN, 'e1', 'h1')).toBeNull();
  });
});
