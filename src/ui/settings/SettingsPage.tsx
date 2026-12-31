import { Download, RotateCcw, Trash2, Volume2, X } from 'lucide-react';
import { useEffect, useId, useState, type ReactNode } from 'react';
import { DEFAULT_CLASSIFICATION, type ClassificationConfig } from '@/classification/config';
import { canUseThreads } from '@/engine/transport';
import { STRENGTHS, type Strength } from '@/review/settings';
import { androidApp, isHandheld, isOnHomeScreen } from '@/state/device';
import { useGame } from '@/state/game';
import { useLibrary } from '@/state/library';
import { autoThreads, ENGINE_BASE, useLive } from '@/state/live';
import { autoEngines } from '@/state/reviews';
import { useSettings, type AnimationSpeed, type BoardTheme, type EffectLevel, type ThemeChoice } from '@/state/settings';
import { Button, fieldClass, IconButton, NumberField, Segmented, Select, Toggle } from '../components/controls';
import { Dialog } from '../components/Dialog';
import { downloadFile } from '../download';
import { playSound } from '../sound';
import { showToast } from '../toasts';

function Section({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="grid gap-x-10 gap-y-4 border-t border-line py-7 lg:grid-cols-[15rem_1fr]">
      <div>
        <h2 id={id} className="text-base font-semibold">{title}</h2>
        {note && <p className="mt-1 text-[13px] leading-relaxed text-ink-3">{note}</p>}
      </div>
      <div className="min-w-0 space-y-4">{children}</div>
    </section>
  );
}

