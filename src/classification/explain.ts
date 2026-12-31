import { exchange } from '@/chess/attacks';
import { parseBoard, PIECE_NAME, PIECE_VALUE, squareIndex } from '@/chess/board';
import { applyLine, applyMove, moveNumber, opposite, type AppliedMove, type Color, type PieceSymbol } from '@/chess/position';
import { describeMaterial, findTactics, materialOutcome, netMaterial, type Motif, type Tactic } from '@/chess/tactics';
import type { Opening } from '@/chess/openings';
import type { Score } from '@/engine/types';
import { turnsGame, type MoveClass, type MoveVerdict } from './classify';
import type { ClassificationConfig } from './config';
import type { GameEvidence, GameLine } from './evidence';
import { expectedPoints, formatScore } from './expectedPoints';
import { LOST_ANYWAY, SHORT_MATE, STILL_WON, type MateChange } from './mates';

/** What kind of error a move was. Used to find mistakes that keep coming back. */
export const THEMES = {
  'allowed-mate': 'Allowed a forced mate',
  'missed-mate': 'Missed a forced mate',
  'hung-piece': 'Left a piece to be taken',
  'allowed-fork': 'Walked into a fork',
  'allowed-line': 'Walked into a pin, skewer or discovered attack',
  'lost-material': 'Lost material in a longer line',
  'lost-pawn': 'Lost a pawn',
  'missed-capture': 'Missed free material',
  'missed-fork': 'Missed a fork',
  'missed-line': 'Missed a pin, skewer or discovered attack',
  'missed-material': 'Missed a way to win material',
  positional: 'Drifted into a worse position',
} as const;
export type Theme = keyof typeof THEMES;

export interface ExplainedLine {
  label: string;
  moves: AppliedMove[];
  score: Score;
}

export interface Explanation {
  /** One sentence that says what the move did. */
  headline: string;
  /** More sentences, most important first. */
  details: string[];
  /** The rule that decided the class, with its numbers. */
  rule: string;
  /** Lines worth playing through: the best move, the refutation, the accepted sacrifice. */
  lines: ExplainedLine[];
  /** Only set for errors. The first one is the main reason. */
  themes: Theme[];
}

export const CLASS_NAME: Record<MoveClass, string> = {
  brilliant: 'Brilliant',
  great: 'Great',
  best: 'Best',
  excellent: 'Excellent',
  good: 'Good',
  book: 'Book',
  tricky: 'Tricky',
  inaccuracy: 'Inaccuracy',
  mistake: 'Mistake',
  miss: 'Miss',
  blunder: 'Blunder',
};

export const ERROR_CLASSES: ReadonlySet<MoveClass> = new Set(['inaccuracy', 'mistake', 'miss', 'blunder']);

export const sideName = (color: Color): string => (color === 'w' ? 'White' : 'Black');

/** "24.Rxd4" or "24...cxd4". */
export const moveText = (move: AppliedMove): string => `${moveNumber(move.before)}${move.color === 'w' ? '.' : '...'}${move.san}`;

/** "24.Rxd4 cxd4 25.Re7+". */
export function lineText(moves: readonly AppliedMove[], limit = Infinity): string {
  return moves
    .slice(0, limit)
    .map((move, index) => (move.color === 'w' || index === 0 ? moveText(move) : move.san))
    .join(' ');
}

const article = (word: string) => (/^[aeiou]/.test(word) ? `an ${word}` : `a ${word}`);
const points = (value: number) => value.toFixed(2);

/** A mate for `color` as a number of moves, or null. */
function mateFor(score: Score, color: Color): number | null {
  if (score.kind !== 'mate') return null;
  const moves = color === 'w' ? score.moves : -score.moves;
  return moves > 0 ? moves : null;
}

