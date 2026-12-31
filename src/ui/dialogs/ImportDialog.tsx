import { FileUp, Link2, LoaderCircle, Users } from 'lucide-react';
import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { parseFen } from '@/chess/position';
import { gameNodes } from '@/chess/tree';
import { importLink, MAX_GAMES, PlayerNeeded, readFileText, readPgnText, recogniseLink, type ImportedGame, type Source } from '@/importers';
import { dateOf, titleOf } from '@/library/record';
import { isHandheld } from '@/state/device';
import { describeError } from '@/state/errors';
import { useGame } from '@/state/game';
import { useSettings } from '@/state/settings';
import { Button, fieldClass, Segmented } from '../components/controls';
import { Dialog } from '../components/Dialog';
import { takeIn } from '../openGames';

type Site = 'lichess' | 'chess.com';
const SITE_NAME: Record<Site, string> = { lichess: 'Lichess', 'chess.com': 'Chess.com' };
const SHOWN = 200;
/** Longer files are read without showing their text. A field with megabytes in it makes the page slow. */
const FIELD_LIMIT = 200_000;

/** Brings games in from text, files, links and player names. Everything found is shown before it is added. */
export function ImportDialog({ dropped, onClose }: { dropped: readonly File[]; onClose: () => void }) {
  const { names, chessComName, update } = useSettings();
  const [text, setText] = useState('');
  const [found, setFound] = useState<ImportedGame[]>([]);
  const [chosen, setChosen] = useState<ReadonlySet<number>>(new Set());
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [needsPlayer, setNeedsPlayer] = useState(false);
  const [player, setPlayer] = useState(chessComName);
  const [site, setSite] = useState<Site>('lichess');
  const [browseName, setBrowseName] = useState('');
  const files = useRef<HTMLInputElement>(null);
  const work = useRef<AbortController | null>(null);
  const typing = useRef<ReturnType<typeof setTimeout>>(undefined);

  const link = useMemo(() => recogniseLink(text), [text]);
  const fen = useMemo(() => (link ? null : parseFen(text)), [link, text]);
  const isPosition = fen?.ok === true;

  /** Runs one search at a time. A new one replaces the one before it. */
  const run = async (label: string, action: (signal: AbortSignal) => Promise<ImportedGame[]>) => {
    clearTimeout(typing.current);
    work.current?.abort();
    const controller = new AbortController();
    work.current = controller;
    setBusy(label);
    setError(null);
    setFound([]);
    try {
      const games = await action(controller.signal);
      if (controller.signal.aborted) return;
      setFound(games);
      setChosen(new Set(games.map((_, index) => index)));
      if (games.length === 0) setError('There is no game in this text. A game needs at least one legal move.');
    } catch (reason) {
      if (controller.signal.aborted) return;
      setNeedsPlayer(reason instanceof PlayerNeeded);
      setError(describeError(reason));
    } finally {
      if (work.current === controller) setBusy(null);
    }
  };

  const readGames = (pgn: string, signal: AbortSignal) => readPgnText(pgn, 'pgn', (count) => setBusy(`Reading games: ${count}`), signal);

  /** PGN text is read while it is typed or pasted. Links wait for a click, because they contact another site. */
  const changeText = (next: string) => {
    clearTimeout(typing.current);
    work.current?.abort();
    setText(next);
    setFound([]);
    setError(null);
    setNeedsPlayer(false);
    if (next.trim() === '' || recogniseLink(next) || parseFen(next).ok) return;
    typing.current = setTimeout(() => void run('Reading games', (signal) => readGames(next, signal)), 250);
  };

  const readFiles = (chosenFiles: readonly File[]) => {
    if (chosenFiles.length === 0) return;
    setText('');
    setNeedsPlayer(false);
    void run('Reading files', async (signal) => {
      const content = (await Promise.all(chosenFiles.map(readFileText))).join('\n\n');
      signal.throwIfAborted();
      if (content.length <= FIELD_LIMIT) setText(content);
      return readGames(content, signal);
    });
  };

  const readDropped = useEffectEvent((list: readonly File[]) => readFiles(list));
  useEffect(() => {
    // The delay lets React's double run in development cancel the first one.
    const timer = setTimeout(() => readDropped(dropped));
    return () => clearTimeout(timer);
  }, [dropped]);

  useEffect(
    () => () => {
      clearTimeout(typing.current);
      work.current?.abort();
    },
    [],
  );

  const follow = (source: Source, extra: { players?: string[] } = {}) => {
    const players = extra.players ?? [chessComName, ...names].filter(Boolean);
    void run('Asking for the game', (signal) => importLink(source, { players, count: 20, signal, onProgress: setBusy }));
  };
  const loadSamples = () =>
    void run('Loading', async (signal) => {
      const { default: pgn } = await import('../../../samples/famous-games.pgn?raw');
      return readPgnText(pgn, 'sample', undefined, signal);
    });

  const selection = found.filter((_, index) => chosen.has(index));
  const confirm = async () => {
    onClose();
    await takeIn(selection);
  };

  return (
    <Dialog
      title="Import games"
      onClose={onClose}
      width={680}
      footer={
        found.length > 0 && (
          <>
            <span className="mr-auto text-ink-2">{selection.length} of {found.length} selected</span>
            <Button onClick={() => setChosen(chosen.size === found.length ? new Set() : new Set(found.map((_, index) => index)))}>{chosen.size === found.length ? 'Select none' : 'Select all'}</Button>
            <Button look="primary" disabled={selection.length === 0} onClick={() => void confirm()}>{selection.length === 1 ? 'Open game' : `Add ${selection.length} games`}</Button>
          </>
        )
      }
    >
      <div>
        <label htmlFor="import-text" className="block font-medium">PGN, link or position</label>
        <textarea
          id="import-text"
          data-autofocus
          value={text}
          onChange={(event) => changeText(event.target.value)}
          rows={found.length > 0 ? 3 : 6}
          spellCheck={false}
          placeholder={'1. e4 e5 2. Nf3 …\nhttps://lichess.org/abcdefgh\nhttps://www.chess.com/game/live/1234567890'}
          className="mt-1.5 block w-full resize-y rounded-md border border-line bg-sunken px-3 py-2.5 font-mono text-[13px] placeholder:text-ink-3 hover:border-line-strong"
        />
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          {link && <Button look="primary" icon={<Link2 size={16} />} disabled={busy !== null} onClick={() => follow(link)}>Get from {SITE_NAME[link.site]}</Button>}
          {isPosition && (
            <Button
              look="primary"
              onClick={() => {
                useGame.getState().newGame(fen.fen);
                onClose();
              }}
            >
              Set up this position
            </Button>
          )}
          <input
            ref={files}
            type="file"
            // Safari on a phone knows no ".pgn" and would let only the text files be chosen.
            accept={isHandheld() ? undefined : '.pgn,.txt,application/x-chess-pgn,text/plain'}
            multiple
            hidden
            onChange={(event) => {
              readFiles([...(event.target.files ?? [])]);
              // Without this, choosing the same file again would not count as a change.
              event.target.value = '';
            }}
          />
          <Button icon={<FileUp size={16} />} onClick={() => files.current?.click()}>Choose PGN files</Button>
          <span className="text-[13px] text-ink-3">or drop them here</span>
        </div>

        {needsPlayer && link?.site === 'chess.com' && (
          <form
            className="mt-3 flex items-end gap-2 rounded-md bg-sunken p-3"
            onSubmit={(event) => {
              event.preventDefault();
              update({ chessComName: player.trim() });
              follow(link, { players: [player] });
            }}
          >
            <label className="flex-1 text-[13px]">
              Username of either player
              <input value={player} onChange={(event) => setPlayer(event.target.value)} autoFocus autoComplete="off" spellCheck={false} className={`mt-1 text-sm ${fieldClass}`} />
            </label>
            <Button type="submit" look="primary" disabled={player.trim() === '' || busy !== null}>Find game</Button>
          </form>
        )}

        {busy && <p role="status" className="mt-3 flex items-center gap-2 text-ink-2"><LoaderCircle size={16} className="animate-spin" />{busy}</p>}
        {error && <p role="alert" className="mt-3 text-danger">{error}</p>}
        {found.length === MAX_GAMES && <p role="status" className="mt-3 text-ink-2">At most {MAX_GAMES.toLocaleString('en')} games are read at once. If there are more, split the file.</p>}
      </div>

      {found.length > 0 ? (
        <ul className="mt-4 divide-y divide-line rounded-md border border-line">
          {found.slice(0, SHOWN).map((entry, index) => {
            const { game } = entry;
            const moves = Math.ceil((gameNodes(game.tree).length - 1) / 2);
            return (
              <li key={index}>
                <label className="flex cursor-pointer items-start gap-3 px-3 py-2 hover:bg-raised">
                  <input
                    type="checkbox"
                    className="mt-1 size-4 accent-[var(--primary)]"
                    checked={chosen.has(index)}
                    onChange={() => {
                      const next = new Set(chosen);
                      if (!next.delete(index)) next.add(index);
                      setChosen(next);
                    }}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="flex justify-between gap-3">
                      <span className="truncate font-medium">{titleOf(game)}</span>
                      <span className="shrink-0 tnum">{game.result}</span>
                    </span>
                    <span className="block truncate text-[13px] text-ink-3">{[`${moves} move${moves === 1 ? '' : 's'}`, dateOf(game), game.headers.Event].filter((part) => part && part !== '?').join(' · ')}</span>
                    {game.problems.map((problem) => <span key={problem} className="block text-[13px] text-danger">{problem}</span>)}
                  </span>
                </label>
              </li>
            );
          })}
          {found.length > SHOWN && <li className="px-3 py-2 text-[13px] text-ink-3">and {found.length - SHOWN} more, {chosen.has(SHOWN) ? 'which are selected as well' : 'which are not selected'}</li>}
        </ul>
      ) : (
        <div className="mt-6 space-y-5 border-t border-line pt-5">
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (browseName.trim()) follow({ site, what: 'player', name: browseName.trim() });
            }}
          >
            <h3 className="font-medium">Recent games of a player</h3>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <Segmented<Site> label="Site" value={site} onChange={setSite} options={[{ value: 'lichess', label: 'Lichess' }, { value: 'chess.com', label: 'Chess.com' }]} />
              <input aria-label={`Username on ${SITE_NAME[site]}`} value={browseName} onChange={(event) => setBrowseName(event.target.value)} autoComplete="off" spellCheck={false} placeholder="Username" className={`${fieldClass} !w-48`} />
              <Button type="submit" icon={<Users size={16} />} disabled={browseName.trim() === '' || busy !== null}>Show games</Button>
            </div>
          </form>
          <div>
            <h3 className="font-medium">Nothing at hand?</h3>
            <Button className="mt-2" disabled={busy !== null} onClick={loadSamples}>Choose from nine famous games</Button>
          </div>
        </div>
      )}
    </Dialog>
  );
}
