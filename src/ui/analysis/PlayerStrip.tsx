import { capturedPieces, materialBalance, parseBoard } from '@/chess/board';
import type { Color } from '@/chess/position';
import { pathTo } from '@/chess/tree';
import { currentNode, useGame } from '@/state/game';
import { useAnalysis } from '@/state/analysis';
import { PieceSilhouette } from '../board/PieceArt';
import { clockText, percent } from '../components/format';

const known = (value: string | undefined) => (value && !/^\?*$/.test(value) ? value : null);

/** One player: name, rating, captured pieces, clock at this moment, and accuracy once the game is reviewed. */
export function PlayerStrip({ color }: { color: Color }) {
  const headers = useGame((state) => state.info.headers);
  const result = useGame((state) => state.info.result);
  const node = useGame(currentNode);
  const tree = useGame((state) => state.tree);
  const { stats, state } = useAnalysis();

  const board = parseBoard(node.fen);
  const captured = capturedPieces(board)[color];
  const lead = materialBalance(board) * (color === 'w' ? 1 : -1);
  const clock = pathTo(tree, node.id).findLast((entry) => entry.move?.color === color && entry.clock !== undefined)?.clock;
  const name = known(color === 'w' ? headers.White : headers.Black) ?? (color === 'w' ? 'White' : 'Black');
  const rating = known(color === 'w' ? headers.WhiteElo : headers.BlackElo);
  const title = known(color === 'w' ? headers.WhiteTitle : headers.BlackTitle);
  const score = result === '1/2-1/2' ? '½' : result === '*' ? null : (result === '1-0') === (color === 'w') ? '1' : '0';
  const isTurn = node.fen.split(' ')[1] === color;
  const accuracy = state === 'done' ? stats?.[color].accuracy : null;

  return (
    <div className="flex h-9 items-center gap-2.5">
      <span className={`size-3.5 shrink-0 rounded-[3px] border ${color === 'w' ? 'border-[#cfc4ae] bg-[#f2ebdd]' : 'border-[#6b6056] bg-[#2d2824]'}`} title={color === 'w' ? 'White' : 'Black'} />
      <p className="truncate font-semibold">
        {title && <span className="mr-1 text-ink-2">{title}</span>}
        {name}
        {rating && <span className="ml-1.5 font-normal text-ink-3">{rating}</span>}
      </p>
      {captured.length > 0 && (
        <div className="flex shrink-0 items-center text-ink-3" role="img" aria-label={`Captured pieces: ${captured.length}${lead > 0 ? `, ${lead} points ahead` : ''}`}>
          {captured.map((type, index) => (
            <PieceSilhouette key={index} type={type} className={`size-4.5 ${index === 0 ? '' : captured[index - 1] === type ? '-ml-2.5' : '-ml-1'}`} />
          ))}
          {lead > 0 && <span className="ml-1 text-[13px]">+{lead}</span>}
        </div>
      )}
      <div className="ml-auto flex shrink-0 items-center gap-2">
        {accuracy !== null && accuracy !== undefined && (
          <span className="rounded-md border border-line px-2 py-0.5 text-[13px] text-ink-2" title="Accuracy in this game">
            <strong className="font-semibold text-ink">{percent(accuracy)}</strong>
          </span>
        )}
        {clock !== undefined && (
          <span className={`rounded-md px-2.5 py-1 font-semibold tnum ${isTurn ? 'bg-primary text-on-primary' : 'bg-raised text-ink-2'}`}>{clockText(clock)}</span>
        )}
        {score && <span className="w-4 text-center font-semibold" title="Result">{score}</span>}
      </div>
    </div>
  );
}