/** "has a forced mate in 4", "is winning (+6.10)", "is level (+0.10)". */
function standing(score: Score, color: Color, config: ClassificationConfig): string {
  const mate = mateFor(score, color);
  if (mate !== null) return `has a forced mate in ${mate}`;
  const mated = mateFor(score, opposite(color));
  if (mated !== null) return `gets mated in ${mated}`;
  if (score.kind === 'over') return score.winner === color ? 'has won' : score.winner === null ? 'has a draw' : 'has lost';
  const value = expectedPoints(score, color, config.curve);
  const words =
    value >= 0.8 ? 'is winning'
    : value >= 0.62 ? 'is clearly better'
    : value >= 0.53 ? 'is slightly better'
    : value >= 0.47 ? 'is level'
    : value >= 0.38 ? 'is slightly worse'
    : value >= 0.2 ? 'is clearly worse'
    : 'is losing';
  return `${words} (${formatScore(score)})`;
}

const LINE_MOTIFS: ReadonlySet<Motif> = new Set(['pin', 'skewer', 'discovered-attack', 'discovered-check', 'double-check']);
/** The motif that says most about why a move works. */
const MOTIF_ORDER: Motif[] = ['back-rank', 'double-check', 'fork', 'discovered-check', 'discovered-attack', 'skewer', 'pin', 'trapped-piece', 'removes-defender', 'promotion', 'undefended-piece'];
const mainTactic = (tactics: Tactic[]): Tactic | undefined => tactics.sort((a, b) => MOTIF_ORDER.indexOf(a.motif) - MOTIF_ORDER.indexOf(b.motif))[0];

interface Facts {
  verdict: MoveVerdict;
  config: ClassificationConfig;
  previous: AppliedMove | undefined;
  /** The engine's best line from the position before the move. */
  best: AppliedMove[];
  /** The opponent's best line after the move. */
  reply: AppliedMove[];
}

interface Strength {
  /** Completes "24...Nf3+ ...": "forks the king and the queen and wins a queen for a knight". */
  clause: string;
  tactic: Tactic | undefined;
}

/** What a capture wins on the spot, counting the best recaptures and what the opponent had just taken. */
function directGain(move: AppliedMove, previous: AppliedMove | undefined): { value: number; won: PieceSymbol[]; lost: PieceSymbol[] } | null {
  if (!move.captured || move.enPassant) return null;
  const { value, taken } = exchange(parseBoard(move.before), squareIndex(move.from), squareIndex(move.to));
  const net = value - (previous?.captured ? PIECE_VALUE[previous.captured] : 0);
  if (net < 2) return null;
  const own = taken.filter((_, index) => index % 2 === 0);
  const other = [...taken.filter((_, index) => index % 2 === 1), ...(previous?.captured ? [previous.captured] : [])];
  return { value: net, ...netMaterial(own, other) };
}

/**
 * What is strong about the first move of a line, for the side that plays it. Null when nothing concrete is.
 * `previous` is the opponent's move before it: what that move captured is part of the bill.
 */
function findStrength(line: readonly AppliedMove[], previous?: AppliedMove): Strength | null {
  const [move, ...rest] = line;
  if (!move) return null;
  const outcome = materialOutcome(previous ? [previous, ...line] : line, move.color);
  const tactic = mainTactic(findTactics(move, rest));
  const idea = tactic && tactic.motif !== 'undefended-piece' ? tactic.text : '';

  const direct = directGain(move, previous);
  let wins = '';
  if (direct && outcome.value >= direct.value - 1) {
    wins = `wins ${describeMaterial(direct)}`;
  } else if (outcome.value >= 1) {
    // A gain that only comes after several moves is the engine's word, not something to see on the board.
    wins = `wins ${describeMaterial(outcome)}${outcome.plies - (previous ? 1 : 0) > 3 ? " in the engine's line" : ''}`;
  }
  const clause = [idea, wins].filter(Boolean).join(' and ');
  return clause ? { clause, tactic } : null;
}

/** What a move wins in pawns, when the opponent then plays the given line. */
const balanceAfter = (move: AppliedMove, reply: readonly AppliedMove[]): number => materialOutcome([move, ...reply], move.color).value;

interface Reason {
  text: string;
  theme: Theme;
}

