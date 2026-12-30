import { memo, useEffect, useMemo, useRef, type ReactNode } from 'react';
import { gameNodes, mainline, moveLabel, nodeOf, type GameNode, type GameTree, type NodeId } from '@/chess/tree';
import type { MoveVerdict } from '@/classification/classify';
import { formatScore } from '@/classification/expectedPoints';
import { CLASS_NAME } from '@/classification/explain';
import { useAnalysis } from '@/state/analysis';
import { useGame } from '@/state/game';
import { ClassBadge } from '../components/ClassBadge';
import { NOTABLE } from '../components/classes';

const NAG_SYMBOL: Record<number, string> = { 1: '!', 2: '?', 3: '!!', 4: '??', 5: '!?', 6: '?!' };
const symbols = (node: GameNode) => (node.nags ?? []).map((nag) => NAG_SYMBOL[nag] ?? '').join('');

/** The game in two columns, with side lines and comments below the move they belong to. */
export function MoveList() {
  const { verdicts } = useAnalysis();
  const tree = useGame((state) => state.tree);
  const currentId = useGame((state) => state.currentId);
  const goTo = useGame((state) => state.goTo);
  const scroller = useRef<HTMLDivElement>(null);

  // Only the list itself scrolls. scrollIntoView would also move the page on small screens.
  useEffect(() => {
    const box = scroller.current;
    const item = box?.querySelector<HTMLElement>('[aria-current="true"]');
    if (!box) return;
    if (!item) {
      box.scrollTo({ top: 0 });
      return;
    }
    const [outer, inner] = [box.getBoundingClientRect(), item.getBoundingClientRect()];
    const margin = 44;
    if (inner.top < outer.top + margin) box.scrollBy({ top: inner.top - outer.top - margin });
    else if (inner.bottom > outer.bottom - margin) box.scrollBy({ top: inner.bottom - outer.bottom + margin });
  }, [currentId, tree]);

  const rows = useMemo(() => buildRows(tree), [tree]);
  const added = useMemo(() => mainline(tree)[gameNodes(tree).length], [tree]);

  return (
    <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto px-2 py-1.5" role="list" aria-label="Moves">
      {rows.length === 0 && <p className="px-2 py-3 text-ink-3">No moves yet. Drag a piece to start.</p>}
      {rows.map((row) => (
        <div key={row.key} role="listitem">
          <div className="grid grid-cols-[2.4rem_1fr_1fr] items-center">
            <span className="pr-2 text-right text-[13px] text-ink-3 tnum">{row.number}.</span>
            <MoveCell node={row.white} missing={row.white === null} verdict={row.white ? verdicts[row.white.ply - 1] : null} current={row.white?.id === currentId} onSelect={goTo} />
            <MoveCell node={row.black} missing={false} verdict={row.black ? verdicts[row.black.ply - 1] : null} current={row.black?.id === currentId} onSelect={goTo} />
          </div>
          {row.after.length > 0 && (
            <div className="my-1 ml-[2.4rem] space-y-1 border-l border-line pl-2.5">
              {row.after.map((entry) =>
                entry.kind === 'comment' ? (
                  <p key={entry.node.id} className="font-serif text-[14px] leading-snug text-ink-2 italic">{entry.node.comment}</p>
                ) : (
                  <SideLine key={entry.node.id} tree={tree} start={entry.node} currentId={currentId} onSelect={goTo} />
                ),
              )}
            </div>
          )}
        </div>
      ))}
      {added && (
        <div className="mt-2 border-t border-line pt-2 pl-2">
          <p className="text-xs text-ink-3">Analysis after the game</p>
          <SideLine tree={tree} start={added} currentId={currentId} onSelect={goTo} />
        </div>
      )}
    </div>
  );
}

interface Row {
  key: string;
  number: string;
  white: GameNode | null;
  black: GameNode | null;
  after: { kind: 'comment' | 'line'; node: GameNode }[];
}

