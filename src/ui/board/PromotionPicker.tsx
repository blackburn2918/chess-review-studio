import { useEffect, useRef } from 'react';
import { PIECE_NAME } from '@/chess/board';
import type { Color, PieceSymbol, Square } from '@/chess/position';
import { cellOf } from './geometry';
import { PieceIcon } from './PieceArt';

const CHOICES: PieceSymbol[] = ['q', 'n', 'r', 'b'];

interface Props {
  square: Square;
  color: Color;
  orientation: Color;
  onPick: (piece: PieceSymbol) => void;
  onCancel: () => void;
}

export function PromotionPicker({ square, color, orientation, onPick, onCancel }: Props) {
  const first = useRef<HTMLButtonElement>(null);
  const { col, row } = cellOf(square, orientation);
  const opensDown = row === 0;

  useEffect(() => {
    first.current?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      const choice = CHOICES.find((piece) => piece === key);
      if (!choice && key !== 'escape') return;
      event.preventDefault();
      event.stopPropagation();
      if (choice) onPick(choice);
      else onCancel();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onPick, onCancel]);

  return (
    <div className="board-promotion" onPointerDown={(event) => event.stopPropagation()} onClick={onCancel}>
      <div
        role="dialog"
        aria-label="Choose a piece to promote to"
        className="board-promotion-list"
        style={{ left: `${col * 12.5}%`, [opensDown ? 'top' : 'bottom']: 0, flexDirection: opensDown ? 'column' : 'column-reverse' }}
        onClick={(event) => event.stopPropagation()}
      >
        {CHOICES.map((type, index) => (
          <button key={type} ref={index === 0 ? first : undefined} type="button" title={PIECE_NAME[type]} aria-label={PIECE_NAME[type]} onClick={() => onPick(type)}>
            <PieceIcon piece={{ color, type }} />
          </button>
        ))}
      </div>
    </div>
  );
}
