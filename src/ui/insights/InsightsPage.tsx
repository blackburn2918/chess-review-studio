import { useMemo, useState } from 'react';
import { Area, AreaChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { PIECE_NAME } from '@/chess/board';
import { PHASES } from '@/chess/phases';
import { THEMES } from '@/classification/explain';
import { findInsights, frequentPlayers, type Insights, type RecurringMistake } from '@/library/insights';
import { fold } from '@/library/search';
import { titleOf } from '@/library/record';
import type { GameRecord } from '@/library/types';
import { library, useLibrary } from '@/state/library';
import { useGame } from '@/state/game';
import { openPage } from '@/state/route';
import { useSettings } from '@/state/settings';
import { Button } from '../components/controls';
import { percent } from '../components/format';

const PHASE_NAME = { opening: 'Opening', middlegame: 'Middlegame', endgame: 'Endgame' } as const;
const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? '' : 's'}`;

/** Mistakes that keep coming back, over all reviewed games of one player. */
export function InsightsPage() {
  const games = useLibrary((state) => state.games);
  const { names, update } = useSettings();
  const players = useMemo(() => frequentPlayers(games ?? []), [games]);
  // Without a saved name, the player with the most reviewed games is the best guess.
  const [picked, setPicked] = useState<string | null>(null);
  const name = picked ?? names[0] ?? players[0]?.name ?? '';
  const isOwn = names.some((own) => fold(own) === fold(name));
  const insights = useMemo(() => findInsights(games ?? [], isOwn ? names : name ? [name] : []), [games, name, names, isOwn]);
  const reviewed = (games ?? []).filter((game) => game.review !== null).length;

  if (games !== null && reviewed === 0) {
    return (
      <div className="page">
        <h1 className="page-title">Insights</h1>
        <p className="mt-6 font-serif text-lg">There is nothing to compare yet.</p>
        <p className="mt-1 max-w-lg text-ink-2">Review a few games of the same player. This page then shows which kinds of mistakes come back, in which phase of the game, and in which openings.</p>
        <Button look="primary" className="mt-4" onClick={() => openPage('library')}>Go to the library</Button>
      </div>
    );
  }

  return (
    <div className="page">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="page-title">Insights</h1>
          <p className="text-ink-3">{plural(insights.games, 'reviewed game')} of {name || 'all players'}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 text-ink-2">
            Player
            <select value={name} onChange={(event) => setPicked(event.target.value)} className="h-9 max-w-60 rounded-md border border-line bg-raised px-2.5 pr-7 text-ink hover:border-line-strong">
              {[...new Set([...names, ...players.map((player) => player.name)])].map((option) => <option key={option}>{option}</option>)}
            </select>
          </label>
          {name && !isOwn && <Button onClick={() => update({ names: [...names, name] })}>This is me</Button>}
        </div>
      </header>

      {insights.games > 0 && (
        <>
          <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-4">
            <Figure label="Average accuracy" value={percent(insights.accuracy)} />
            <Figure label="Errors per 100 moves" value={insights.moves > 0 ? ((100 * insights.errors) / insights.moves).toFixed(1) : '–'} />
            <Figure label="Moves reviewed" value={String(insights.moves)} />
            <Figure label="Errors under 30 seconds" value={insights.timePressure ? `${Math.round(100 * insights.timePressure.share)}%` : '–'} hint={insights.timePressure ? `of ${insights.timePressure.known} with a known clock` : 'needs games with clock times'} />
          </dl>

          <div className="mt-7 grid gap-3.5 lg:grid-cols-[1.5fr_1fr]">
            <section className="dock-card" aria-label="Recurring mistakes">
              <h2 className="dock-title">Recurring mistakes</h2>
              <RecurringMistakes insights={insights} games={games ?? []} />
            </section>
            <div className="flex flex-col gap-3.5">
              <section className="dock-card" aria-label="By phase">
                <h2 className="dock-title">Errors per 100 moves, by phase</h2>
                <Bars rows={PHASES.map((phase) => ({ label: PHASE_NAME[phase], value: insights.phases[phase].rate, text: insights.phases[phase].moves > 0 ? insights.phases[phase].rate.toFixed(1) : '–', note: plural(insights.phases[phase].moves, 'move') }))} />
              </section>
              <section className="dock-card" aria-label="By piece">
                <h2 className="dock-title">Which piece was moved</h2>
                <Bars rows={insights.pieces.map(({ piece, errors }) => ({ label: PIECE_NAME[piece][0]!.toUpperCase() + PIECE_NAME[piece].slice(1), value: errors, text: String(errors), note: '' }))} />
              </section>
            </div>
          </div>

          <div className="mt-3.5 grid gap-3.5 lg:grid-cols-[1.5fr_1fr]">
            <section className="dock-card" aria-label="Accuracy over time">
              <h2 className="dock-title flex justify-between gap-3">
                Accuracy, game by game
                <span className="text-[13px] font-normal text-ink-3">dashed line: average {percent(insights.accuracy)}</span>
              </h2>
              <AccuracyTrend insights={insights} games={games ?? []} />
            </section>
            <section className="dock-card" aria-label="Openings">
              <h2 className="dock-title">Openings</h2>
              <table className="w-full text-[13.5px]">
                <thead className="text-ink-3"><tr><th scope="col" className="pb-1 text-left font-normal">Family</th><th scope="col" className="pb-1 text-right font-normal">Games</th><th scope="col" className="pb-1 text-right font-normal">Score</th><th scope="col" className="pb-1 text-right font-normal">Accuracy</th></tr></thead>
                <tbody>
                  {insights.openings.slice(0, 8).map((opening) => (
                    <tr key={opening.name}>
                      <th scope="row" className="py-1 pr-2 text-left font-normal">{opening.name}</th>
                      <td className="text-right tnum">{opening.games}</td>
                      <td className="text-right tnum">{opening.score === null ? '–' : `${Math.round(100 * opening.score)}%`}</td>
                      <td className="text-right font-semibold tnum">{percent(opening.accuracy)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          </div>
        </>
      )}
    </div>
  );
}

function Figure({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div>
      <dt className="text-[13px] text-ink-2">{label}</dt>
      <dd className="mt-0.5 text-3xl font-semibold">{value}</dd>
      {hint && <dd className="text-xs text-ink-3">{hint}</dd>}
    </div>
  );
}

function Bars({ rows }: { rows: { label: string; value: number; text: string; note: string }[] }) {
  const most = Math.max(...rows.map((row) => row.value), 1e-9);
  return (
    <ul className="space-y-2.5">
      {rows.map((row) => (
        <li key={row.label} className="grid grid-cols-[6.5rem_1fr_3rem] items-center gap-2.5 text-[13.5px]" title={row.note || undefined}>
          <span className="truncate text-ink-2">{row.label}</span>
          <span className="h-2.5"><span className="block h-full rounded-r-[4px] bg-ink-2" style={{ width: `${(100 * row.value) / most}%`, minWidth: row.value > 0 ? 3 : 0 }} /></span>
          <span className="text-right font-semibold tnum">{row.text}</span>
        </li>
      ))}
    </ul>
  );
}

/** Kinds of mistakes, the most expensive first, each with examples that open on the board. */
function RecurringMistakes({ insights, games }: { insights: Insights; games: readonly GameRecord[] }) {
  const [openTheme, setOpenTheme] = useState<string | null>(null);
  if (insights.recurring.length === 0) return <p className="text-ink-3">No errors in the reviewed games.</p>;
  const most = Math.max(...insights.recurring.map((mistake) => mistake.cost));
  const show = async (example: RecurringMistake['examples'][number]) => {
    const record = await library.get(example.gameId);
    if (!record) return;
    // The position before the move, so that the player can try to find the better one.
    useGame.getState().openRecord(record, { ply: example.ply - 1 });
    openPage('analysis');
  };
  return (
    <>
      <p className="mb-3 text-[13px] text-ink-3">The length of a bar is what these mistakes cost in total, in expected points: 1.0 is one game thrown from won to lost.</p>
      <ul>
        {insights.recurring.map((mistake) => {
          const isOpen = openTheme === mistake.theme;
          return (
            <li key={mistake.theme} className="border-t border-line first:border-t-0">
              <button type="button" aria-expanded={isOpen} onClick={() => setOpenTheme(isOpen ? null : mistake.theme)} className="block w-full rounded-md px-1.5 py-2.5 text-left hover:bg-raised">
                <span className="flex items-baseline justify-between gap-3">
                  <span className="font-medium">{THEMES[mistake.theme]}</span>
                  <span className="shrink-0 text-[13px] text-ink-3">{mistake.count === 1 ? 'once' : mistake.count === 2 ? 'twice' : `${mistake.count} times`}{mistake.games > 1 && ` in ${mistake.games} games`}</span>
                </span>
                <span className="mt-1.5 flex items-center gap-2.5">
                  <span className="h-2.5 flex-1"><span className="block h-full rounded-r-[4px] bg-ink-2" style={{ width: `${(100 * mistake.cost) / most}%`, minWidth: 3 }} /></span>
                  <span className="w-10 text-right font-semibold tnum">{mistake.cost.toFixed(1)}</span>
                </span>
              </button>
              {isOpen && (
                <ul className="mb-3 ml-1.5 space-y-0.5 border-l border-line pl-3">
                  {mistake.examples.map((example) => {
                    const game = games.find((entry) => entry.id === example.gameId);
                    return (
                      <li key={`${example.gameId}-${example.ply}`}>
                        <button type="button" onClick={() => void show(example)} className="flex w-full flex-wrap gap-x-3 rounded-md px-2 py-1 text-left text-[13.5px] hover:bg-raised">
                          <span className="font-semibold">{example.played}</span>
                          <span className="text-ink-2">better was {example.best}</span>
                          <span className="ml-auto text-ink-3">{game ? titleOf(game) : ''}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}

function AccuracyTrend({ insights, games }: { insights: Insights; games: readonly GameRecord[] }) {
  const points = insights.trend.map((entry, index) => {
    const game = games.find((record) => record.id === entry.gameId);
    return { index: index + 1, accuracy: entry.accuracy, title: game ? titleOf(game) : '', date: entry.date };
  });
  if (points.length < 2) return <p className="text-ink-3">Two or more games are needed to draw a line.</p>;
  const lowest = Math.max(0, Math.floor(Math.min(...points.map((point) => point.accuracy)) / 10) * 10);
  const ticks = Array.from({ length: (100 - lowest) / 10 + 1 }, (_, index) => lowest + index * 10);
  return (
    <div className="h-52" role="figure" aria-label={`Accuracy of ${points.length} games, from ${percent(points[0]!.accuracy)} to ${percent(points.at(-1)!.accuracy)}`}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={points} accessibilityLayer={false} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
          <XAxis dataKey="index" type="number" domain={[1, points.length]} allowDecimals={false} tick={{ fill: 'var(--ink-3)', fontSize: 11 }} tickLine={false} axisLine={{ stroke: 'var(--line)' }} height={22} />
          <YAxis domain={[lowest, 100]} ticks={ticks} tick={{ fill: 'var(--ink-3)', fontSize: 11 }} tickLine={false} axisLine={false} width={34} />
          {insights.accuracy !== null && (
            <ReferenceLine y={insights.accuracy} stroke="var(--ink-3)" strokeWidth={1.5} strokeDasharray="6 4" />
          )}
          <Tooltip
            isAnimationActive={false}
            cursor={{ stroke: 'var(--ink-3)', strokeWidth: 1 }}
            content={({ active, payload }) => {
              const point = payload?.[0]?.payload as (typeof points)[number] | undefined;
              return active && point ? (
                <div className="rounded-md border border-line-strong bg-raised px-3 py-2 text-[13px] shadow-pop"><p className="font-semibold">{percent(point.accuracy)}</p><p className="text-ink-2">{point.title}</p><p className="text-ink-3">{point.date}</p></div>
              ) : null;
            }}
          />
          <Area dataKey="accuracy" type="linear" stroke="var(--ink)" strokeWidth={2} fill="var(--ink)" fillOpacity={0.1} isAnimationActive={false} dot={{ r: 4, fill: 'var(--ink)', stroke: 'var(--surface)', strokeWidth: 2 }} activeDot={{ r: 5, fill: 'var(--ink)', stroke: 'var(--surface)', strokeWidth: 2 }} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
