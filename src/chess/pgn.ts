import { LinePlayer, parseFen, START_FEN, type AppliedMove, type Square } from './position';
import { createTree, lineFrom, mainline, moveLabel, nodeOf, type GameNode, type GameTree, type Marker, type MarkerColor, type NodeId } from './tree';

export type GameResult = '1-0' | '0-1' | '1/2-1/2' | '*';
export type Headers = Record<string, string>;

export interface PgnGame {
  headers: Headers;
  tree: GameTree;
  result: GameResult;
  /** What could not be read, in plain language. The part before a problem is kept. */
  problems: string[];
}

const RESULTS: Record<string, GameResult> = { '1-0': '1-0', '0-1': '0-1', '1/2-1/2': '1/2-1/2', '½-½': '1/2-1/2', '*': '*' };
const GLYPH_NAG: Record<string, number> = { '!': 1, '?': 2, '!!': 3, '??': 4, '!?': 5, '?!': 6 };
const STANDARD_VARIANTS = new Set(['', 'standard', 'chess', 'normal', 'from position']);

type Token =
  | { type: 'tag'; name: string; value: string }
  | { type: 'move'; san: string }
  | { type: 'comment'; text: string }
  | { type: 'nag'; value: number }
  | { type: 'open' }
  | { type: 'close' }
  | { type: 'result'; result: GameResult };

const FIGURINES: Record<string, string> = { '♔': 'K', '♕': 'Q', '♖': 'R', '♗': 'B', '♘': 'N', '♙': '', '♚': 'K', '♛': 'Q', '♜': 'R', '♝': 'B', '♞': 'N', '♟': '' };

const cleanSan = (text: string) =>
  text
    .replace(/[♔-♟]/gu, (figure) => FIGURINES[figure] ?? '')
    .replace(/^0-0-0/, 'O-O-O')
    .replace(/^0-0/, 'O-O');

