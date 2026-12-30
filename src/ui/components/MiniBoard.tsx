import { indexSquare, parseBoard } from '@/chess/board';
import type { Color, Square } from '@/chess/position';
import { cellOf } from '../board/geometry';
import { PieceIcon } from '../board/PieceArt';

interface Props {
  fen: string;
  orientation?: Color;
  lastMove?: { from: Square; to: Square } | null;
  className?: string;
}

/** A small still picture of a position. */
export function MiniBoard({ fen, orientation = 'w', lastMove, className = '' }: Props) {
  const place = (square: Square) => {
    const { col, row } = cellOf(square, orientation);
    return { left: `${col * 12.5}%`, top: `${row * 12.5}%` };
  };
  return (
    <div className={`mini-board ${className}`} aria-hidden="true">
      {lastMove && [lastMove.from, lastMove.to].map((square) => <span key={square} className="mini-last" style={place(square)} />)}
      {parseBoard(fen).map((piece, index) => {
        if (!piece) return null;
        const square = indexSquare(index);
        return <span key={square} style={place(square)}><PieceIcon piece={piece} className="block size-full" /></span>;
      })}
    </div>
  );
}
