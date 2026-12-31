// @vitest-environment happy-dom
import 'fake-indexeddb/auto';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyLine, START_FEN } from '@/chess/position';
import type { LiveState } from '@/engine/live';
import { AnalysisProvider } from '@/state/analysis';
import { useGame } from '@/state/game';
import { analyseLive, stopLive, useDownload, useLive } from '@/state/live';
import { DEFAULT_SETTINGS } from '@/state/settings';
import { EngineLines } from '@/ui/analysis/EngineLines';

// The panel is tested without an engine: only what it asks for and what it shows.
vi.mock('@/state/live', async (load) => ({ ...(await load<typeof import('@/state/live')>()), analyseLive: vi.fn(), stopLive: vi.fn() }));

const show = () => render(<AnalysisProvider><EngineLines /></AnalysisProvider>);
const engineSays = (state: Partial<LiveState>) => act(() => useLive.setState({ fen: START_FEN, progress: { lines: [{ rank: 1, depth: 20, selDepth: 30, score: { kind: 'cp', value: 31 }, pv: ['e2e4', 'e7e5'] }], depth: 20, nodes: 5e8, nps: 6e6, timeMs: 6e4 }, ...state }));

beforeEach(() => {
  vi.useFakeTimers();
  useGame.getState().newGame();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe('engine panel', () => {
  it('asks for the position on the board, with the live settings', () => {
    show();
    act(() => vi.advanceTimersByTime(200));
    expect(analyseLive).toHaveBeenCalledExactlyOnceWith(DEFAULT_SETTINGS.engine, DEFAULT_SETTINGS.live, { fen: START_FEN, history: { fen: START_FEN, moves: [] } });
  });

  it('stops the engine when the page is left', () => {
    const { unmount } = show();
    act(() => vi.advanceTimersByTime(200));
    vi.mocked(stopLive).mockClear();
    unmount();
    expect(stopLive).toHaveBeenCalled();
  });

  it('says when the time limit has ended a search, and only for that position', () => {
    show();
    engineSays({ status: 'thinking', cutShort: false });
    expect(screen.getByRole('heading').textContent).toBe('Stockfish 18 depth 20 of 24 · 6.0M nodes/s');
    engineSays({ status: 'done', cutShort: true });
    expect(screen.getByRole('heading').textContent).toBe('Stockfish 18 depth 20 of 24 · stopped after 60 s');
    engineSays({ status: 'done', cutShort: true, fen: applyLine(START_FEN, ['e2e4'])[0]!.after });
    expect(screen.getByRole('heading').textContent).not.toContain('stopped');
  });

  it('says how much of the engine has arrived, because on a website that can take a while', () => {
    show();
    engineSays({ status: 'starting', progress: null, cutShort: false });
    expect(screen.getByRole('heading').textContent).toBe('Stockfish 18 loading the engine');
    act(() => useDownload.setState({ download: { received: 34.4e6, total: 113e6 } }));
    expect(screen.getByRole('heading').textContent).toBe('Stockfish 18 loading the engine, 34 of 113 MB');
    act(() => useDownload.setState({ download: { received: 34.4e6, total: null } }));
    expect(screen.getByRole('heading').textContent).toBe('Stockfish 18 loading the engine, 34 MB');
    act(() => useDownload.setState({ download: null }));
    expect(screen.getByRole('heading').textContent).toBe('Stockfish 18 loading the engine');
  });
});