/** Groups the game into rows. A side line or comment after White's move splits the pair into two rows. */
function buildRows(tree: GameTree): Row[] {
  const rows: Row[] = [];
  for (const node of gameNodes(tree).slice(1)) {
    const isWhite = node.move!.color === 'w';
    const after: Row['after'] = [
      ...(node.comment ? [{ kind: 'comment' as const, node }] : []),
      ...nodeOf(tree, node.parent!).children.slice(1).map((id) => ({ kind: 'line' as const, node: nodeOf(tree, id) })),
    ];
    const last = rows.at(-1);
    if (!isWhite && last?.white && !last.black && last.after.length === 0) {
      last.black = node;
      last.after = after;
    } else {
      rows.push({ key: node.id, number: node.move!.before.split(' ')[5]!, white: isWhite ? node : null, black: isWhite ? null : node, after });
    }
  }
  return rows;
}

interface MoveCellProps {
  node: GameNode | null;
  /** White's half of a row that starts with Black's move. */
  missing: boolean;
  verdict: MoveVerdict | null | undefined;
  current: boolean;
  onSelect: (id: NodeId) => void;
}

const MoveCell = memo(function MoveCell({ node, missing, verdict, current, onSelect }: MoveCellProps) {
  if (!node) return <span className="px-2 text-ink-3">{missing ? '…' : ''}</span>;
  const notable = verdict ? NOTABLE.has(verdict.kind) : false;
  return (
    <button
      type="button"
      aria-current={current}
      onClick={() => onSelect(node.id)}
      title={verdict ? CLASS_NAME[verdict.kind] : undefined}
      className={`flex h-7.5 w-full items-center gap-1.5 rounded-[5px] pr-2 pl-1.5 text-left ${current ? 'bg-primary text-on-primary' : 'hover:bg-raised'}`}
    >
      {verdict ? <ClassBadge kind={verdict.kind} size={16} className={notable || current ? '' : 'opacity-55'} /> : <span className="w-4" />}
      <span className={`flex-1 truncate ${notable ? 'font-semibold' : 'font-medium'}`}>{node.move!.san}{!verdict && symbols(node)}</span>
      {verdict && <span className={`text-xs tnum ${current ? 'opacity-75' : 'text-ink-3'}`}>{formatScore(verdict.scoreAfter)}</span>}
    </button>
  );
});

interface SideLineProps {
  tree: GameTree;
  start: GameNode;
  currentId: NodeId;
  onSelect: (id: NodeId) => void;
}

/** A side line as running text. Alternatives inside it are put in brackets. */
function SideLine({ tree, start, currentId, onSelect }: SideLineProps) {
  const parts: ReactNode[] = [];
  let needsNumber = true;
  for (let node: GameNode | undefined = start; node; node = node.children[0] ? nodeOf(tree, node.children[0]) : undefined) {
    const { id, move, comment } = node;
    parts.push(
      <button
        key={id}
        type="button"
        aria-current={id === currentId}
        onClick={() => onSelect(id)}
        className={`rounded-[3px] px-[3px] ${id === currentId ? 'bg-primary text-on-primary' : 'hover:bg-raised hover:text-ink'}`}
      >
        {(needsNumber || move!.color === 'w') && <span className={id === currentId ? '' : 'text-ink-3'}>{moveLabel(node).replace('...', '…')}</span>}
        {move!.san}
        {symbols(node)}
      </button>,
    );
    if (comment) parts.push(<em key={`${id}-comment`} className="mx-1 font-serif">{comment}</em>);
    const siblings: NodeId[] = node === start || node.parent === null ? [] : nodeOf(tree, node.parent).children;
    const alternatives = siblings[0] === id ? siblings.slice(1) : [];
    for (const alternative of alternatives) {
      parts.push(
        <span key={alternative} className="text-ink-3">
          (<SideLine tree={tree} start={nodeOf(tree, alternative)} currentId={currentId} onSelect={onSelect} />)
        </span>,
      );
    }
    needsNumber = Boolean(comment) || alternatives.length > 0;
  }
  return <span className="text-[13.5px] leading-6 text-ink-2">{parts}</span>;
}
