import { Dialog } from '../components/Dialog';

const GROUPS: { title: string; keys: [keys: string[], action: string][] }[] = [
  {
    title: 'Moving through a game',
    keys: [
      [['←', '→'], 'One move back or forward'],
      [['Home', 'End'], 'First or last position'],
      [['↑', '↓'], 'Previous or next alternative'],
      [['Space'], 'Play through the game, or pause'],
      [['Esc'], 'Leave a side line'],
    ],
  },
  {
    title: 'Board and engine',
    keys: [
      [['F'], 'Flip the board'],
      [['B'], 'Show the best move instead'],
      [['E'], 'Live engine on or off'],
      [['R'], 'Review the game'],
      [['M'], 'Sound on or off'],
    ],
  },
  {
    title: 'Games',
    keys: [
      [['I'], 'Import games'],
      [['N'], 'New game'],
      [['X'], 'Export'],
      [['?'], 'This list'],
    ],
  },
  {
    title: 'Drawing on the board with the right mouse button',
    keys: [
      [['Drag'], 'Arrow'],
      [['Click'], 'Circle'],
      [['Shift', 'Alt', 'Ctrl'], 'Red, blue or yellow instead of green'],
    ],
  },
];

export function ShortcutsDialog({ onClose }: { onClose: () => void }) {
  return (
    <Dialog title="Keyboard and mouse" onClose={onClose} width={640}>
      <div className="grid gap-x-10 gap-y-6 sm:grid-cols-2">
        {GROUPS.map((group) => (
          <section key={group.title}>
            <h3 className="mb-2 font-semibold">{group.title}</h3>
            <dl className="space-y-2">
              {group.keys.map(([keys, action]) => (
                <div key={action} className="flex items-baseline gap-3">
                  <dt className="flex w-28 shrink-0 gap-1">{keys.map((key) => <kbd key={key} className="rounded-[4px] border border-line-strong bg-raised px-1.5 py-px font-sans text-xs font-semibold">{key}</kbd>)}</dt>
                  <dd className="text-ink-2">{action}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </Dialog>
  );
}
