import type { Color } from '@/chess/position';
import type { EngineLine, Score, SearchLimit, SearchRequest } from './types';

export interface UciOption {
  name: string;
  type: string;
  default?: string;
  min?: number;
  max?: number;
}

export type UciMessage =
  | { type: 'id'; field: 'name' | 'author'; value: string }
  | { type: 'option'; option: UciOption }
  | { type: 'uciok' }
  | { type: 'readyok' }
  | { type: 'info'; line: EngineLine; bound: 'lower' | 'upper' | null; nodes: number; nps: number; timeMs: number }
  | { type: 'string'; text: string }
  | { type: 'bestmove'; move: string | null }
  | { type: 'other' };

const UCI_MOVE = /^[a-h][1-8][a-h][1-8][qrbn]?$/;

/** UCI scores are from the side to move. This is the only place where they are turned around. */
function toWhite(kind: string, raw: number, turn: Color): Score | null {
  const value = turn === 'w' ? raw : -raw;
  if (kind === 'cp') return { kind: 'cp', value: value === 0 ? 0 : value };
  if (kind !== 'mate') return null;
  // "mate 0" means that the side to move has already been mated.
  if (raw === 0) return { kind: 'over', winner: turn === 'w' ? 'b' : 'w' };
  return { kind: 'mate', moves: value };
}

function parseInfo(words: string[], turn: Color): UciMessage {
  if (words[1] === 'string') return { type: 'string', text: words.slice(2).join(' ') };

  const line: EngineLine = { rank: 1, depth: 0, selDepth: 0, score: { kind: 'cp', value: 0 }, pv: [] };
  let score: Score | null = null;
  let bound: 'lower' | 'upper' | null = null;
  let nodes = 0;
  let nps = 0;
  let timeMs = 0;

  for (let i = 1; i < words.length; i++) {
    switch (words[i]) {
      case 'depth': line.depth = Number(words[++i]); break;
      case 'seldepth': line.selDepth = Number(words[++i]); break;
      case 'multipv': line.rank = Number(words[++i]); break;
      case 'nodes': nodes = Number(words[++i]); break;
      case 'nps': nps = Number(words[++i]); break;
      case 'time': timeMs = Number(words[++i]); break;
      case 'lowerbound': bound = 'lower'; break;
      case 'upperbound': bound = 'upper'; break;
      case 'score':
        score = toWhite(words[i + 1] ?? '', Number(words[i + 2]), turn);
        i += 2;
        break;
      case 'pv':
        line.pv = words.slice(i + 1).filter((word) => UCI_MOVE.test(word));
        i = words.length;
        break;
      default:
        break;
    }
  }
  if (!score) return { type: 'other' };
  line.score = score;
  return { type: 'info', line, bound, nodes, nps, timeMs };
}

function parseOption(text: string): UciMessage {
  const match = /^option name (.+?) type (\S+)(.*)$/.exec(text);
  if (!match) return { type: 'other' };
  const rest = match[3] ?? '';
  const option: UciOption = { name: match[1]!, type: match[2]! };
  const fallback = / default (\S+)/.exec(rest)?.[1];
  const min = / min (-?\d+)/.exec(rest)?.[1];
  const max = / max (-?\d+)/.exec(rest)?.[1];
  if (fallback !== undefined) option.default = fallback;
  if (min !== undefined) option.min = Number(min);
  if (max !== undefined) option.max = Number(max);
  return { type: 'option', option };
}

/** Reads one line of engine output. `turn` is the side to move in the position being searched. */
export function parseUciLine(text: string, turn: Color): UciMessage {
  const words = text.trim().split(/\s+/);
  switch (words[0]) {
    case 'info': return parseInfo(words, turn);
    case 'bestmove': return { type: 'bestmove', move: UCI_MOVE.test(words[1] ?? '') ? words[1]! : null };
    case 'readyok': return { type: 'readyok' };
    case 'uciok': return { type: 'uciok' };
    case 'option': return parseOption(text.trim());
    case 'id':
      return words[1] === 'name' || words[1] === 'author'
        ? { type: 'id', field: words[1], value: words.slice(2).join(' ') }
        : { type: 'other' };
    default: return { type: 'other' };
  }
}

export function positionCommand({ fen, history }: Pick<SearchRequest, 'fen' | 'history'>): string {
  if (!history) return `position fen ${fen}`;
  return `position fen ${history.fen}${history.moves.length > 0 ? ` moves ${history.moves.join(' ')}` : ''}`;
}

export function goCommand({ depth, nodes, timeMs }: SearchLimit): string {
  const parts = ['go'];
  if (depth !== undefined) parts.push('depth', String(Math.max(1, Math.round(depth))));
  if (nodes !== undefined) parts.push('nodes', String(Math.max(1, Math.round(nodes))));
  if (timeMs !== undefined) parts.push('movetime', String(Math.max(1, Math.round(timeMs))));
  if (parts.length === 1) parts.push('infinite');
  return parts.join(' ');
}
