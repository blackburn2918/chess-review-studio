import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import { PIECE_NAME } from '@/chess/board';
import { positionStatus, resolveMove, type Color, type MoveRequest, type PieceSymbol, type Square } from '@/chess/position';
import './board.css';
import { cellOf, cellTransform, squareAt } from './geometry';
import { firstFrame, nextFrame, type BoardPiece } from './motion';
import { PieceIcon } from './PieceArt';
import { PromotionPicker } from './PromotionPicker';
import { ShapeLayer } from './ShapeLayer';
import { colorFromModifiers, toggleShape, type Shape, type ShapeColor } from './shapes';

interface Props {
  fen: string;
  orientation: Color;
  lastMove?: { from: Square; to: Square } | null;
  /** Colour of the last-move squares; the review uses the colour of the move's class. */
  lastMoveColor?: string | undefined;
  onMove?: ((move: MoveRequest) => void) | undefined;
  onIllegal?: (() => void) | undefined;
  /** Arrows and circles drawn by the user. */
  shapes?: readonly Shape[];
  onShapesChange?: ((shapes: Shape[]) => void) | undefined;
  /** Arrows drawn by the app, such as the engine's best move. */
  hints?: readonly Shape[];
  /** When set, a plain drag draws in this colour instead of moving pieces (for touch screens). */
  drawColor?: ShapeColor | null;
  animationMs?: number;
  showLegal?: boolean;
  showCoordinates?: boolean;
  /** Badges and effects, drawn above the pieces. */
  children?: ReactNode;
}

interface Press {
  pointerId: number;
  square: Square;
  x: number;
  y: number;
  /** Set for a press on a piece that may move. */
  pieceId: number | null;
  wasSelected: boolean;
  dragging: boolean;
  /** Set while drawing an arrow. */
  drawing: ShapeColor | null;
}

const DRAG_THRESHOLD = 4;
const SETTLE_MS = 90;
const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const NO_SHAPES: readonly Shape[] = [];