const PATTERNS: [RegExp, (match: RegExpExecArray) => Token | null][] = [
  [/\s+/y, () => null],
  [/\[\s*([A-Za-z0-9_]+)\s+"((?:[^"\\\n]|\\.)*)"\s*\]/y, ([, name, value]) => ({ type: 'tag', name: name!, value: value!.replace(/\\(.)/g, '$1') })],
  [/\{([^}]*)\}?/y, ([, text]) => ({ type: 'comment', text: text! })],
  [/;([^\n]*)/y, ([, text]) => ({ type: 'comment', text: text! })],
  [/\$(\d+)/y, ([, value]) => ({ type: 'nag', value: Number(value) })],
  [/\(/y, () => ({ type: 'open' })],
  [/\)/y, () => ({ type: 'close' })],
  [/(?:1-0|0-1|1\/2-1\/2|½-½|\*)(?![\w/])/y, ([text]) => ({ type: 'result', result: RESULTS[text]! })],
  [/0-0(?:-0)?[+#]?/y, ([text]) => ({ type: 'move', san: cleanSan(text) })],
  [/\d+\s*\.*|\.+/y, () => null],
  [/e\.\s*p\.?/y, () => null],
  [/[!?]{1,2}/y, ([text]) => ({ type: 'nag', value: GLYPH_NAG[text] ?? 0 })],
  [/--|Z0|[A-Za-z♔-♟][\w=+#:♔-♟-]*/uy, ([text]) => ({ type: 'move', san: cleanSan(text) })],
];

function* tokenize(text: string): Generator<Token> {
  // Lines that start with % are remarks for other software. PGN says to skip them.
  const source = text.replace(/^\uFEFF/, '').replace(/^%.*$/gm, '');
  let position = 0;
  while (position < source.length) {
    let advanced = false;
    for (const [pattern, build] of PATTERNS) {
      pattern.lastIndex = position;
      const match = pattern.exec(source);
      if (!match) continue;
      position = pattern.lastIndex;
      advanced = true;
      const token = build(match);
      if (token) yield token;
      break;
    }
    if (!advanced) position++;
  }
}

const MARKER_COLORS: Record<string, MarkerColor> = { G: 'green', R: 'red', B: 'blue', Y: 'yellow' };

/** Separates the text of a comment from the commands that chess sites put into it. */
export function readComment(text: string): { text: string; clock?: number; markers?: Marker[] } {
  const clock = /\[%clk\s+(?:(\d+):)?(\d+):(\d+(?:\.\d+)?)\s*\]/.exec(text);
  const markers: Marker[] = [];
  for (const [, body] of text.matchAll(/\[%c(?:al|sl)\s+([^\]]*)\]/g)) {
    for (const [, color, from, to] of body!.matchAll(/([GRBY])([a-h][1-8])([a-h][1-8])?/g)) {
      markers.push({ color: MARKER_COLORS[color!]!, from: from as Square, to: (to ?? from) as Square });
    }
  }
  return {
    text: text.replace(/\[%[^\]]*\]/g, ' ').replace(/\s+/g, ' ').trim(),
    ...(clock ? { clock: Number(clock[1] ?? 0) * 3600 + Number(clock[2]) * 60 + Number(clock[3]) } : {}),
    ...(markers.length > 0 ? { markers } : {}),
  };
}

/** Collects one game. It builds the tree in place, because copying it for every move would be slow. */
class GameReader {
  readonly headers: Headers = {};
  readonly problems: string[] = [];
  started = false;
  private result: GameResult | null = null;
  private tree: GameTree = createTree(START_FEN);
  private nodes: Record<NodeId, GameNode> = {};
  private cursor: NodeId = 'n0';
  private player: LinePlayer | null = null;
  private readonly branches: { cursor: NodeId; skipping: boolean }[] = [];
  /** Set after an unreadable move: the rest of that line cannot be trusted. */
  private skipping = false;

  private begin(): void {
    if (this.started) return;
    this.started = true;
    let fen = START_FEN;
    const variant = (this.headers.Variant ?? '').toLowerCase();
    if (!STANDARD_VARIANTS.has(variant)) {
      this.problems.push(`The variant "${this.headers.Variant}" is not supported, only standard chess is.`);
      this.skipping = true;
    }
    if (this.headers.FEN) {
      const parsed = parseFen(this.headers.FEN);
      if (parsed.ok) fen = parsed.fen;
      else {
        this.problems.push(`The starting position is not valid: ${parsed.error}.`);
        this.skipping = true;
      }
    }
    this.tree = createTree(fen);
    this.nodes = { ...this.tree.nodes };
  }

  accept(token: Exclude<Token, { type: 'tag' }>): void {
    this.begin();
    switch (token.type) {
      case 'move': return this.addMove(token.san);
      case 'comment': return this.addComment(token.text);
      case 'nag': return this.addNag(token.value);
      case 'result':
        this.result = token.result;
        return;
      case 'open': {
        this.branches.push({ cursor: this.cursor, skipping: this.skipping });
        const { parent } = this.nodes[this.cursor]!;
        if (parent === null) this.skipping = true;
        else this.moveTo(parent);
        return;
      }
      case 'close': {
        const branch = this.branches.pop();
        if (!branch) return;
        this.moveTo(branch.cursor);
        this.skipping = branch.skipping;
      }
    }
  }

  private moveTo(id: NodeId): void {
    this.cursor = id;
    this.player = null;
  }

  private addMove(san: string): void {
    if (this.skipping) return;
    const parent = this.nodes[this.cursor]!;
    this.player ??= new LinePlayer(parent.fen);
    const move = this.player.play(san);
    if (!move) {
      this.skipping = true;
      const number = parent.fen.split(' ')[5];
      const dots = parent.fen.split(' ')[1] === 'w' ? '.' : '...';
      const place = this.branches.length > 0 ? 'In a side line, ' : '';
      this.problems.push(`${place}${number}${dots} ${san} is not a legal move, so the line stops before it.`);
      return;
    }
    const existing = parent.children.find((child) => this.nodes[child]!.move!.uci === move.uci);
    if (existing) {
      this.cursor = existing;
      return;
    }
    const id = `n${this.tree.nextId}`;
    this.tree = { ...this.tree, nextId: this.tree.nextId + 1 };
    this.nodes[id] = { id, parent: parent.id, children: [], ply: parent.ply + 1, fen: move.after, move };
    parent.children.push(id);
    this.cursor = id;
  }

  private addComment(raw: string): void {
    if (this.skipping) return;
    const node = this.nodes[this.cursor]!;
    const { text, clock, markers } = readComment(raw);
    if (text) node.comment = node.comment ? `${node.comment} ${text}` : text;
    if (clock !== undefined) node.clock = clock;
    if (markers) node.markers = [...(node.markers ?? []), ...markers];
  }

  private addNag(value: number): void {
    const node = this.nodes[this.cursor]!;
    if (this.skipping || value === 0 || node.move === null) return;
    if (!node.nags?.includes(value)) node.nags = [...(node.nags ?? []), value];
  }

  finish(): PgnGame {
    this.begin();
    const tag = RESULTS[this.headers.Result ?? ''];
    const result = this.result && this.result !== '*' ? this.result : (tag ?? '*');
    const tree: GameTree = { ...this.tree, nodes: this.nodes };
    // "PlyCount" is the standard tag for the length of a game. A longer main line contains added analysis.
    const { PlyCount: count, ...headers } = this.headers;
    if (count && /^\d+$/.test(count) && Number(count) < mainline(tree).length - 1) tree.gameEnd = Number(count);
    return { headers: { ...headers, Result: result }, tree, result, problems: this.problems };
  }
}

/** Reads the games of a PGN file one by one, so that a caller can pause between them. */
export function* readPgn(text: string): Generator<PgnGame> {
  let game: GameReader | null = null;
  let ended = false;
  for (const token of tokenize(text)) {
    if (token.type === 'tag') {
      if (game?.started || ended) {
        if (game) yield game.finish();
        game = null;
        ended = false;
      }
      game ??= new GameReader();
      game.headers[token.name] = token.value;
      continue;
    }
    if (ended && token.type !== 'comment') {
      if (game) yield game.finish();
      game = null;
      ended = false;
    }
    game ??= new GameReader();
    game.accept(token);
    if (token.type === 'result') ended = true;
  }
  if (game) yield game.finish();
}

/** Reads all games. Games without a single move are left out unless they say what is wrong with them. */
export function parsePgn(text: string): PgnGame[] {
  return [...readPgn(text)].filter(hasContent);
}

export function hasContent({ headers, tree, problems }: PgnGame): boolean {
  if (tree.nextId > 1) return true;
  // Without a single tag it was never a game, just other text. ("Result" is always filled in.)
  const tagged = Object.keys(headers).some((name) => name !== 'Result');
  return tagged && (problems.length > 0 || headers.FEN !== undefined);
}

/* ---------------------------------------------------------------- writing */

/** Extra material for one move when writing, for example from a review. */
export interface MoveNotes {
  nags?: readonly number[];
  comment?: string;
  /** Lines shown as alternatives to this move. */
  variations?: readonly { moves: readonly AppliedMove[]; comment?: string }[];
}

const TAG_ORDER = ['Event', 'Site', 'Date', 'Round', 'White', 'Black', 'Result'];
const TAG_DEFAULT: Headers = { Event: '?', Site: '?', Date: '????.??.??', Round: '?', White: '?', Black: '?', Result: '*' };
const COLOR_LETTER: Record<MarkerColor, string> = { green: 'G', red: 'R', blue: 'B', yellow: 'Y' };

const escapeTag = (value: string) => value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\s+/g, ' ');
/** A closing brace would end the comment early, and PGN has no way to escape it. */
const escapeComment = (value: string) => value.replace(/\}/g, ')').replace(/\{/g, '(').replace(/\s+/g, ' ').trim();

export function formatClock(seconds: number): string {
  const whole = Math.floor(seconds);
  const tenths = Math.round((seconds - whole) * 10);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${Math.floor(whole / 3600)}:${pad(Math.floor(whole / 60) % 60)}:${pad(whole % 60)}${tenths > 0 ? `.${tenths}` : ''}`;
}

function commentOf(node: GameNode, extra: string | undefined): string {
  const parts: string[] = [];
  if (node.clock !== undefined) parts.push(`[%clk ${formatClock(node.clock)}]`);
  const circles = (node.markers ?? []).filter((marker) => marker.from === marker.to);
  const arrows = (node.markers ?? []).filter((marker) => marker.from !== marker.to);
  if (circles.length > 0) parts.push(`[%csl ${circles.map((marker) => COLOR_LETTER[marker.color] + marker.from).join(',')}]`);
  if (arrows.length > 0) parts.push(`[%cal ${arrows.map((marker) => COLOR_LETTER[marker.color] + marker.from + marker.to).join(',')}]`);
  if (extra) parts.push(escapeComment(extra));
  if (node.comment) parts.push(escapeComment(node.comment));
  return parts.length > 0 ? `{ ${parts.join(' ')} }` : '';
}

/** Writes a game as PGN. `notes` may add symbols, comments and side lines to each move of the main line. */
export function writePgn(headers: Headers, tree: GameTree, result: GameResult, notes?: (node: GameNode) => MoveNotes | null): string {
  const root = nodeOf(tree, tree.rootId);
  const tags: Headers = { ...TAG_DEFAULT, ...headers, Result: result };
  if (root.fen !== START_FEN) {
    tags.SetUp = '1';
    tags.FEN = root.fen;
  }
  if (tree.gameEnd !== undefined && tree.gameEnd < mainline(tree).length - 1) tags.PlyCount = String(tree.gameEnd);
  const names = [...TAG_ORDER, ...Object.keys(tags).filter((name) => !TAG_ORDER.includes(name))];
  const head = names.map((name) => `[${name} "${escapeTag(tags[name]!)}"]`).join('\n');

  const words: string[] = [];
  const writeExtraLine = (moves: readonly AppliedMove[], comment?: string) => {
    if (moves.length === 0) return;
    words.push('(');
    moves.forEach((move, index) => {
      const number = move.before.split(' ')[5];
      if (move.color === 'w') words.push(`${number}.`);
      // Black's moves need a number at the start of a line and after a comment.
      else if (index === 0 || (index === 1 && comment)) words.push(`${number}...`);
      words.push(move.san);
      if (index === 0 && comment) words.push(`{ ${escapeComment(comment)} }`);
    });
    words.push(')');
  };
  const writeLine = (start: GameNode, numberFirst: boolean, isMain: boolean) => {
    let needsNumber = numberFirst;
    let node: GameNode | undefined = start;
    while (node) {
      const current: GameNode = node;
      const extra = isMain ? (notes?.(current) ?? null) : null;
      if (current.move!.color === 'w' || needsNumber) words.push(moveLabel(current));
      words.push(current.move!.san);
      for (const nag of new Set([...(current.nags ?? []), ...(extra?.nags ?? [])])) words.push(`$${nag}`);
      const comment = commentOf(current, extra?.comment);
      if (comment) words.push(comment);

      const siblings = current.parent === null ? [] : nodeOf(tree, current.parent).children;
      const alternatives = siblings[0] === current.id ? siblings.slice(1) : [];
      for (const alternative of alternatives) {
        words.push('(');
        writeLine(nodeOf(tree, alternative), true, false);
        words.push(')');
      }
      for (const variation of extra?.variations ?? []) writeExtraLine(variation.moves, variation.comment);
      needsNumber = Boolean(comment) || alternatives.length > 0 || (extra?.variations?.length ?? 0) > 0;
      node = current.children[0] ? nodeOf(tree, current.children[0]) : undefined;
    }
  };

  const opening = commentOf(root, notes?.(root)?.comment);
  if (opening) words.push(opening);
  const first = lineFrom(tree)[1];
  if (first) writeLine(first, true, true);
  words.push(result);

  // PGN asks for lines under 80 characters. Commands such as [%eval 0.35] stay in one piece, because some
  // programs do not recognise them otherwise.
  const lines: string[] = [];
  let line = '';
  for (const word of words.join(' ').replace(/\( /g, '(').replace(/ \)/g, ')').match(/(?:\[%[^\]]*\]|\S)+/g) ?? []) {
    if (line && line.length + 1 + word.length > 79) {
      lines.push(line);
      line = word;
    } else {
      line = line ? `${line} ${word}` : word;
    }
  }
  if (line) lines.push(line);
  return `${head}\n\n${lines.join('\n')}\n`;
}
