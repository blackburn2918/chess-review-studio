import { positionKey, positionStatus, sideToMove, type AppliedMove, type GameEnd, type Square } from './position';

export type NodeId = string;

export type MarkerColor = 'green' | 'red' | 'blue' | 'yellow';

/** An arrow, or a circled square when both ends are the same. */
export interface Marker {
  from: Square;
  to: Square;
  color: MarkerColor;
}

export interface GameNode {
  id: NodeId;
  parent: NodeId | null;
  /** The first child continues the line; the others are alternatives to it. */
  children: NodeId[];
  /** Half-moves from the start of the game. The root is 0. */
  ply: number;
  fen: string;
  move: AppliedMove | null;
  comment?: string;
  nags?: number[];
  /** Seconds left on the mover's clock after the move. */
  clock?: number;
  /** Arrows and circles drawn on this position. */
  markers?: Marker[];
}

export interface GameTree {
  rootId: NodeId;
  nodes: Readonly<Record<NodeId, GameNode>>;
  /** Used to make new node ids. */
  nextId: number;
  /**
   * Number of half-moves that were really played. Moves after that were added while analysing. Without it
   * the whole main line is the game, which is the case while a game is being entered by hand.
   */
  gameEnd?: number;
}

export type NodeExtras = Pick<GameNode, 'comment' | 'nags' | 'clock' | 'markers'>;

export function createTree(fen: string): GameTree {
  return { rootId: 'n0', nextId: 1, nodes: { n0: { id: 'n0', parent: null, children: [], ply: 0, fen, move: null } } };
}

export function nodeOf(tree: GameTree, id: NodeId): GameNode {
  const node = tree.nodes[id];
  if (!node) throw new Error(`Unknown node ${id}`);
  return node;
}

/** Adds a move after `parentId`. Playing a move that is already there returns the existing node. */
export function addMove(tree: GameTree, parentId: NodeId, move: AppliedMove, extras: NodeExtras = {}): { tree: GameTree; id: NodeId } {
  const parent = nodeOf(tree, parentId);
  const existing = parent.children.find((child) => tree.nodes[child]?.move?.uci === move.uci);
  if (existing) return { tree, id: existing };

  const id = `n${tree.nextId}`;
  const node: GameNode = { id, parent: parentId, children: [], ply: parent.ply + 1, fen: move.after, move, ...extras };
  return {
    id,
    tree: {
      ...tree,
      nextId: tree.nextId + 1,
      nodes: { ...tree.nodes, [id]: node, [parentId]: { ...parent, children: [...parent.children, id] } },
    },
  };
}

/** Builds a tree from a single line of moves in one go. */
export function treeFromLine(fen: string, moves: readonly { move: AppliedMove; extras?: NodeExtras }[]): GameTree {
  const nodes: Record<NodeId, GameNode> = { n0: { id: 'n0', parent: null, children: [], ply: 0, fen, move: null } };
  moves.forEach(({ move, extras }, index) => {
    const id = `n${index + 1}`;
    const parent = `n${index}`;
    nodes[id] = { id, parent, children: [], ply: index + 1, fen: move.after, move, ...extras };
    nodes[parent]!.children.push(id);
  });
  return { rootId: 'n0', nodes, nextId: moves.length + 1 };
}

/** The line that follows first children from `from` (default: the root), including the starting node. */
export function lineFrom(tree: GameTree, from: NodeId = tree.rootId): GameNode[] {
  const line = [nodeOf(tree, from)];
  for (let next = line[0]!.children[0]; next !== undefined; next = line.at(-1)!.children[0]) line.push(nodeOf(tree, next));
  return line;
}

export const mainline = (tree: GameTree): GameNode[] => lineFrom(tree);

/** The nodes of the game itself, from the starting position to the last move that was played. */
export const gameNodes = (tree: GameTree): GameNode[] => mainline(tree).slice(0, (tree.gameEnd ?? Infinity) + 1);

/** Nodes from the root to `id`, both included. */
export function pathTo(tree: GameTree, id: NodeId): GameNode[] {
  const path: GameNode[] = [];
  for (let current: NodeId | null = id; current !== null; ) {
    const node = nodeOf(tree, current);
    path.unshift(node);
    current = node.parent;
  }
  return path;
}

/** Whether a position occurred in the game itself, as opposed to a line that was added to it. */
export const isInGame = (tree: GameTree, id: NodeId): boolean => branchPoint(tree, id).id === id;

/** The last position of the game on the way to `id`: where a side line leaves the game. */
export function branchPoint(tree: GameTree, id: NodeId): GameNode {
  const path = pathTo(tree, id);
  let last = path[0]!;
  for (let i = 1; i < path.length && last.children[0] === path[i]!.id && i <= (tree.gameEnd ?? Infinity); i++) last = path[i]!;
  return last;
}

/** Removes a node and everything after it. */
export function deleteFrom(tree: GameTree, id: NodeId): GameTree {
  const node = nodeOf(tree, id);
  if (node.parent === null) return tree;
  const nodes = { ...tree.nodes };
  const stack = [id];
  while (stack.length > 0) {
    const current = stack.pop()!;
    stack.push(...nodes[current]!.children);
    // eslint-disable-next-line @typescript-eslint/no-dynamic-delete -- `nodes` is a fresh copy
    delete nodes[current];
  }
  const parent = nodes[node.parent]!;
  nodes[node.parent] = { ...parent, children: parent.children.filter((child) => child !== id) };
  return { ...tree, nodes };
}

/** Makes the line that contains `id` the main continuation at every branch on the way to it. */
export function promoteLine(tree: GameTree, id: NodeId): GameTree {
  const nodes = { ...tree.nodes };
  for (const node of pathTo(tree, id)) {
    if (node.parent === null) continue;
    const parent = nodes[node.parent]!;
    nodes[node.parent] = { ...parent, children: [node.id, ...parent.children.filter((child) => child !== node.id)] };
  }
  return { ...tree, nodes };
}

/** Changes what is noted at a node. Values set to undefined are removed. */
export function annotate(tree: GameTree, id: NodeId, extras: { [K in keyof NodeExtras]: NodeExtras[K] | undefined }): GameTree {
  const merged = Object.entries({ ...nodeOf(tree, id), ...extras }).filter(([, value]) => value !== undefined);
  return { ...tree, nodes: { ...tree.nodes, [id]: Object.fromEntries(merged) as unknown as GameNode } };
}

/** How the game stands at a node, including repetition, which needs the moves that led there. */
export function endAt(tree: GameTree, id: NodeId): GameEnd | null {
  const node = nodeOf(tree, id);
  const { end } = positionStatus(node.fen);
  if (end) return end;
  const key = positionKey(node.fen);
  const seen = pathTo(tree, id).filter((earlier) => positionKey(earlier.fen) === key).length;
  return seen >= 3 ? { kind: 'threefold-repetition' } : null;
}

export function resultOf(end: GameEnd | null): '1-0' | '0-1' | '1/2-1/2' | '*' {
  if (!end) return '*';
  if (end.kind === 'checkmate') return end.winner === 'w' ? '1-0' : '0-1';
  return '1/2-1/2';
}

/** "12." or "12..." for the move that leads to this node. */
export function moveLabel(node: GameNode): string {
  if (!node.move) return '';
  const number = node.move.before.split(' ')[5];
  return `${number}${sideToMove(node.move.before) === 'w' ? '.' : '...'}`;
}
