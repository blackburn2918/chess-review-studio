import { useDialogs } from '../dialogStore';
import { DetailsDialog } from './DetailsDialog';
import { ExportDialog } from './ExportDialog';
import { ImportDialog } from './ImportDialog';
import { NewGameDialog } from './NewGameDialog';
import { ShortcutsDialog } from './ShortcutsDialog';

export function Dialogs() {
  const { current, dropped, close } = useDialogs();
  switch (current) {
    case 'import': return <ImportDialog dropped={dropped} onClose={close} />;
    case 'new-game': return <NewGameDialog onClose={close} />;
    case 'details': return <DetailsDialog onClose={close} />;
    case 'export': return <ExportDialog onClose={close} />;
    case 'shortcuts': return <ShortcutsDialog onClose={close} />;
    case null: return null;
  }
}