/** Why an error is an error. The strongest reason comes first. */
function findReasons({ verdict, config, best, reply }: Facts): Reason[] {
  const { move, scoreBefore, scoreAfter } = verdict;
  const [me, opponent] = [move.color, opposite(move.color)];
  const [refutation] = reply;
  const [missedMove] = best;
  const reasons: Reason[] = [];

  const allowed = mateFor(scoreAfter, opponent);
  if (allowed !== null && mateFor(scoreBefore, opponent) === null && refutation) {
    reasons.push({
      theme: 'allowed-mate',
      text: refutation.mate ? `It allows mate at once: ${moveText(refutation)}.` : `It allows a forced mate in ${allowed}: ${lineText(reply, 5)}.`,
    });
  }
  const missed = mateFor(scoreBefore, me);
  if (missed !== null && mateFor(scoreAfter, me) === null && missedMove) {
    reasons.push({ theme: 'missed-mate', text: missed === 1 ? `${moveText(missedMove)} was mate.` : `There was a forced mate in ${missed}: ${lineText(best, 5)}.` });
  }

  const played = balanceAfter(move, reply);
  const possible = materialOutcome(best, me).value;
  if (allowed === null && possible - played >= 1) {
    const [strength, first] = played <= -1 ? [findStrength(reply, move), refutation] : [findStrength(best), missedMove];
    const isFork = strength?.tactic?.motif === 'fork';
    const isLine = strength?.tactic !== undefined && LINE_MOTIFS.has(strength.tactic.motif);
    if (played <= -1 && strength && first) {
      const takesPiece = first.captured !== undefined && first.captured !== 'p' && played <= -2;
      const theme: Theme = isFork ? 'allowed-fork' : isLine ? 'allowed-line' : takesPiece ? 'hung-piece' : played > -2 ? 'lost-pawn' : 'lost-material';
      reasons.push({ theme, text: `${moveText(first)} ${strength.clause}.` });
    } else if (possible >= 1 && strength && first && missed === null) {
      const theme: Theme = isFork ? 'missed-fork' : isLine ? 'missed-line' : first.captured && first.captured !== 'p' ? 'missed-capture' : 'missed-material';
      reasons.push({ theme, text: `It misses ${moveText(first)}, which ${strength.clause}.` });
    }
  }
  if (reasons.length === 0) {
    reasons.push({
      theme: 'positional',
      text: `${refutation ? `After ${moveText(refutation)}, ` : ''}${sideName(opponent)} ${standing(scoreAfter, opponent, config)}. Before the move the evaluation was ${formatScore(scoreBefore)}.`,
    });
  }
  return reasons;
}

/** What a good move achieves, or null when there is nothing concrete to say. */
function achievement({ verdict: { move, scoreAfter }, previous, reply }: Facts): string | null {
  if (move.mate) return 'It is checkmate.';
  const mate = mateFor(scoreAfter, move.color);
  if (mate !== null) return `It leads to a forced mate in ${mate + 1}.`;
  if (move.captured && previous?.captured && previous.to === move.to) return `It takes back the ${PIECE_NAME[move.captured]}.`;
  const strength = findStrength([move, ...reply]);
  return strength ? `It ${strength.clause}.` : null;
}

const LIMIT_NAME = { inaccuracy: 'good', mistake: 'inaccuracy', blunder: 'mistake' } as const;

const count = (moves: number) => `${moves} ${moves === 1 ? 'move' : 'moves'}`;
const pawns = (centipawns: number) => String(centipawns / 100);

/** What follows when a mate takes longer, by its length. */
const SLOWER_RULE: Partial<Record<number, string>> = {
  1: 'One move longer is Excellent, more is a Miss.',
  2: 'One move longer is Excellent, two are Good, more is a Miss.',
  3: 'Up to two moves longer is Excellent, more is Good.',
  4: 'Up to three moves longer is Excellent, more is Good.',
};

