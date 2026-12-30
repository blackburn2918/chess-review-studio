import { Download, FilePlus2, FolderInput, PenLine } from 'lucide-react';
import { dateOf, titleOf } from '@/library/record';
import { useAnalysis } from '@/state/analysis';
import { useGame } from '@/state/game';
import { IconButton } from '../components/controls';
import { useDialogs } from '../dialogStore';

/** Title of the open game and what can be done with it as a whole. */
export function GameHeader() {
  const info = useGame((state) => state.info);
  const { opening, line } = useAnalysis();
  const open = useDialogs((state) => state.open);
  const record = { headers: info.headers };
  const event = info.headers.Event && !/^\?*$/.test(info.headers.Event) ? info.headers.Event : '';
  const subtitle = [opening ? `${opening.eco} ${opening.name}` : '', [event, dateOf(record)].filter(Boolean).join(', ')].filter(Boolean).join(' · ');
  const isBlank = info.recordId === null && line.moves.length === 0;

  return (
    <header className="flex items-center gap-1 border-b border-line py-2.5 pr-2 pl-4">
      <div className="min-w-0 flex-1">
        <h1 className="truncate font-serif text-[19px] leading-tight font-semibold">{isBlank ? 'New game' : titleOf(record)}</h1>
        <p className="mt-0.5 truncate text-[13px] text-ink-3" title={subtitle}>{subtitle || (isBlank ? 'Move the pieces of both sides to enter a game' : 'Unknown opening')}</p>
      </div>
      <IconButton label="Import games" shortcut="I" onClick={() => open('import')}><FolderInput size={18} /></IconButton>
      <IconButton label="New game" shortcut="N" onClick={() => open('new-game')}><FilePlus2 size={18} /></IconButton>
      <IconButton label="Edit game details" onClick={() => open('details')}><PenLine size={17} /></IconButton>
      <IconButton label="Export" shortcut="X" disabled={line.moves.length === 0} onClick={() => open('export')}><Download size={18} /></IconButton>
    </header>
  );
}
