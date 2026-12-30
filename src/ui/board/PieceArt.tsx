import { PIECE_SHAPES } from '@/assets/pieces';
import type { Color, Piece, PieceSymbol } from '@/chess/position';

const TYPES = Object.keys(PIECE_SHAPES) as PieceSymbol[];
const COLORS: Color[] = ['w', 'b'];

/** Piece drawings, defined once per page. `PieceIcon` refers to them, which keeps 32 pieces cheap to draw. */
export function PieceArtDefs() {
  return (
    <svg width="0" height="0" className="absolute" aria-hidden="true">
      <defs>
        <linearGradient id="piece-w" x1="0.2" y1="0" x2="0.8" y2="1">
          <stop offset="0" stopColor="#fffdf8" />
          <stop offset="1" stopColor="#e4d8c1" />
        </linearGradient>
        <linearGradient id="piece-b" x1="0.2" y1="0" x2="0.8" y2="1">
          <stop offset="0" stopColor="#5c534b" />
          <stop offset="1" stopColor="#27221f" />
        </linearGradient>
        {COLORS.flatMap((color) =>
          TYPES.map((type) => (
            <symbol key={color + type} id={`piece-${color}${type}`} viewBox="0 0 100 100">
              <ellipse cx="50" cy="89" rx="29" ry="4.5" fill="#000" opacity="0.16" />
              {PIECE_SHAPES[type].map((shape, index) => {
                const line = color === 'w' ? '#3a3029' : '#14110f';
                const inner = color === 'w' ? '#6b5d4f' : '#d8ccb8';
                if (shape.kind === 'body') {
                  return (
                    <path key={index} d={shape.d} fill={`url(#piece-${color})`} stroke={line} strokeWidth="3.2" strokeLinejoin="round" />
                  );
                }
                if (shape.kind === 'dot') return <path key={index} d={shape.d} fill={color === 'w' ? line : inner} />;
                return <path key={index} d={shape.d} fill="none" stroke={inner} strokeWidth="2.4" strokeLinecap="round" opacity="0.72" />;
              })}
            </symbol>
          )),
        )}
      </defs>
    </svg>
  );
}

export function PieceIcon({ piece, className }: { piece: Piece; className?: string }) {
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden="true">
      <use href={`#piece-${piece.color}${piece.type}`} />
    </svg>
  );
}

/** A plain shape in the text colour, for lists on any background. */
export function PieceSilhouette({ type, className }: { type: PieceSymbol; className?: string }) {
  return (
    <svg viewBox="0 0 100 100" className={className} fill="currentColor" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true">
      {PIECE_SHAPES[type].filter((shape) => shape.kind === 'body').map((shape) => <path key={shape.d} d={shape.d} />)}
    </svg>
  );
}
