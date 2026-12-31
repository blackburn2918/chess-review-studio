import { create } from 'zustand';
import { writePgn, type GameResult, type Headers } from '@/chess/pgn';
import { applyLine, applyMove, START_FEN, type Color, type MoveRequest } from '@/chess/position';
import {
  addMove,
  annotate,
  createTree,
  deleteFrom,
  endAt,
  gameNodes,
  isInGame,
  nodeOf,
  pathTo,
  promoteLine,
  resultOf,
  type GameTree,
  type Marker,
  type NodeId,
} from '@/chess/tree';
import { sidesOf } from '@/library/insights';
import type { GameLine } from '@/classification/evidence';
import { levelOf } from '@/classification/level';
import { fingerprintOf, lineOfTree, readRecord } from '@/library/record';
import type { GameRecord, GameSite } from '@/library/types';
import { library, useLibrary } from './library';
import { refreshFigures } from './reviews';
import { useSettings } from './settings';

/** Why the position on the board changed last. The interface uses it to choose sounds and effects. */
export type Arrival = 'load' | 'played' | 'forward' | 'back' | 'jump';

/** Everything about the open game except its moves. */
export interface GameInfo {
  /** The library entry behind the board, or null for a board that has not been saved. */
  recordId: string | null;
  headers: Headers;
  result: GameResult;
  site: GameSite;
  url?: string;
}

export interface GameStore {
  info: GameInfo;
  tree: GameTree;
  currentId: NodeId;
  orientation: Color;
  arrival: Arrival;
  /** Goes up on every position change, so that repeated visits to the same move can be told apart. */
  visit: number;

  openRecord: (record: GameRecord, options?: { ply?: number }) => void;
  newGame: (fen?: string) => void;
  setInfo: (change: Partial<Pick<GameInfo, 'headers' | 'result'>>) => void;
  play: (move: MoveRequest | string) => boolean;
  /** Adds a whole line after a node and goes to its last move. */
  playLine: (from: NodeId, uciMoves: readonly string[]) => void;
  goTo: (id: NodeId, arrival?: Arrival) => void;
  goToPly: (ply: number) => void;
  forward: () => void;
  back: () => void;
  first: () => void;
  last: () => void;
  /** Leaves a side line and returns to the game. */
  backToGame: () => void;
  flip: () => void;
  deleteLine: (id: NodeId) => void;
  promote: (id: NodeId) => void;
  setMarkers: (markers: Marker[]) => void;
}

const unsaved = (): GameInfo => ({ recordId: null, headers: {}, result: '*', site: 'manual' });

export const useGame = create<GameStore>()((set, get) => {
  const visit = (currentId: NodeId, arrival: Arrival) => {
    if (currentId !== get().currentId) set((state) => ({ currentId, arrival, visit: state.visit + 1 }));
  };

  return {
    info: unsaved(),
    tree: createTree(START_FEN),
    currentId: 'n0',
    orientation: 'w',
    arrival: 'load',
    visit: 0,

    openRecord: (record, { ply } = {}) => {
      const { tree, headers, result } = readRecord(record);
      const sides = sidesOf(record, useSettings.getState().names.length > 0 ? useSettings.getState().names : ['']);
      const nodes = gameNodes(tree);
      set((state) => ({
        info: { recordId: record.id, headers, result, site: record.site, ...(record.url ? { url: record.url } : {}) },
        tree,
        currentId: nodes[Math.min(ply ?? 0, nodes.length - 1)]!.id,
        // Players like to see the board from their own side.
        orientation: sides.length === 1 ? sides[0]! : 'w',
        arrival: 'load',
        visit: state.visit + 1,
      }));
      void useLibrary.getState().update(record.id, { openedAt: Date.now() });
    },

    newGame: (fen = START_FEN) =>
      set((state) => ({ info: unsaved(), tree: createTree(fen), currentId: 'n0', orientation: 'w', arrival: 'load', visit: state.visit + 1 })),

    setInfo: (change) => set((state) => ({ info: { ...state.info, ...change } })),

    play: (request) => {
      const { tree, currentId, info } = get();
      const move = applyMove(nodeOf(tree, currentId).fen, request);
      if (!move) return false;
      const next = addMove(tree, currentId, move);
      // A game entered by hand ends itself when the position is decided.
      const finished = info.site === 'manual' && isInGame(next.tree, next.id) ? resultOf(endAt(next.tree, next.id)) : '*';
      set((state) => ({
        tree: next.tree,
        currentId: next.id,
        arrival: 'played',
        visit: state.visit + 1,
        ...(finished !== '*' && info.result === '*' ? { info: { ...info, result: finished } } : {}),
      }));
      return true;
    },

    playLine: (from, uciMoves) => {
      let { tree } = get();
      let id = from;
      for (const move of applyLine(nodeOf(tree, from).fen, uciMoves)) ({ tree, id } = addMove(tree, id, move));
      set((state) => ({ tree, currentId: id, arrival: 'jump', visit: state.visit + 1 }));
    },

    goTo: (id, arrival) => {
      const { tree, currentId } = get();
      if (!tree.nodes[id]) return;
      const natural = nodeOf(tree, id).parent === currentId ? 'forward' : nodeOf(tree, currentId).parent === id ? 'back' : 'jump';
      visit(id, arrival ?? natural);
    },
    goToPly: (ply) => {
      const nodes = gameNodes(get().tree);
      const node = nodes[Math.max(0, Math.min(ply, nodes.length - 1))];
      if (node) get().goTo(node.id);
    },
    forward: () => {
      const next = nodeOf(get().tree, get().currentId).children[0];
      if (next) visit(next, 'forward');
    },
    back: () => {
      const { parent } = nodeOf(get().tree, get().currentId);
      if (parent) visit(parent, 'back');
    },
    first: () => visit(get().tree.rootId, 'jump'),
    last: () => {
      const { tree, currentId } = get();
      let id = currentId;
      for (let next = nodeOf(tree, id).children[0]; next; next = nodeOf(tree, id).children[0]) id = next;
      visit(id, 'jump');
    },
    backToGame: () => {
      const { tree, currentId } = get();
      const inGame = pathTo(tree, currentId).filter((node) => isInGame(tree, node.id));
      visit(inGame.at(-1)!.id, 'jump');
    },
    flip: () => set((state) => ({ orientation: state.orientation === 'w' ? 'b' : 'w' })),

    deleteLine: (id) => {
      const { tree, currentId } = get();
      const { parent } = nodeOf(tree, id);
      if (parent === null) return;
      const leavesCurrent = pathTo(tree, currentId).some((node) => node.id === id);
      set((state) => ({
        tree: deleteFrom(tree, id),
        ...(leavesCurrent ? { currentId: parent, arrival: 'jump' as const, visit: state.visit + 1 } : {}),
      }));
    },
    promote: (id) => set((state) => ({ tree: promoteLine(state.tree, id) })),
    setMarkers: (markers) => set((state) => ({ tree: annotate(state.tree, state.currentId, { markers: markers.length > 0 ? markers : undefined }) })),
  };
});