export function Board({
  fen,
  orientation,
  lastMove = null,
  lastMoveColor,
  onMove,
  onIllegal,
  shapes = NO_SHAPES,
  onShapesChange,
  hints = NO_SHAPES,
  drawColor = null,
  animationMs = 200,
  showLegal = true,
  showCoordinates = true,
  children,
}: Props) {
  const root = useRef<HTMLDivElement>(null);
  const pieceElements = useRef(new Map<number, HTMLDivElement>());
  const press = useRef<Press | null>(null);

  const [frame, setFrame] = useState(() => firstFrame(fen, orientation));
  const [selection, setSelection] = useState<{ fen: string; square: Square } | null>(null);
  const [draggedId, setDraggedId] = useState<number | null>(null);
  const [hover, setHover] = useState<Square | null>(null);
  const [draft, setDraft] = useState<Shape | null>(null);
  const [promotion, setPromotion] = useState<{ fen: string; from: Square; to: Square; dropped: boolean } | null>(null);
  /** Set by a drop and consumed by the next position, see `Frame.settled`. */
  const [dropped, setDropped] = useState<Square | null>(null);

  // Adjusting state while rendering keeps the pieces and the position in the same paint.
  let current = frame;
  const flipped = frame.orientation !== orientation;
  if (frame.fen !== fen || flipped) {
    current =
      frame.fen === fen
        ? { ...frame, orientation, moved: new Set(), leaving: [] }
        : { ...nextFrame(frame, fen, orientation), settled: dropped };
    setFrame(current);
    if (dropped) setDropped(null);
  }

  const status = useMemo(() => positionStatus(fen), [fen]);
  const canMove = onMove !== undefined && status.end?.kind !== 'checkmate' && status.end?.kind !== 'stalemate';
  const selected = selection?.fen === fen ? selection.square : null;
  const pending = promotion?.fen === fen ? promotion : null;

  const targets = useMemo(() => {
    const map = new Map<Square, boolean>();
    if (selected) for (const move of status.legalMoves) if (move.from === selected) map.set(move.to, move.captured !== undefined);
    return map;
  }, [selected, status]);

  useEffect(() => {
    if (frame.leaving.length === 0) return;
    const timer = setTimeout(() => setFrame((now) => (now === frame ? { ...now, leaving: [] } : now)), animationMs + 60);
    return () => clearTimeout(timer);
  }, [frame, animationMs]);

  const squareFromEvent = useCallback(
    (event: { clientX: number; clientY: number }): Square | null => {
      const box = root.current?.getBoundingClientRect();
      if (!box || box.width === 0) return null;
      return squareAt(Math.floor(((event.clientX - box.left) / box.width) * 8), Math.floor(((event.clientY - box.top) / box.height) * 8), orientation);
    },
    [orientation],
  );

  /** Tries to play a move. Returns false when it is not legal. */
  const attempt = useCallback(
    (from: Square, to: Square, wasDropped: boolean): boolean => {
      const resolved = resolveMove(fen, from, to);
      if (!resolved) return false;
      setSelection(null);
      if (resolved.promotes) {
        setPromotion({ fen, from, to: resolved.move.to, dropped: wasDropped });
      } else {
        setDropped(wasDropped ? resolved.move.to : null);
        onMove?.(resolved.move);
      }
      return true;
    },
    [fen, onMove],
  );

  const pickPromotion = useCallback(
    (piece: PieceSymbol) => {
      if (!pending) return;
      setPromotion(null);
      setDropped(pending.to);
      onMove?.({ from: pending.from, to: pending.to, promotion: piece });
    },
    [pending, onMove],
  );
  const cancelPromotion = useCallback(() => setPromotion(null), []);

  const placeUnderPointer = (id: number, event: { clientX: number; clientY: number }) => {
    const box = root.current?.getBoundingClientRect();
    const element = pieceElements.current.get(id);
    if (!box || !element) return;
    const cell = box.width / 8;
    element.style.transition = 'none';
    element.style.transform = `translate(${event.clientX - box.left - cell / 2}px, ${event.clientY - box.top - cell / 2}px)`;
  };

  const returnPiece = (id: number, square: Square) => {
    const element = pieceElements.current.get(id);
    if (!element) return;
    element.style.transition = `transform ${Math.min(animationMs, 160)}ms ease-out`;
    element.style.transform = cellTransform(square, orientation);
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (press.current || pending) return;
    const square = squareFromEvent(event);
    if (!square) return;

    const drawing = event.button === 2 ? colorFromModifiers(event) : event.button === 0 ? drawColor : null;
    if (drawing) {
      if (!onShapesChange) return;
      press.current = { pointerId: event.pointerId, square, x: event.clientX, y: event.clientY, pieceId: null, wasSelected: false, dragging: false, drawing };
      setDraft({ from: square, to: square, color: drawing });
      root.current?.setPointerCapture(event.pointerId);
      return;
    }
    if (event.button !== 0) return;
    if (shapes.length > 0) onShapesChange?.([]);
    if (!canMove) return;

    if (selected && targets.has(square)) {
      attempt(selected, square, false);
      return;
    }
    const entry = current.pieces.find((piece) => piece.square === square);
    if (entry?.piece.color !== status.turn) {
      setSelection(null);
      return;
    }
    // Clicking the king and then its own rook castles.
    if (selected && selected !== square && attempt(selected, square, false)) return;
    press.current = {
      pointerId: event.pointerId,
      square,
      x: event.clientX,
      y: event.clientY,
      pieceId: entry.id,
      wasSelected: selected === square,
      dragging: false,
      drawing: null,
    };
    setSelection({ fen, square });
    root.current?.setPointerCapture(event.pointerId);
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const active = press.current;
    if (!active || active.pointerId !== event.pointerId) return;
    const square = squareFromEvent(event);
    if (active.drawing) {
      const color = active.drawing;
      if (square) setDraft((now) => (now?.to === square ? now : { from: active.square, to: square, color }));
      return;
    }
    if (active.pieceId === null) return;
    if (!active.dragging) {
      if (Math.hypot(event.clientX - active.x, event.clientY - active.y) < DRAG_THRESHOLD) return;
      active.dragging = true;
      setDraggedId(active.pieceId);
    }
    placeUnderPointer(active.pieceId, event);
    const over = square && resolveMove(fen, active.square, square) ? square : null;
    setHover((now) => (now === over ? now : over));
  };

  const finish = (event: PointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const active = press.current;
    if (!active || active.pointerId !== event.pointerId) return;
    press.current = null;
    setHover(null);
    setDraggedId(null);
    setDraft(null);

    if (active.drawing) {
      const to = squareFromEvent(event);
      if (!cancelled && to) onShapesChange?.(toggleShape(shapes, { from: active.square, to, color: active.drawing }));
      return;
    }
    if (active.pieceId === null) return;
    if (!active.dragging) {
      if (active.wasSelected && !cancelled) setSelection(null);
      return;
    }
    const target = cancelled ? null : squareFromEvent(event);
    if (target && attempt(active.square, target, true)) return;
    returnPiece(active.pieceId, active.square);
    if (target && target !== active.square) onIllegal?.();
  };

  const renderPiece = (entry: BoardPiece, leaving: boolean) => {
    const promoting = pending?.from === entry.square && !leaving;
    if (pending && !leaving && entry.square === pending.to) return null;
    const square = promoting ? pending.to : entry.square;
    const slides = current.moved.has(entry.id) && !flipped;
    const settles = (slides && current.settled === entry.square) || (promoting && pending.dropped);
    const duration = settles ? SETTLE_MS : slides || promoting ? animationMs : 0;
    const style: CSSProperties = {
      transform: cellTransform(square, orientation),
      transition: duration > 0 ? `transform ${duration}ms cubic-bezier(0.22, 0.8, 0.3, 1)` : 'none',
      animationDuration: `${animationMs}ms`,
    };
    const classes = ['board-piece'];
    if (leaving) classes.push('is-leaving');
    else if (current.entered.has(entry.id)) classes.push('is-entering');
    if (slides) classes.push('is-sliding');
    if (draggedId === entry.id) classes.push('is-dragged');
    if (canMove && entry.piece.color === status.turn && !leaving) classes.push('is-movable');
    return (
      <div
        key={leaving ? `leaving-${entry.id}` : entry.id}
        ref={(element) => {
          if (leaving) return;
          if (element) pieceElements.current.set(entry.id, element);
          else pieceElements.current.delete(entry.id);
        }}
        className={classes.join(' ')}
        style={style}
        data-square={square}
      >
        <PieceIcon piece={entry.piece} />
      </div>
    );
  };

  const squareStyle = (square: Square): CSSProperties => {
    const { col, row } = cellOf(square, orientation);
    return { left: `${col * 12.5}%`, top: `${row * 12.5}%` };
  };

  const files = orientation === 'w' ? FILES : FILES.toReversed();
  const visibleShapes = draft ? [...shapes.filter((shape) => shape.from !== draft.from || shape.to !== draft.to), draft] : shapes;
  const movable = selected ? current.pieces.find((entry) => entry.square === selected) : undefined;

  return (
    <div
      ref={root}
      className={`board ${draggedId === null ? '' : 'is-dragging'} ${drawColor ? 'is-drawing' : ''}`}
      role="group"
      aria-label={`Chessboard, ${status.turn === 'w' ? 'White' : 'Black'} to move`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={(event) => finish(event, false)}
      onPointerCancel={(event) => finish(event, true)}
      onContextMenu={(event) => event.preventDefault()}
    >
      {lastMove && (
        <>
          <div className="board-square is-last" style={{ ...squareStyle(lastMove.from), ...(lastMoveColor ? { '--last': lastMoveColor } : {}) }} />
          <div className="board-square is-last" style={{ ...squareStyle(lastMove.to), ...(lastMoveColor ? { '--last': lastMoveColor } : {}) }} />
        </>
      )}
      {selected && <div className="board-square is-selected" style={squareStyle(selected)} />}
      {status.checkedKing && <div className="board-square is-check" style={squareStyle(status.checkedKing)} />}
      {hover && <div className="board-square is-hover" style={squareStyle(hover)} />}

      {showCoordinates && (
        <div className="board-coordinates" aria-hidden="true">
          {files.map((file, col) => (
            <span key={file} className={col % 2 === 0 ? 'on-dark' : 'on-light'} style={{ left: `${(col + 1) * 12.5}%`, bottom: 0, transform: 'translate(-118%, -4%)' }}>
              {file}
            </span>
          ))}
          {files.map((_, row) => (
            <span key={row} className={row % 2 === 0 ? 'on-light' : 'on-dark'} style={{ top: `${row * 12.5}%`, left: 0, transform: 'translate(28%, 6%)' }}>
              {orientation === 'w' ? 8 - row : row + 1}
            </span>
          ))}
        </div>
      )}

      {showLegal &&
        movable &&
        [...targets].map(([square, capture]) => (
          <div key={square} className={`board-square ${capture ? 'is-capture-target' : 'is-target'}`} style={squareStyle(square)} />
        ))}

      {current.leaving.map((entry) => renderPiece(entry, true))}
      {current.pieces.map((entry) => renderPiece(entry, false))}

      <ShapeLayer shapes={hints} orientation={orientation} className="is-hint" />
      <ShapeLayer shapes={visibleShapes} orientation={orientation} />
      {children}

      {pending && (
        <PromotionPicker square={pending.to} color={status.turn} orientation={orientation} onPick={pickPromotion} onCancel={cancelPromotion} />
      )}
      <span className="sr-only" aria-live="polite">
        {movable ? `${PIECE_NAME[movable.piece.type]} on ${movable.square} selected, ${targets.size} legal moves` : ''}
      </span>
    </div>
  );
}
