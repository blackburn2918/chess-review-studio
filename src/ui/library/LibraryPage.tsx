import { FolderInput, LoaderCircle, Search, Sparkles, Trash2 } from 'lucide-react';
import { useDeferredValue, useMemo, useState } from 'react';
import type { GameResult } from '@/chess/pgn';
import { MOVE_CLASSES, type MoveClass } from '@/classification/classify';
import { CLASS_NAME } from '@/classification/explain';
import { dateOf } from '@/library/record';
import { NO_FILTER, searchGames, sortGames, type LibraryFilter, type SortOrder } from '@/library/search';
import type { GameRecord } from '@/library/types';
import { useGame } from '@/state/game';
import { useLibrary } from '@/state/library';
import { cancelAllReviews, cancelReview, continueInterrupted, forgetInterrupted, requestReview, useReviews } from '@/state/reviews';
import { openPage } from '@/state/route';
import { ClassBadge } from '../components/ClassBadge';
import { Button, IconButton, Select } from '../components/controls';
import { Dialog } from '../components/Dialog';
import { percent } from '../components/format';
import { useDialogs } from '../dialogStore';
import { downloadFile } from '../download';
import { showToast } from '../toasts';

const PAGE_SIZE = 60;
const HIGHLIGHTS: readonly MoveClass[] = ['brilliant', 'great', 'blunder'];
const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? '' : 's'}`;

/** All saved games: search, filter, open, review and delete them. */
export function LibraryPage() {
  const { games, error, remove } = useLibrary();
  const { job, queue, failures, interrupted } = useReviews();
  const cutOff = interrupted.filter((id) => games?.some((game) => game.id === id));
  const open = useDialogs((state) => state.open);
  const [filter, setFilter] = useState<LibraryFilter>(NO_FILTER);
  const [order, setOrder] = useState<SortOrder>('recent');
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const [confirming, setConfirming] = useState<readonly string[] | null>(null);

  const query = useDeferredValue(filter);
  const found = useMemo(() => sortGames(searchGames(games ?? [], query), order), [games, query, order]);
  const change = (next: Partial<LibraryFilter>) => {
    setFilter({ ...filter, ...next });
    setLimit(PAGE_SIZE);
  };
  const selected = found.filter((game) => chosen.has(game.id));
  const unreviewed = selected.filter((game) => game.review === null && game.plies > 0);

  const openGame = (game: GameRecord) => {
    useGame.getState().openRecord(game);
    openPage('analysis');
  };
  const exportGames = (list: readonly GameRecord[]) => {
    downloadFile('chess-review-studio.pgn', list.map((game) => game.pgn).join('\n'), 'application/x-chess-pgn');
    showToast(`${plural(list.length, 'game')} exported.`);
  };
  const deleteGames = async (ids: readonly string[]) => {
    const openId = useGame.getState().info.recordId;
    ids.forEach(cancelReview);
    await remove(ids);
    if (openId && ids.includes(openId)) useGame.getState().newGame();
    setChosen(new Set());
    setConfirming(null);
    showToast(`${plural(ids.length, 'game')} deleted.`);
  };

  return (
    <div className="page">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="page-title">Library</h1>
          <p className="text-ink-3">{games === null ? 'Loading' : plural(games.length, 'game')} on this computer</p>
        </div>
        <Button look="primary" icon={<FolderInput size={16} />} onClick={() => open('import')}>Import games</Button>
      </header>
      {error && <p role="alert" className="mt-4 rounded-md border border-line px-4 py-3 text-danger">{error}</p>}

      {cutOff.length > 0 && !job && (
        <div role="status" className="mt-4 flex flex-wrap items-center gap-2 rounded-md border border-line bg-surface py-2 pr-2 pl-4">
          <span className="flex-1">The review of {plural(cutOff.length, 'game')} was interrupted when the page was closed.</span>
          <Button look="ghost" onClick={forgetInterrupted}>Forget</Button>
          <Button onClick={continueInterrupted}>Continue</Button>
        </div>
      )}

      <div className="mt-5 flex flex-wrap items-center gap-2" role="search">
        <label className="relative min-w-60 flex-1">
          <span className="sr-only">Search games</span>
          <Search size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-3" />
          <input
            type="search"
            value={filter.text}
            onChange={(event) => change({ text: event.target.value })}
            placeholder="Player, opening, event, or white:carlsen eco:B90 date:2024"
            className="h-9 w-full rounded-md border border-line bg-raised pr-3 pl-9 placeholder:text-ink-3 hover:border-line-strong"
          />
        </label>
        <Select label="Result" value={filter.result} onChange={(event) => change({ result: event.target.value as GameResult | 'any' })}>
          <option value="any">Any result</option>
          <option value="1-0">White won</option>
          <option value="0-1">Black won</option>
          <option value="1/2-1/2">Draw</option>
        </Select>
        <Select label="Reviewed" value={filter.reviewed} onChange={(event) => change({ reviewed: event.target.value as LibraryFilter['reviewed'] })}>
          <option value="any">Reviewed or not</option>
          <option value="yes">Reviewed</option>
          <option value="no">Not reviewed</option>
        </Select>
        <Select label="Contains a move of this class" value={filter.contains} onChange={(event) => change({ contains: event.target.value as MoveClass | 'any' })}>
          <option value="any">Any moves</option>
          {MOVE_CLASSES.map((kind) => <option key={kind} value={kind}>With {CLASS_NAME[kind]}</option>)}
        </Select>
        <Select label="Order" value={order} onChange={(event) => setOrder(event.target.value as SortOrder)}>
          <option value="recent">Recently opened</option>
          <option value="date">Date played</option>
          <option value="players">Players</option>
          <option value="accuracy">Accuracy</option>
        </Select>
      </div>

      <div className="mt-3 flex min-h-9 flex-wrap items-center gap-2 text-[13px]">
        {selected.length > 0 ? (
          <>
            <span className="mr-1 font-medium">{plural(selected.length, 'game')} selected</span>
            <Button icon={<Sparkles size={15} />} disabled={unreviewed.length === 0} onClick={() => requestReview(unreviewed.map((game) => game.id))}>Review {unreviewed.length > 0 ? unreviewed.length : ''}</Button>
            <Button onClick={() => exportGames(selected)}>Export PGN</Button>
            <Button look="danger" icon={<Trash2 size={15} />} onClick={() => setConfirming(selected.map((game) => game.id))}>Delete</Button>
            <Button look="ghost" onClick={() => setChosen(new Set())}>Clear selection</Button>
          </>
        ) : (
          <>
            <span className="text-ink-3">{found.length === games?.length ? 'Select games to review, export or delete several at once.' : `${plural(found.length, 'game')} found`}</span>
            {found.length > 0 && <Button look="ghost" className="!h-7" onClick={() => setChosen(new Set(found.map((game) => game.id)))}>Select all</Button>}
          </>
        )}
        {(job || queue.length > 0) && (
          <span className="ml-auto flex items-center gap-2 text-ink-2" role="status">
            <LoaderCircle size={15} className="animate-spin" />
            Reviewing{job?.progress ? `, ${Math.round((100 * job.progress.done) / Math.max(1, job.progress.total))}%` : ''}{queue.length > 0 && ` · ${queue.length} waiting`}
            <Button look="ghost" className="!h-7" onClick={cancelAllReviews}>Stop all</Button>
          </span>
        )}
      </div>

      {found.length > 0 ? (
        <table className="library-table mt-1">
          <thead>
            <tr>
              <th scope="col" className="w-9"><span className="sr-only">Selected</span></th>
              <th scope="col">Players</th>
              <th scope="col" className="w-16 text-center max-sm:w-12"><span className="max-sm:sr-only">Result</span></th>
              <th scope="col" className="hide-small">Opening</th>
              <th scope="col" className="hide-small w-28">Date</th>
              <th scope="col" className="w-56 max-sm:w-32">Review</th>
              <th scope="col" className="w-10 max-sm:hidden"><span className="sr-only">Delete</span></th>
            </tr>
          </thead>
          <tbody>
            {found.slice(0, limit).map((game) => (
              <LibraryRow
                key={game.id}
                game={game}
                chosen={chosen.has(game.id)}
                status={job?.gameId === game.id ? 'running' : queue.includes(game.id) ? 'waiting' : null}
                failure={failures[game.id]}
                onToggle={() => {
                  const next = new Set(chosen);
                  if (!next.delete(game.id)) next.add(game.id);
                  setChosen(next);
                }}
                onOpen={() => openGame(game)}
                onDelete={() => setConfirming([game.id])}
              />
            ))}
          </tbody>
        </table>
      ) : (
        games !== null && (
          <div className="mt-10 max-w-md">
            <p className="font-serif text-lg">{games.length === 0 ? 'Your library is empty.' : 'No game matches this search.'}</p>
            <p className="mt-1 text-ink-2">{games.length === 0 ? 'Imported games and games you enter yourself are kept here, together with their reviews.' : 'Try fewer words, or reset the filters.'}</p>
            <div className="mt-4">
              {games.length === 0 ? <Button look="primary" onClick={() => open('import')}>Import games</Button> : <Button onClick={() => change(NO_FILTER)}>Reset filters</Button>}
            </div>
          </div>
        )
      )}
      {found.length > limit && <div className="mt-4 text-center"><Button onClick={() => setLimit(limit + PAGE_SIZE)}>Show more</Button></div>}

      {confirming && (
        <Dialog
          title={confirming.length === 1 ? 'Delete this game?' : `Delete ${confirming.length} games?`}
          onClose={() => setConfirming(null)}
          width={440}
          footer={<><Button onClick={() => setConfirming(null)}>Cancel</Button><Button look="danger" onClick={() => void deleteGames(confirming)}>Delete {plural(confirming.length, 'game')}</Button></>}
        >
          <p className="text-ink-2">The {confirming.length === 1 ? 'game and its review' : 'games and their reviews'} will be removed from this computer. This cannot be undone.</p>
        </Dialog>
      )}
    </div>
  );
}

interface RowProps {
  game: GameRecord;
  chosen: boolean;
  status: 'running' | 'waiting' | null;
  failure: string | undefined;
  onToggle: () => void;
  onOpen: () => void;
  onDelete: () => void;
}

function LibraryRow({ game, chosen, status, failure, onToggle, onOpen, onDelete }: RowProps) {
  const { headers, review } = game;
  const title = `${headers.White || 'White'} – ${headers.Black || 'Black'}`;
  return (
    <tr className={chosen ? 'is-chosen' : ''}>
      <td><input type="checkbox" aria-label={`Select ${title}`} checked={chosen} onChange={onToggle} className="size-4 align-middle accent-[var(--primary)]" /></td>
      <td>
        <button type="button" onClick={onOpen} className="block w-full min-w-0 text-left font-medium">
          <span className="block truncate">{headers.White || 'White'}{headers.WhiteElo && <span className="ml-1 font-normal text-ink-3">{headers.WhiteElo}</span>}</span>
          <span className="block truncate">{headers.Black || 'Black'}{headers.BlackElo && <span className="ml-1 font-normal text-ink-3">{headers.BlackElo}</span>}</span>
        </button>
      </td>
      <td className="text-center font-medium tnum">{game.result === '1/2-1/2' ? '½–½' : game.result === '*' ? '–' : game.result.replace('-', '–')}</td>
      <td className="hide-small text-ink-2"><span className="line-clamp-2">{game.opening ? <><span className="text-ink-3">{game.opening.eco}</span> {game.opening.name}</> : '–'}</span></td>
      <td className="hide-small text-ink-2">{dateOf(game) || '–'}</td>
      <td>
        {status ? (
          <span className="flex items-center gap-2 text-[13px] text-ink-3">{status === 'running' && <LoaderCircle size={14} className="animate-spin" />}{status === 'running' ? 'Reviewing' : 'Waiting'}</span>
        ) : review ? (
          <span className="flex items-center gap-3 max-sm:flex-col max-sm:items-start max-sm:gap-1">
            <span className="whitespace-nowrap tnum" title="Accuracy of White and Black"><strong className="font-semibold">{percent(review.accuracy.w)}</strong><span className="text-ink-3"> · </span><strong className="font-semibold">{percent(review.accuracy.b)}</strong></span>
            <span className="flex gap-1.5">
              {HIGHLIGHTS.map((kind) => {
                const count = review.counts.w[kind] + review.counts.b[kind];
                return count > 0 ? <span key={kind} className="flex items-center gap-0.5 text-[13px]" title={`${count} ${CLASS_NAME[kind]}`}><ClassBadge kind={kind} size={14} />{count}</span> : null;
              })}
            </span>
          </span>
        ) : (
          <span className={`text-[13px] ${failure ? 'text-danger' : 'text-ink-3'}`} title={failure}>{failure ? 'Review failed' : game.progress > 0 ? `${Math.round(100 * game.progress)}% analysed` : 'Not reviewed'}</span>
        )}
      </td>
      {/* On a phone the names need this space. Selected games can be deleted there as well. */}
      <td className="max-sm:hidden"><IconButton label={`Delete ${title}`} className="!size-8" onClick={onDelete}><Trash2 size={15} /></IconButton></td>
    </tr>
  );
}