export const currentNode = (state: GameStore) => nodeOf(state.tree, state.currentId);

/** Makes sure that the open board is in the library, with its latest changes, and returns its id there. */
export async function saveToLibrary(): Promise<string> {
  const { info, tree } = useGame.getState();
  if (info.recordId) {
    await flushAutosave();
    return info.recordId;
  }
  const today = new Date();
  const date = `${today.getFullYear()}.${String(today.getMonth() + 1).padStart(2, '0')}.${String(today.getDate()).padStart(2, '0')}`;
  const headers = { ...info.headers, Date: info.headers.Date ?? date };
  const [entry] = await useLibrary.getState().add([{ game: { headers, tree, result: info.result, problems: [] }, site: 'manual' }]);
  if (!entry) throw new Error('The game could not be saved.');
  useGame.setState((state) => ({ info: { ...state.info, headers, recordId: entry.record.id } }));
  return entry.record.id;
}

const SAVE_DELAY_MS = 700;
type Saved = Pick<GameStore, 'info' | 'tree'>;

/** The change that is waiting to be saved. It belongs to one game, whatever is open by then. */
let waiting: { state: Saved; timer: ReturnType<typeof setTimeout> } | null = null;

async function writeBack({ info, tree }: Saved): Promise<void> {
  if (!info.recordId) return;
  const stored = await library.get(info.recordId);
  if (!stored) return;
  const moves = (line: GameLine) => line.moves.map((move) => move.uci).join(' ');
  const line = lineOfTree(tree);
  const changed = moves(line) !== moves(lineOfTree(readRecord(stored).tree));
  await useLibrary.getState().update(info.recordId, {
    headers: info.headers,
    result: info.result,
    pgn: writePgn(info.headers, tree, info.result),
    plies: line.moves.length,
    fingerprint: fingerprintOf(info.headers, line),
    // The old figures described other moves.
    ...(changed ? { review: null } : {}),
  });
  // The labels depend on the ratings, and the figures count the labels.
  if (!changed && stored.review && levelOf(stored.headers) !== levelOf(info.headers)) {
    await refreshFigures({ ...stored, headers: info.headers });
  }
}

/** Saves a waiting change now instead of a moment later. */
export async function flushAutosave(): Promise<void> {
  if (!waiting) return;
  const { state, timer } = waiting;
  clearTimeout(timer);
  waiting = null;
  await writeBack(state);
}

/** Writes changes of an open library game back to the library, a moment after the last change. */
export function startAutosave(): () => void {
  const flush = () => void flushAutosave();
  const unsubscribe = useGame.subscribe((state, previous) => {
    if (state.info.recordId !== previous.info.recordId) {
      // Another game was opened. The last change of the one before it must not wait any longer.
      flush();
      return;
    }
    if (state.info.recordId === null || (state.tree === previous.tree && state.info === previous.info)) return;
    if (waiting) clearTimeout(waiting.timer);
    waiting = { state: { info: state.info, tree: state.tree }, timer: setTimeout(flush, SAVE_DELAY_MS) };
  });
  document.addEventListener('visibilitychange', flush);
  window.addEventListener('pagehide', flush);
  return () => {
    unsubscribe();
    document.removeEventListener('visibilitychange', flush);
    window.removeEventListener('pagehide', flush);
    flush();
  };
}
