import { describe, expect, it } from 'vitest';
import { goCommand, parseUciLine, positionCommand } from '@/engine/uci';

describe('parseUciLine', () => {
  const info = 'info depth 12 seldepth 26 multipv 2 score cp 34 wdl 74 920 6 nodes 37630 nps 383979 hashfull 13 tbhits 0 time 98 pv g1f3 b8c6 e7e8q';

  it('reads an info line', () => {
    expect(parseUciLine(info, 'w')).toEqual({
      type: 'info',
      bound: null,
      nodes: 37630,
      nps: 383979,
      timeMs: 98,
      line: { rank: 2, depth: 12, selDepth: 26, score: { kind: 'cp', value: 34 }, pv: ['g1f3', 'b8c6', 'e7e8q'] },
    });
  });

  it("turns Black's scores around, so that every score is from White's side", () => {
    expect(parseUciLine(info, 'b')).toMatchObject({ line: { score: { kind: 'cp', value: -34 } } });
    expect(parseUciLine('info depth 5 score mate 3 pv a1a2', 'b')).toMatchObject({ line: { score: { kind: 'mate', moves: -3 } } });
    expect(parseUciLine('info depth 5 score mate -2 pv a1a2', 'b')).toMatchObject({ line: { score: { kind: 'mate', moves: 2 } } });
    expect(parseUciLine('info depth 5 score cp 0 pv a1a2', 'b')).toMatchObject({ line: { score: { kind: 'cp', value: 0 } } });
  });

  it('reads "mate 0" as a finished game that the side to move has lost', () => {
    expect(parseUciLine('info depth 0 score mate 0', 'w')).toMatchObject({ line: { score: { kind: 'over', winner: 'b' } } });
    expect(parseUciLine('info depth 0 score mate 0', 'b')).toMatchObject({ line: { score: { kind: 'over', winner: 'w' } } });
  });

  it('marks unfinished scores', () => {
    expect(parseUciLine('info depth 20 seldepth 38 multipv 1 score cp 40 upperbound nodes 12 nps 4 time 3', 'w')).toMatchObject({ bound: 'upper' });
    expect(parseUciLine('info depth 20 multipv 1 score cp 40 lowerbound nodes 12', 'w')).toMatchObject({ bound: 'lower' });
  });

  it('ignores progress lines without a score and unknown output', () => {
    expect(parseUciLine('info depth 20 currmove e2e4 currmovenumber 1', 'w')).toEqual({ type: 'other' });
    expect(parseUciLine('Stockfish 18 WASM by the Stockfish developers', 'w')).toEqual({ type: 'other' });
    expect(parseUciLine('', 'w')).toEqual({ type: 'other' });
  });

  it('reads the end of a search, options and the handshake', () => {
    expect(parseUciLine('bestmove e2e4 ponder e7e5', 'w')).toEqual({ type: 'bestmove', move: 'e2e4' });
    expect(parseUciLine('bestmove (none)', 'w')).toEqual({ type: 'bestmove', move: null });
    expect(parseUciLine('uciok', 'w')).toEqual({ type: 'uciok' });
    expect(parseUciLine('id name Stockfish 18 WASM', 'w')).toEqual({ type: 'id', field: 'name', value: 'Stockfish 18 WASM' });
    expect(parseUciLine('option name Skill Level type spin default 20 min 0 max 20', 'w')).toEqual({
      type: 'option',
      option: { name: 'Skill Level', type: 'spin', default: '20', min: 0, max: 20 },
    });
    expect(parseUciLine('info string NNUE evaluation using nn-c288c895ea92.nnue', 'w')).toEqual({
      type: 'string',
      text: 'NNUE evaluation using nn-c288c895ea92.nnue',
    });
  });
});

describe('commands', () => {
  it('sends the move history when there is one', () => {
    expect(positionCommand({ fen: 'F' })).toBe('position fen F');
    expect(positionCommand({ fen: 'F', history: { fen: 'S', moves: ['e2e4', 'e7e5'] } })).toBe('position fen S moves e2e4 e7e5');
    expect(positionCommand({ fen: 'S', history: { fen: 'S', moves: [] } })).toBe('position fen S');
  });

  it('combines limits and searches without end when there is none', () => {
    expect(goCommand({ depth: 16, nodes: 4_000_000 })).toBe('go depth 16 nodes 4000000');
    expect(goCommand({ timeMs: 250.4 })).toBe('go movetime 250');
    expect(goCommand({})).toBe('go infinite');
  });
});
