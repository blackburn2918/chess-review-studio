import { describe, expect, it } from 'vitest';
import { applyMove, START_FEN } from '@/chess/position';
import {
  addMove,
  branchPoint,
  createTree,
  deleteFrom,
  endAt,
  gameNodes,
  isInGame,
  mainline,
  moveLabel,
  nodeOf,
  pathTo,
  promoteLine,
  type GameTree,
} from '@/chess/tree';

/** Plays SAN moves from a node and returns the new tree and the last node. */
function play(tree: GameTree, from: string, ...sans: string[]) {
  let id = from;
  for (const san of sans) {
    const move = applyMove(nodeOf(tree, id).fen, san);
    if (!move) throw new Error(`Illegal test move ${san}`);
    ({ tree, id } = addMove(tree, id, move));
  }
  return { tree, id };
}

const sans = (tree: GameTree) => mainline(tree).slice(1).map((node) => node.move!.san);

describe('game tree', () => {
  it('keeps the first line as the main line and adds alternatives beside it', () => {
    const main = play(createTree(START_FEN), 'n0', 'e4', 'e5', 'Nf3');
    const side = play(main.tree, 'n1', 'c5', 'Nf3');
    expect(sans(side.tree)).toEqual(['e4', 'e5', 'Nf3']);
    expect(isInGame(side.tree, main.id)).toBe(true);
    expect(isInGame(side.tree, side.id)).toBe(false);
    expect(branchPoint(side.tree, side.id).id).toBe('n1');
    expect(pathTo(side.tree, side.id).slice(1).map((node) => node.move!.san)).toEqual(['e4', 'c5', 'Nf3']);
  });

  it('reuses the node when the same move is played again', () => {
    const first = play(createTree(START_FEN), 'n0', 'e4', 'e5');
    const again = play(first.tree, 'n0', 'e4', 'e5');
    expect(again.id).toBe(first.id);
    expect(Object.keys(again.tree.nodes)).toHaveLength(3);
  });

  it('does not change the tree it was given', () => {
    const { tree } = play(createTree(START_FEN), 'n0', 'e4');
    const before = JSON.stringify(tree);
    play(tree, 'n1', 'e5');
    deleteFrom(tree, 'n1');
    promoteLine(tree, 'n1');
    expect(JSON.stringify(tree)).toBe(before);
  });

  it('deletes a line together with everything after it', () => {
    const main = play(createTree(START_FEN), 'n0', 'e4', 'e5', 'Nf3');
    const side = play(main.tree, 'n1', 'c5', 'Nf3', 'd6');
    const pruned = deleteFrom(side.tree, nodeOf(side.tree, 'n1').children[1]!);
    expect(Object.keys(pruned.nodes).sort()).toEqual(['n0', 'n1', 'n2', 'n3']);
    expect(deleteFrom(pruned, 'n0')).toBe(pruned);
  });

  it('promotes a side line to the main line', () => {
    const main = play(createTree(START_FEN), 'n0', 'e4', 'e5');
    const side = play(main.tree, 'n1', 'c5', 'Nf3');
    expect(sans(promoteLine(side.tree, side.id))).toEqual(['e4', 'c5', 'Nf3']);
  });

  it('keeps moves that were added after the last move apart from the game', () => {
    const played = play(createTree(START_FEN), 'n0', 'e4', 'e5');
    const extended = play({ ...played.tree, gameEnd: 2 }, played.id, 'Nf3', 'Nc6');
    expect(sans(extended.tree)).toEqual(['e4', 'e5', 'Nf3', 'Nc6']);
    expect(gameNodes(extended.tree).slice(1).map((node) => node.move!.san)).toEqual(['e4', 'e5']);
    expect(isInGame(extended.tree, 'n2')).toBe(true);
    expect(isInGame(extended.tree, extended.id)).toBe(false);
    expect(branchPoint(extended.tree, extended.id).id).toBe('n2');
  });

  it('labels moves with their number and side', () => {
    const { tree } = play(createTree(START_FEN), 'n0', 'e4', 'e5', 'Nf3');
    expect(mainline(tree).map(moveLabel)).toEqual(['', '1.', '1...', '2.']);
  });

  it('sees a threefold repetition only at the third occurrence', () => {
    const shuffle = ['Nf3', 'Nf6', 'Ng1', 'Ng8'];
    const twice = play(createTree(START_FEN), 'n0', ...shuffle);
    expect(endAt(twice.tree, twice.id)).toBeNull();
    const thrice = play(twice.tree, twice.id, ...shuffle);
    expect(endAt(thrice.tree, thrice.id)).toEqual({ kind: 'threefold-repetition' });
  });
});
