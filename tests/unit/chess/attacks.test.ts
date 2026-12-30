import { describe, expect, it } from 'vitest';
import { attackersOf, attacksFrom, capturesFor, exchangeValue, isHanging, isInCheck, xrayTargets } from '@/chess/attacks';
import { indexSquare, parseBoard, squareIndex } from '@/chess/board';
import { positionStatus, START_FEN, type Square } from '@/chess/position';

const squares = (indexes: number[]) => indexes.map(indexSquare).sort();
const see = (fen: string, from: Square, to: Square) => exchangeValue(parseBoard(fen), squareIndex(from), squareIndex(to));

describe('attack maps', () => {
  it('agree with chess.js about every legal capture and every check', () => {
    const fens = [
      START_FEN,
      'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1',
      'r4rk1/1pp1qppp/p1np1n2/2b1p1B1/2B1P1b1/P1NP1N2/1PP1QPPP/R4RK1 w - - 0 10',
      'rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8',
      '4k3/8/8/8/1b6/2N5/8/R3K2R w KQ - 0 1',
      '6k1/5ppp/8/8/4r3/8/5PPP/4R1K1 b - - 0 1',
      '3rk3/8/8/3n4/4P3/8/3R4/3K4 w - - 0 1',
    ];
    for (const fen of fens) {
      const status = positionStatus(fen);
      const expected = status.legalMoves.filter((move) => move.captured && !move.enPassant).map((move) => move.from + move.to);
      const found = capturesFor(parseBoard(fen), status.turn).map((capture) => capture.from + capture.to);
      expect(found.sort()).toEqual([...new Set(expected)].sort());
      expect(isInCheck(parseBoard(fen), status.turn)).toBe(status.inCheck);
    }
  });

  it('stop at the first piece on a line', () => {
    const board = parseBoard('4k3/8/8/4p3/8/8/4R3/4K3 w - - 0 1');
    expect(squares(attacksFrom(board, squareIndex('e2')))).toEqual(['a2', 'b2', 'c2', 'd2', 'e1', 'e3', 'e4', 'e5', 'f2', 'g2', 'h2']);
    expect(squares(attackersOf(board, squareIndex('e5'), 'w'))).toEqual(['e2']);
    expect(xrayTargets(board, squareIndex('e2')).map(({ front, behind }) => [indexSquare(front), indexSquare(behind)])).toEqual([['e5', 'e8']]);
  });
});

describe('exchange evaluation', () => {
  it.each([
    ['takes a free pawn', '4k3/8/8/4p3/8/8/4R3/4K3 w - - 0 1', 'e2', 'e5', 1],
    ['loses a rook for a defended pawn', '4k3/8/3p4/4p3/8/8/4R3/4K3 w - - 0 1', 'e2', 'e5', -4],
    ['trades equal pieces', '4k3/2p5/3n4/8/4N3/8/8/4K3 w - - 0 1', 'e4', 'd6', 0],
    ['counts the rook standing behind another rook', '4k3/8/3p4/4p3/8/8/4R3/K3R3 w - - 0 1', 'e2', 'e5', -3],
    ['wins a pawn when attackers outnumber defenders', '4k3/8/8/2p5/3p4/2P2N2/8/3RK3 w - - 0 1', 'c3', 'd4', 1],
  ] as const)('%s', (_name, fen, from, to, expected) => expect(see(fen, from, to)).toBe(expected));

  it('does not let a pinned defender recapture', () => {
    // The knight on e7 seems to defend d5, but it is pinned to its king by the rook on e1.
    expect(see('4k3/4n3/8/3r4/8/1B6/8/4RK2 w - - 0 1', 'b3', 'd5')).toBe(5);
    expect(see('4k3/4n3/8/3r4/8/1B6/8/5K2 w - - 0 1', 'b3', 'd5')).toBe(2);
  });

  it('does not let a king capture into check', () => {
    expect(see('8/8/8/3k4/3P4/8/8/3RK3 b - - 0 1', 'd5', 'd4')).toBe(1);
    expect(isHanging(parseBoard('8/8/8/3k4/3P4/8/8/3RK3 b - - 0 1'), 'd4')).toBe(false);
    expect(isHanging(parseBoard('8/8/8/3k4/3P4/8/8/4K3 b - - 0 1'), 'd4')).toBe(true);
  });
});
