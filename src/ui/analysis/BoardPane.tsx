import { ChevronFirst, ChevronLast, ChevronLeft, ChevronRight, FlipVertical2, Pause, Pencil, Play, Volume2, VolumeX } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { parseUci } from '@/chess/position';
import { nodeOf } from '@/chess/tree';
import { useAnalysis, useCurrentVerdict, usePositionView } from '@/state/analysis';
import { currentNode, useGame } from '@/state/game';
import { ANIMATION_MS, useSettings } from '@/state/settings';
import { Board } from '../board/Board';
import type { Shape } from '../board/shapes';
import { classColor, NOTABLE } from '../components/classes';
import { IconButton } from '../components/controls';
import { MoveEffect } from '../effects/MoveEffect';
import { playSound, soundFor } from '../sound';
import { useShortcuts } from '../useShortcuts';
import { EvalBar } from './EvalBar';
import { PlayerStrip } from './PlayerStrip';
import { ResizeHandle } from './ResizeHandle';

const PLAY_EVERY_MS = 1300;
const NO_MARKERS: Shape[] = [];

export function BoardPane() {
  const node = useGame(currentNode);
  const { tree, orientation, arrival, visit, play, goTo, forward, back, first, last, flip, setMarkers } = useGame();
  const settings = useSettings();
  const { config } = useAnalysis();
  const { lines } = usePositionView();
  const current = useCurrentVerdict();
  const [playing, setPlaying] = useState(false);
  const [drawing, setDrawing] = useState(false);

  const kind = current?.verdict.kind;
  const moved = arrival === 'played' || arrival === 'forward' || arrival === 'jump';

  useEffect(() => {
    if (!node.move || !(arrival === 'played' || arrival === 'forward')) return;
    playSound(soundFor(node.move));
    // Classes are only announced while going through a reviewed game, not while trying out moves.
    if (arrival === 'forward' && current?.source === 'review' && (kind === 'brilliant' || kind === 'great' || kind === 'blunder')) playSound(kind, 0.12);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one sound per visit, not per update of the verdict
  }, [visit]);

  useEffect(() => {
    if (!playing) return;
    // Moves worth looking at stay on the board a little longer.
    const timer = setTimeout(
      () => {
        forward();
        if (!currentNode(useGame.getState()).children[0]) setPlaying(false);
      },
      PLAY_EVERY_MS + (kind && NOTABLE.has(kind) ? 900 : 0),
    );
    return () => clearTimeout(timer);
  }, [playing, node, forward, kind]);

  const hints = useMemo((): Shape[] => {
    const best = settings.live.arrow ? lines[0]?.pv[0] : undefined;
    const move = best ? parseUci(best) : null;
    return move ? [{ from: move.from, to: move.to, color: 'green' }] : [];
  }, [lines, settings.live.arrow]);

  const onMove = useCallback(
    (move: Parameters<typeof play>[0]) => {
      setPlaying(false);
      play(move);
    },
    [play],
  );
  const onIllegal = useCallback(() => playSound('illegal'), []);
  const step = (action: () => void) => () => {
    setPlaying(false);
    action();
  };
  const top = orientation === 'w' ? 'b' : 'w';
  const siblings = node.parent === null ? [] : nodeOf(tree, node.parent).children;
  /** Without alternatives the up and down keys scroll the page as usual. */
  const toSibling = (offset: number) => {
    const next = siblings[siblings.indexOf(node.id) + offset];
    return siblings.length > 1 ? step(() => next && goTo(next, 'jump')) : undefined;
  };

  useShortcuts({
    ArrowRight: step(forward),
    ArrowLeft: step(back),
    ArrowDown: toSibling(1),
    ArrowUp: toSibling(-1),
    Home: step(first),
    End: step(last),
    ' ': () => setPlaying(!playing && node.children.length > 0),
    f: flip,
    m: () => settings.update({ sound: !settings.sound }),
  });

  return (
    <section aria-label="Board" className="board-column">
      <PlayerStrip color={top} />
      <div className="board-frame">
        <EvalBar score={lines[0]?.score ?? null} orientation={orientation} curve={config.curve} />
        <div className="relative min-w-0 flex-1" style={{ containerType: 'inline-size' }}>
          <Board
            fen={node.fen}
            orientation={orientation}
            lastMove={node.move}
            lastMoveColor={kind && NOTABLE.has(kind) ? classColor(kind) : undefined}
            onMove={onMove}
            onIllegal={onIllegal}
            shapes={node.markers ?? NO_MARKERS}
            onShapesChange={setMarkers}
            hints={hints}
            drawColor={drawing ? 'green' : null}
            animationMs={ANIMATION_MS[settings.animation]}
            showLegal={settings.showLegal}
            showCoordinates={settings.coordinates}
          >
            {node.move && kind && (
              <MoveEffect key={`${visit}-${kind}`} kind={kind} square={node.move.to} orientation={orientation} level={settings.effects} animate={moved && current?.source === 'review'} />
            )}
          </Board>
          <ResizeHandle />
        </div>
      </div>
      <PlayerStrip color={orientation} />
      <div className="flex items-center gap-1" role="toolbar" aria-label="Move navigation">
        <IconButton label="First position" shortcut="Home" onClick={step(first)} disabled={node.parent === null}><ChevronFirst size={20} /></IconButton>
        <IconButton label="Previous move" shortcut="←" onClick={step(back)} disabled={node.parent === null}><ChevronLeft size={22} /></IconButton>
        <IconButton label={playing ? 'Pause' : 'Play through the game'} shortcut="Space" onClick={() => setPlaying(!playing)} disabled={!node.children[0] && !playing} className="!w-12 bg-raised">
          {playing ? <Pause size={18} /> : <Play size={18} />}
        </IconButton>
        <IconButton label="Next move" shortcut="→" onClick={step(forward)} disabled={!node.children[0]}><ChevronRight size={22} /></IconButton>
        <IconButton label="Last position" shortcut="End" onClick={step(last)} disabled={!node.children[0]}><ChevronLast size={20} /></IconButton>
        <span className="flex-1" />
        <IconButton label={drawing ? 'Stop drawing' : 'Draw arrows'} active={drawing} onClick={() => setDrawing(!drawing)}><Pencil size={17} /></IconButton>
        <IconButton label={settings.sound ? 'Mute' : 'Unmute'} shortcut="M" onClick={() => settings.update({ sound: !settings.sound })}>
          {settings.sound ? <Volume2 size={18} /> : <VolumeX size={18} />}
        </IconButton>
        <IconButton label="Flip board" shortcut="F" onClick={flip}><FlipVertical2 size={18} /></IconButton>
      </div>
    </section>
  );
}