/** The rule behind a class that comes from a forced mate. */
function describeMateRule(change: MateChange, kind: MoveClass): string {
  const [short, long] = [`a mate in ${SHORT_MATE} or less`, `a mate in ${SHORT_MATE + 1} or more`];
  switch (change.kind) {
    case 'slower':
      return `There was a mate in ${change.mate}, and now it takes ${count(change.by)} longer. ${SLOWER_RULE[change.mate] ?? 'With a mate that long any later one is Excellent.'}`;
    case 'gone':
      return `There was a mate in ${change.mate}, and it is gone. ${
        change.mate <= SHORT_MATE ? `Letting ${short} go is always a Miss.` : `Letting ${long} go is Good with more than ${pawns(STILL_WON)} pawns left, otherwise a Miss.`
      }`;
    case 'allowed':
      return `It lets the opponent mate in ${change.mate}. ${
        change.mate <= SHORT_MATE
          ? `Allowing ${short} is at least a Mistake.`
          : `Allowing ${long} is at least an Inaccuracy, but Good when the position was ${pawns(LOST_ANYWAY)} pawns or more behind anyway.`
      }`;
    case 'sooner':
      return `The opponent had a mate in ${change.mate + change.by}, now it is one in ${change.mate}. ${
        kind === 'excellent' ? 'When the game is lost anyway, that is Excellent.' : 'To be mated that much sooner is an Inaccuracy.'
      }`;
  }
}

/** One sentence for a sound move whose class comes from a forced mate. */
function describeMateChange(change: MateChange, opponent: string, best: string): string {
  switch (change.kind) {
    case 'slower':
      return `It still mates, but ${count(change.by)} later than ${best}.`;
    case 'gone':
      return `It lets a mate in ${change.mate} go, but the position stays won.`;
    case 'allowed':
      return `The position was lost anyway, but now ${opponent} has a forced mate in ${change.mate}.`;
    case 'sooner':
      return 'The mate could not be stopped any more.';
  }
}

function describeRule({ verdict, config }: Facts): string {
  const { kind, bestPoints, playedPoints, loss, alternative, offer, scoreAfter, move, gift } = verdict;
  const change = `Expected points ${points(bestPoints)} → ${points(playedPoints)}`;
  const lost = `${change}, a loss of ${points(loss)}`;
  const after = points(expectedPoints(scoreAfter, move.color, config.curve));
  if (verdict.mate) return describeMateRule(verdict.mate, kind);
  switch (kind) {
    case 'book':
      return `The move belongs to a known opening line and loses ${points(loss)}, less than ${points(config.bookMaxLoss)}.`;
    case 'brilliant':
      return `Loses ${points(loss)} (allowed: ${points(config.brilliantMaxLoss)}), offers material worth ${offer?.value ?? 0} ${offer?.value === 1 ? 'pawn' : 'pawns'}, still has ${after} expected points (at least ${points(config.brilliantMinAfter)})${
        alternative ? `, and the best other move gives ${points(alternative.points)} (at most ${points(config.brilliantMaxAlternative)})` : ''
      }.`;
    case 'great': {
      const gap = `The second-best move gives ${points(alternative?.points ?? 0)} instead of ${points(bestPoints)}. A gap of ${points(config.greatMinGap)} makes a move Great`;
      if (!move.captured) return `${gap}.`;
      return turnsGame(verdict, config)
        ? `${gap}; one that wins material also has to punish an error. The opponent's last move changed who is better: before it, ${sideName(move.color)} had ${points(bestPoints - gift)} expected points.`
        : `${gap}, and this capture wins no material.`;
    }
    case 'best':
      return verdict.isOnlyLegal ? 'There was no other legal move.' : `${change}. Nothing is lost.`;
    case 'excellent':
      return `${lost}. Below ${points(config.excellent)} a move is Excellent.`;
    case 'good':
      return `${lost}. From ${points(config.excellent)} to ${points(config.good)} a move is Good.`;
    case 'tricky':
      return `${lost}, which alone would make it ${loss < config.good ? 'Good' : 'an Inaccuracy'}. It is Tricky because the natural answer costs the opponent ${points(
        verdict.problem?.kind === 'bait' ? verdict.problem.cost : (verdict.problem?.gap ?? 0),
      )} (at least ${points(config.trickyMinTrap)}).`;
    case 'miss':
      return `${lost}. The opponent's last move had given away ${points(gift)}, and that chance is gone again.`;
    default:
      return `${lost}. From ${points(config[LIMIT_NAME[kind]])} on it is ${article(CLASS_NAME[kind].toLowerCase())}.`;
  }
}

