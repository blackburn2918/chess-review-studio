import { Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { GameResult } from '@/chess/pgn';
import { gameNodes } from '@/chess/tree';
import { saveToLibrary, useGame } from '@/state/game';
import { Button, fieldClass, Select } from '../components/controls';
import { Dialog } from '../components/Dialog';
import { showToast } from '../toasts';

const FIELDS: { tag: string; label: string; wide?: boolean; hint?: string }[] = [
  { tag: 'White', label: 'White' },
  { tag: 'WhiteElo', label: 'Rating' },
  { tag: 'Black', label: 'Black' },
  { tag: 'BlackElo', label: 'Rating' },
  { tag: 'Event', label: 'Event', wide: true },
  { tag: 'Site', label: 'Place', wide: true },
  { tag: 'Date', label: 'Date', hint: '2026.12.24' },
  { tag: 'Round', label: 'Round' },
];
const RESULTS: { value: GameResult; label: string }[] = [
  { value: '1-0', label: 'White won' },
  { value: '0-1', label: 'Black won' },
  { value: '1/2-1/2', label: 'Draw' },
  { value: '*', label: 'Not finished' },
];

/** Who played, where, when, and how it ended. Saving also puts a new game into the library. */
export function DetailsDialog({ onClose }: { onClose: () => void }) {
  const { info, tree, setInfo, deleteLine } = useGame();
  const [headers, setHeaders] = useState(info.headers);
  const [result, setResult] = useState(info.result);
  const last = gameNodes(tree).at(-1)!;

  const save = async (event: FormEvent) => {
    event.preventDefault();
    const filled = Object.entries(headers).map(([tag, value]) => [tag, value.trim()] as const).filter(([, value]) => value !== '');
    setInfo({ headers: { ...Object.fromEntries(filled), Result: result }, result });
    onClose();
    if (info.recordId === null && last.move) {
      await saveToLibrary();
      showToast('Saved in your library.');
    }
  };

  return (
    <Dialog title="Game details" onClose={onClose}>
      <form onSubmit={(event) => void save(event)}>
        <div className="grid grid-cols-[1fr_7rem] gap-3">
          {FIELDS.map(({ tag, label, wide, hint }) => (
            <label key={tag} className={`block text-[13px] text-ink-2 ${wide ? 'col-span-2' : ''}`}>
              {label}
              <input
                value={headers[tag] === '?' ? '' : (headers[tag] ?? '')}
                onChange={(event) => setHeaders({ ...headers, [tag]: event.target.value })}
                placeholder={hint}
                inputMode={tag.endsWith('Elo') ? 'numeric' : undefined}
                className={`mt-1 text-sm text-ink ${fieldClass}`}
              />
            </label>
          ))}
          <label className="col-span-2 block text-[13px] text-ink-2">
            Result
            <Select label="Result" value={result} onChange={(event) => setResult(event.target.value as GameResult)} className="mt-1 block w-full text-sm">
              {RESULTS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </Select>
          </label>
        </div>
        <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
          {info.site === 'manual' && last.move && (
            <Button look="danger" icon={<Trash2 size={15} />} className="mr-auto" onClick={() => deleteLine(last.id)}>Take back {last.move.san}</Button>
          )}
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" look="primary">{info.recordId === null ? 'Save to library' : 'Save'}</Button>
        </div>
      </form>
    </Dialog>
  );
}