function Row({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
      <div className="min-w-0 flex-1 basis-56">
        <p className="font-medium">{label}</p>
        {hint && <p className="text-[13px] leading-snug text-ink-3">{hint}</p>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

const BOARDS: { value: BoardTheme; label: string; colors: [string, string] }[] = [
  { value: 'sage', label: 'Sage', colors: ['#ece2cc', '#7d9168'] },
  { value: 'walnut', label: 'Walnut', colors: ['#ecd8b4', '#a87a50'] },
  { value: 'slate', label: 'Slate', colors: ['#dfe4e8', '#7c93a8'] },
  { value: 'graphite', label: 'Graphite', colors: ['#d3cbbf', '#7a7067'] },
];

interface Limit {
  key: keyof ClassificationConfig;
  label: string;
  hint: string;
  step?: number;
  max?: number;
}
const LIMIT_GROUPS: { title: string; limits: Limit[] }[] = [
  {
    title: 'By expected points lost',
    limits: [
      { key: 'excellent', label: 'Excellent, up to', hint: 'A move that loses less than this' },
      { key: 'good', label: 'Good, up to', hint: '' },
      { key: 'inaccuracy', label: 'Inaccuracy, up to', hint: '' },
      { key: 'mistake', label: 'Mistake, up to', hint: 'Anything that loses more is a blunder' },
      { key: 'bookMaxLoss', label: 'Book, up to', hint: 'A known opening move that loses more is judged like any other move' },
    ],
  },
  {
    title: 'Brilliant',
    limits: [
      { key: 'brilliantMaxLoss', label: 'Largest loss', hint: 'How close to the best move a sacrifice has to be' },
      { key: 'brilliantMinAfter', label: 'Least expected points afterwards', hint: 'A sacrifice in a lost position is not brilliant' },
      { key: 'brilliantMaxAlternative', label: 'Most a quiet move may give', hint: 'With a better quiet move the sacrifice was not needed' },
    ],
  },
  {
    title: 'Great',
    limits: [
      { key: 'greatMinGap', label: 'Gap to the second-best move', hint: 'How much worse every other move has to be' },
      { key: 'greatMaxAlternative', label: 'Most the second-best move may give', hint: 'In a won position the choice is not critical' },
      { key: 'greatMinAfter', label: 'Least expected points afterwards', hint: '' },
    ],
  },
  {
    title: 'Miss and Tricky',
    limits: [
      { key: 'missMinLoss', label: 'Miss: least loss', hint: '' },
      { key: 'missMinGift', label: 'Miss: size of the chance', hint: "What the opponent's last move must have given away" },
      { key: 'trickyMinTrap', label: 'Tricky: cost of the natural answer', hint: 'What the opponent loses by falling for it' },
      { key: 'trickyMinDepth', label: 'Tricky: depth of the right answer', hint: 'Search depth at which the engine finds it', step: 1, max: 30 },
    ],
  },
];

export function SettingsPage() {
  const settings = useSettings();
  const { update, updateGroup, updateClassification, reset } = settings;
  const { engine, live, review, classification } = settings;
  const engineName = useLive((state) => state.engineName);
  const [confirmReset, setConfirmReset] = useState(false);
  const threads = canUseThreads();

  return (
    <div className="page !max-w-[960px]">
      <header className="mb-6 flex items-end justify-between gap-4">
        <h1 className="page-title">Settings</h1>
        <Button look="ghost" icon={<RotateCcw size={15} />} onClick={() => setConfirmReset(true)}>Reset settings</Button>
      </header>

      <Section title="Appearance">
        <Row label="Theme"><Segmented<ThemeChoice> label="Theme" value={settings.theme} onChange={(theme) => update({ theme })} options={[{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }, { value: 'system', label: 'Like the system' }]} /></Row>
        <Row label="Board">
          <div role="radiogroup" aria-label="Board colours" className="flex gap-2">
            {BOARDS.map(({ value, label, colors }) => (
              <button key={value} type="button" role="radio" aria-checked={settings.boardTheme === value} aria-label={label} title={label} onClick={() => update({ boardTheme: value })} className={`grid size-11 grid-cols-2 overflow-hidden rounded-md border-2 ${settings.boardTheme === value ? 'border-primary' : 'border-transparent hover:border-line-strong'}`}>
                {[0, 1, 1, 0].map((index, cell) => <span key={cell} style={{ background: colors[index] }} />)}
              </button>
            ))}
          </div>
        </Row>
        <Row label="Coordinates"><Toggle label="Coordinates" checked={settings.coordinates} onChange={(coordinates) => update({ coordinates })} /></Row>
        <Row label="Show legal moves" hint="Dots on the squares a chosen piece can go to"><Toggle label="Show legal moves" checked={settings.showLegal} onChange={(showLegal) => update({ showLegal })} /></Row>
        <Row label="Piece movement"><Segmented<AnimationSpeed> label="Piece movement" value={settings.animation} onChange={(animation) => update({ animation })} options={[{ value: 'off', label: 'Off' }, { value: 'fast', label: 'Fast' }, { value: 'normal', label: 'Normal' }, { value: 'slow', label: 'Slow' }]} /></Row>
        <Row label="Effects for special moves" hint="Light and sparks for a brilliant move, a flash for a blunder"><Segmented<EffectLevel> label="Effects" value={settings.effects} onChange={(effects) => update({ effects })} options={[{ value: 'full', label: 'Full' }, { value: 'subtle', label: 'Subtle' }, { value: 'off', label: 'Off' }]} /></Row>
      </Section>

      <Section title="Sound">
        <Row label="Sounds"><Toggle label="Sounds" checked={settings.sound} onChange={(sound) => update({ sound })} /></Row>
        <Row label="Volume">
          <div className="flex items-center gap-3">
            <input type="range" aria-label="Volume" min={0} max={1} step={0.05} value={settings.volume} disabled={!settings.sound} onChange={(event) => update({ volume: Number(event.target.value) })} className="w-40 accent-[var(--primary)]" />
            <IconButton label="Try the sound" disabled={!settings.sound} onClick={() => playSound('capture')}><Volume2 size={18} /></IconButton>
          </div>
        </Row>
      </Section>

      <Section title="Review" note="A review looks at every position with several engines side by side. The same game and strength always give the same result.">
        <Row label="Strength" hint={review.strength === 'custom' ? 'Your own depth' : `Depth ${STRENGTHS[review.strength].depth}. Doubtful moves are searched four plies deeper.`}>
          <Select label="Strength" value={review.strength} onChange={(event) => updateGroup('review', { strength: event.target.value as Strength })}>
            {Object.entries(STRENGTHS).map(([value, preset]) => <option key={value} value={value}>{preset.label}, depth {preset.depth}</option>)}
            <option value="custom">Custom</option>
          </Select>
        </Row>
        {review.strength === 'custom' && <Row label="Depth" hint="Each extra ply takes about 40% longer"><NumberField label="Review depth" value={review.depth} min={6} max={40} onChange={(depth) => updateGroup('review', { depth: Math.round(depth) })} /></Row>}
        <Row label="Lines per position" hint="At least two are needed to recognise the only good move"><NumberField label="Lines per position" value={review.lines} min={2} max={6} onChange={(lines) => updateGroup('review', { lines: Math.round(lines) })} /></Row>
        <Row label="Engines side by side" hint={`Each one needs about ${engine.net === 'lite' ? 200 : 600} MB of memory. Automatic uses ${autoEngines(engine.net)} here.`}>
          <Select label="Engines side by side" value={review.engines} onChange={(event) => updateGroup('review', { engines: Number(event.target.value) })}>
            <option value={0}>Automatic</option>
            {[1, 2, 3, 4, 6, 8].map((count) => <option key={count} value={count}>{count}</option>)}
          </Select>
        </Row>
        <Row label="Review at once" hint="Start as soon as a single game is imported"><Toggle label="Review at once" checked={review.auto} onChange={(auto) => updateGroup('review', { auto })} /></Row>
      </Section>

      <Section title="Live engine" note={`${engineName || 'Stockfish 18'}, running on this device.${threads ? '' : ' This page was opened without the headers that threads need, so it uses one thread.'}`}>
        <Row label="Networks" hint={engine.net === 'full' ? 'The official networks of Stockfish 18: 113 MB to load, and 600 MB of memory. Reviews use them too.' : "A small network of 7 MB that needs a third of the memory. Slightly fewer labels agree with Chess.com's. Reviews use it too."}>
          <Segmented<'full' | 'lite'> label="Networks" value={engine.net} onChange={(net) => updateGroup('engine', { net })} options={[{ value: 'full', label: 'Full' }, { value: 'lite', label: 'Lite' }]} />
        </Row>
        <Row label="Depth" hint="0 searches until the position changes"><NumberField label="Live depth" value={live.depth} min={0} max={60} onChange={(depth) => updateGroup('live', { depth: Math.round(depth) })} /></Row>
        <Row label="Time limit in seconds" hint={live.depth === 0 ? 'Not used, because depth 0 searches until the position changes' : 'Some positions take minutes to reach the depth. 0 is no limit.'}>
          <NumberField label="Live time limit" value={live.seconds} min={0} max={3600} onChange={(seconds) => updateGroup('live', { seconds: Math.round(seconds) })} />
        </Row>
        <Row label="Lines"><NumberField label="Live lines" value={live.lines} min={1} max={5} onChange={(lines) => updateGroup('live', { lines: Math.round(lines) })} /></Row>
        <Row label="Threads" hint={threads && engine.net === 'full' ? `Automatic uses ${autoThreads()} here.` : 'Not available with this browser or network'}>
          <Select label="Threads" value={engine.threads} disabled={!threads || engine.net === 'lite'} onChange={(event) => updateGroup('engine', { threads: Number(event.target.value) })}>
            <option value={0}>Automatic</option>
            {[1, 2, 4, 6, 8, 12, 16, 24, 32].filter((count) => count <= Math.max(2, navigator.hardwareConcurrency || 2)).map((count) => <option key={count} value={count}>{count}</option>)}
          </Select>
        </Row>
        <Row label="Memory for positions">
          <Select label="Memory for positions" value={engine.hashMb} onChange={(event) => updateGroup('engine', { hashMb: Number(event.target.value) })}>
            {[16, 32, 64, 128, 256, 512].map((size) => <option key={size} value={size}>{size} MB</option>)}
          </Select>
        </Row>
        <Row label="Arrow for the best move"><Toggle label="Arrow for the best move" checked={live.arrow} onChange={(arrow) => updateGroup('live', { arrow })} /></Row>
      </Section>

      <Section title="Classification" note="Expected points run from 0 (lost) to 1 (won). The stronger the players of a game, the more the same evaluation counts. The first four limits are the ones Chess.com publishes. Changes apply to all reviewed games at once, without a new analysis.">
        {LIMIT_GROUPS.map((group) => (
          <fieldset key={group.title} className="space-y-3">
            <legend className="mb-2 font-semibold">{group.title}</legend>
            {group.limits.map(({ key, label, hint, step = 0.01, max = 1 }) => (
              <div key={key} className="flex items-center justify-between gap-6">
                <div className="min-w-0">
                  <p>{label}</p>
                  {hint && <p className="text-[13px] text-ink-3">{hint}</p>}
                </div>
                <NumberField label={`${group.title}: ${label}`} value={classification[key]} min={step === 1 ? 1 : 0} max={max} step={step} onChange={(value) => updateClassification({ [key]: value })} />
              </div>
            ))}
          </fieldset>
        ))}
        <Button icon={<RotateCcw size={15} />} onClick={() => updateClassification(DEFAULT_CLASSIFICATION)}>Back to the standard limits</Button>
      </Section>

      <Section title="You" note="Used on this device only: to turn the board to your side, to look up your games, and to find your recurring mistakes.">
        <Names />
        <Row label="Chess.com username" hint="Lets you import your own games from a link alone">
          <input aria-label="Chess.com username" defaultValue={settings.chessComName} onBlur={(event) => update({ chessComName: event.target.value.trim() })} autoComplete="off" spellCheck={false} className={`!w-56 ${fieldClass}`} />
        </Row>
      </Section>

      <DataSection />

      <Section title="About">
        <div className="space-y-2 leading-relaxed text-ink-2">
          <p>Chess Review Studio works on your own device. It contacts Lichess or Chess.com only when you import a game from them, and it is not connected with either of them.</p>
          <p>The engine is Stockfish 18 by the Stockfish developers, in the WebAssembly port by Nathan Rugg, under the <Outside href={`${ENGINE_BASE}engine/COPYING.txt`}>GNU General Public License, version 3</Outside>. Here is <Outside href="https://github.com/nmrugg/stockfish.js">its source code</Outside>.</p>
          <p>The <Outside href="https://github.com/blackburn2918/chess-review-studio">source code of this app</Outside> comes with a list of everything else that it uses. Classes, accuracy and the performance estimate are this app's own calculations from published formulas. They will differ from what other sites show.</p>
        </div>
      </Section>

      {confirmReset && (
        <Dialog title="Reset settings?" onClose={() => setConfirmReset(false)} width={420} footer={<><Button onClick={() => setConfirmReset(false)}>Cancel</Button><Button look="primary" onClick={() => { reset(); setConfirmReset(false); showToast('Settings are back to standard.'); }}>Reset</Button></>}>
          <p className="text-ink-2">All settings go back to their standard values. Your names and your games stay.</p>
        </Dialog>
      )}
    </div>
  );
}

function Outside({ href, children }: { href: string; children: ReactNode }) {
  return <a href={href} target="_blank" rel="noreferrer" className="underline decoration-line-strong underline-offset-2 hover:text-ink">{children}</a>;
}

function Names() {
  const { names, update } = useSettings();
  const [name, setName] = useState('');
  const add = () => {
    const next = name.trim();
    if (next && !names.includes(next)) update({ names: [...names, next] });
    setName('');
  };
  return (
    <div>
      <p className="font-medium">Your names</p>
      <p className="text-[13px] text-ink-3">As they appear in your games: usernames, and your real name for tournament games</p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {names.map((entry) => (
          <span key={entry} className="inline-flex h-9 items-center gap-1 rounded-md border border-line bg-raised pl-3">
            {entry}
            <IconButton label={`Remove ${entry}`} className="!size-8" onClick={() => update({ names: names.filter((other) => other !== entry) })}><X size={14} /></IconButton>
          </span>
        ))}
        <form className="flex gap-2" onSubmit={(event) => { event.preventDefault(); add(); }}>
          <input aria-label="Add a name" placeholder="Add a name" value={name} onChange={(event) => setName(event.target.value)} autoComplete="off" spellCheck={false} className={`!w-44 ${fieldClass}`} />
          <Button type="submit" disabled={name.trim() === ''}>Add</Button>
        </form>
      </div>
    </div>
  );
}

/** Safari does this to every page, but not to those on the Home Screen. */
const HOME_SCREEN_NOTE = ' On an iPhone or iPad, put this page on the Home Screen and import your games there: Safari deletes the data of a page after seven days of use without a visit.';

function DataSection() {
  const { games, remove } = useLibrary();
  const [confirming, setConfirming] = useState(false);
  const [usage, setUsage] = useState<string | null>(null);
  const count = games?.length ?? 0;

  useEffect(() => {
    // Asks the browser not to clear the library when space runs low. It may say no.
    void navigator.storage?.persist?.();
    void navigator.storage?.estimate?.().then(({ usage: bytes = 0 }) => setUsage(`${(bytes / 1e6).toFixed(bytes < 1e7 ? 1 : 0)} MB`));
  }, [count]);

  return (
    <Section title="Your games" note={`Games and reviews are stored in this browser. Clearing the browser's data for this page deletes them, so keep an export of what matters.${isHandheld() && !isOnHomeScreen() && !androidApp() ? HOME_SCREEN_NOTE : ''}`}>
      <Row label={`${count} ${count === 1 ? 'game' : 'games'} in the library`} hint={usage ? `${usage} used` : undefined}>
        <div className="flex gap-2">
          <Button icon={<Download size={16} />} disabled={count === 0} onClick={() => downloadFile('chess-review-studio.pgn', (games ?? []).map((game) => game.pgn).join('\n'), 'application/x-chess-pgn')}>Export all</Button>
          <Button look="danger" icon={<Trash2 size={15} />} disabled={count === 0} onClick={() => setConfirming(true)}>Delete all</Button>
        </div>
      </Row>
      {confirming && (
        <Dialog
          title={`Delete all ${count} games?`}
          onClose={() => setConfirming(false)}
          width={440}
          footer={
            <>
              <Button onClick={() => setConfirming(false)}>Cancel</Button>
              <Button
                look="danger"
                onClick={() => {
                  void remove((games ?? []).map((game) => game.id)).then(() => useGame.getState().newGame());
                  setConfirming(false);
                }}
              >
                Delete all games
              </Button>
            </>
          }
        >
          <p className="text-ink-2">Every game and every review will be removed from this device. This cannot be undone.</p>
        </Dialog>
      )}
    </Section>
  );
}