/** Explains a verdict in words, using only what the engine and the rules of chess say. */
export function explain(
  verdict: MoveVerdict,
  { line, evidence, config, opening }: { line: GameLine; evidence: GameEvidence; config: ClassificationConfig; opening: Opening | null },
): Explanation {
  const { ply, move, kind, bestMove, alternative, offer, accepted, scoreBefore, scoreAfter, problem } = verdict;
  const me = sideName(move.color);
  const best = applyLine(move.before, evidence.positions[ply - 1]?.lines[0]?.pv ?? []);
  const reply = applyLine(move.after, evidence.positions[ply]?.lines[0]?.pv ?? []);
  const facts: Facts = { verdict, config, previous: line.moves[ply - 2], best, reply };
  const rule = describeRule(facts);
  const details: string[] = [];
  const lines: ExplainedLine[] = [];
  const themes: Theme[] = [];
  const bestText = best[0] ? moveText(best[0]) : bestMove;

  const addAccepted = () => {
    const capture = offer && applyMove(move.after, offer.acceptance);
    if (!capture || !accepted) return null;
    const follow = applyLine(capture.after, accepted.line.pv);
    lines.push({ label: 'If it is taken', moves: [capture, ...follow], score: accepted.line.score });
    return { capture, follow };
  };
  const addBest = () => {
    if (best.length > 0) lines.push({ label: 'Best', moves: best, score: scoreBefore });
  };
  const addReply = (label: string) => {
    if (reply.length > 0) lines.push({ label, moves: reply, score: scoreAfter });
  };

  let headline: string;
  switch (kind) {
    case 'book':
      headline = opening ? `Opening theory: ${opening.name}.` : 'Opening theory.';
      break;

    case 'brilliant': {
      const piece = PIECE_NAME[offer!.piece];
      headline =
        offer!.how === 'moved'
          ? `A sound sacrifice: ${me} puts the ${piece} where it can be taken.`
          : `A sound sacrifice: ${me} leaves the ${piece} on ${offer!.square} to be taken.`;
      const taking = addAccepted();
      if (taking) {
        const { capture, follow } = taking;
        const [answer] = follow;
        const outcome = standing(accepted!.line.score, move.color, config);
        details.push(
          answer?.mate
            ? `If ${sideName(capture.color)} takes with ${moveText(capture)}, ${moveText(answer)} is mate.`
            : answer
              ? `If ${sideName(capture.color)} takes with ${moveText(capture)}, ${moveText(answer)} follows and ${me} ${outcome}.`
              : `After ${moveText(capture)}, ${me} ${outcome}.`,
        );
        // Many offers are sound because the material comes back. The reader should know when that is the point.
        const balance = materialOutcome([move, capture, ...follow], move.color);
        if (!answer?.mate && balance.value >= 1) details.push(`In the engine's line, ${me} then wins ${describeMaterial(balance)}.`);
        else if (!answer?.mate && balance.value === 0) details.push(`In the engine's line, ${me} gets the material back.`);
      }
      const other = alternative && applyMove(move.before, alternative.move);
      if (other) details.push(`After the best other move, ${moveText(other)}, ${me} ${standing(alternative.score, move.color, config)}.`);
      // When taking is the best defence, the first line has already shown it.
      if (reply[0]?.uci !== taking?.capture.uci) addReply('Best defence');
      break;
    }

    case 'great': {
      const after = expectedPoints(scoreAfter, move.color, config.curve);
      const goal =
        turnsGame(verdict, config) ? 'turns the game'
        : after >= 0.8 ? 'keeps the win'
        : after >= 0.53 ? 'keeps the advantage'
        : after >= 0.44 ? 'keeps the balance'
        : 'keeps the game alive';
      headline = `The only good move: it ${goal}.`;
      const what = achievement(facts);
      if (what) details.push(what);
      if (verdict.gift >= config.missMinGift && facts.previous) details.push(`It punishes ${moveText(facts.previous)}.`);
      const other = alternative && applyMove(move.before, alternative.move);
      if (other) details.push(`After the next best move, ${moveText(other)}, ${me} ${standing(alternative.score, move.color, config)}.`);
      if (offer?.isSacrifice && accepted) addAccepted();
      addReply('Likely next');
      break;
    }

    case 'best': {
      headline = verdict.isOnlyLegal ? 'The only legal move.' : verdict.isFirstChoice ? "The engine's first choice." : `As good as the engine's first choice, ${bestText}.`;
      const what = achievement(facts);
      if (what) details.push(what);
      addReply('Likely next');
      break;
    }

    case 'excellent':
    case 'good': {
      headline =
        verdict.mate ? describeMateChange(verdict.mate, sideName(opposite(move.color)), bestText)
        : kind === 'excellent' ? `Practically as good as ${bestText}.`
        : `A sound move. ${bestText} was slightly better.`;
      const what = achievement(facts);
      if (what) details.push(what);
      addBest();
      break;
    }

    case 'tricky': {
      if (problem?.kind === 'bait') {
        headline = `Not the strongest move, but it sets a trap.`;
        const taking = addAccepted();
        if (taking) {
          const outcome = standing(problem.accepted.line.score, move.color, config);
          details.push(
            `Taking the ${PIECE_NAME[problem.offer.piece]} with ${moveText(taking.capture)} looks natural, but it is a mistake: ${taking.follow[0] ? `after ${moveText(taking.follow[0])} ` : ''}${me} ${outcome}.`,
          );
        }
      } else {
        headline = 'Not the strongest move, but hard to answer.';
        const answer = reply[0];
        if (problem?.kind === 'only-answer' && answer) {
          const threat = problem.threat.kind === 'mate' ? `mate with ${problem.threat.move.san}` : problem.threat.kind === 'fork' ? 'two pieces at once' : 'to win material';
          details.push(`It threatens ${threat}, and ${moveText(answer)} is the only good answer.`);
        }
      }
      details.push(`The engine prefers ${bestText} (${formatScore(scoreBefore)}).`);
      addBest();
      addReply('Correct answer');
      break;
    }

    case 'miss': {
      const strength = findStrength(best);
      const mate = mateFor(scoreBefore, move.color);
      headline =
        mate !== null
          ? `A missed chance: ${mate === 1 ? `${bestText} was mate` : `${bestText} starts a forced mate in ${mate}`}.`
          : strength
            ? `A missed chance: ${bestText} ${strength.clause}.`
            : `A missed chance: with ${bestText}, ${me} ${standing(scoreBefore, move.color, config)}.`;
      if (facts.previous && verdict.gift >= config.missMinGift) details.push(`The opponent's ${moveText(facts.previous)} was an error that could have been punished.`);
      details.push(`After ${moveText(move)}, ${me} ${standing(scoreAfter, move.color, config)}.`);
      themes.push(...findReasons(facts).map((reason) => reason.theme).filter((theme) => theme.startsWith('missed') || theme === 'positional'));
      if (themes.length === 0) themes.push('missed-material');
      addBest();
      addReply('Best reply');
      break;
    }

    default: {
      const reasons = findReasons(facts);
      headline = reasons[0]!.text;
      details.push(...reasons.slice(1).map((reason) => reason.text));
      themes.push(...reasons.map((reason) => reason.theme));
      if (!themes.some((theme) => theme.startsWith('missed'))) {
        const strength = findStrength(best);
        details.push(`Better was ${bestText}${strength ? `, which ${strength.clause}` : ''}: ${me} ${standing(scoreBefore, move.color, config)}.`);
      }
      addBest();
      addReply('Best reply');
    }
  }
  return { headline, details, rule, lines, themes };
}
