import { useMemo, useState } from 'react';
import { parseFen, START_FEN } from '@/chess/position';
import { saveToLibrary, useGame } from '@/state/game';
import { openPage } from '@/state/route';
import { Button, fieldClass, Segmented, Toggle } from '../components/controls';
import { Dialog } from '../components/Dialog';
import { MiniBoard } from '../components/MiniBoard';

/** Clears the board for a new game, from the usual starting position or from any legal one. */
export function NewGameDialog({ onClose }: { onClose: () => void }) {
  const { info, tree } = useGame();
  const [from, setFrom] = useState<'start' | 'fen'>('start');
  const [text, setText] = useState('');
  const [keep, setKeep] = useState(true);
  const hasUnsaved = info.recordId === null && tree.nextId > 1;

  const parsed = useMemo(() => (text.trim() === '' ? null : parseFen(text)), [text]);
  const fen = from === 'start' ? START_FEN : parsed?.ok ? parsed.fen : null;

  const start = async () => {
    if (!fen) return;
    if (hasUnsaved && keep) await saveToLibrary();
    useGame.getState().newGame(fen);
    openPage('analysis');
    onClose();
  };

  return (
    <Dialog
      title="New game"
      onClose={onClose}
      footer={<><Button onClick={onClose}>Cancel</Button><Button look="primary" disabled={!fen} onClick={() => void start()}>Start</Button></>}
    >
      <div className="flex flex-col gap-5 sm:flex-row">
        <div className="min-w-0 flex-1 space-y-4">
          <Segmented label="Starting position" value={from} onChange={setFrom} options={[{ value: 'start', label: 'Usual start' }, { value: 'fen', label: 'Own position' }]} />
          {from === 'fen' && (
            <label className="block text-[13px]">
              Position in FEN notation
              <input value={text} onChange={(event) => setText(event.target.value)} autoFocus spellCheck={false} placeholder="8/8/4k3/8/8/4K3/4P3/8 w - -" className={`mt-1 font-mono text-[13px] ${fieldClass}`} />
              {parsed && !parsed.ok && <span role="alert" className="mt-1 block text-danger">{parsed.error}.</span>}
            </label>
          )}
          <p className="text-ink-2">Move the pieces of both sides to enter a game. You can take a move back with the left arrow key and try something else: the first line you play stays the game, the others become side lines.</p>
          {hasUnsaved && (
            <label className="flex items-center gap-3">
              <Toggle label="Keep the moves that are on the board now" checked={keep} onChange={setKeep} />
              Keep the moves that are on the board now
            </label>
          )}
        </div>
        <MiniBoard fen={fen ?? '8/8/8/8/8/8/8/8 w - - 0 1'} className="w-44 shrink-0 self-start" />
      </div>
    </Dialog>
  );
}
