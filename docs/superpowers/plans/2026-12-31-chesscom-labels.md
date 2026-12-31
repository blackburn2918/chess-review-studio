# Labels Closer to Chess.com Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give Great and Book the rules that match Chess.com's real labels, and add a command that measures the match.

**Architecture:** The measuring comes first, so that each rule change is judged by it. Labelled games live as PGN in `data/labels`, next to the engine's stored output, and a script outside the app compares them with `classifyGame`. The rules change in `src/classification` and `src/chess/openings.ts` only.

**Tech Stack:** TypeScript, Vitest, Vite's `runnerImport` to run TypeScript from Node, Stockfish 18 through the existing engine pool.

**Spec:** docs/superpowers/specs/2026-12-31-chesscom-labels-design.md

## Global Constraints

- Great: gap 0.10 or more to every other move; `greatMinAfter` 0.35 and `greatMaxAlternative` 0.88 stay as they are.
- Book: a gap of at most two half-moves; `bookMaxLoss` 0.15 stays as it is.
- Brilliant, the curve and the other limits are not touched. No new dependency.
- No usernames in the data. SecondBoard is credited (MIT licence, Copyright (c) 2026 Jonas).
- A new rule gets a test that fails without it. `npm run check` passes at the end.
- Everything written into the repository is in English.

## Review Focus

- Settings saved with the old default 0.15: the new limit applies, but one that was chosen on purpose stays (Task 2).
- An own idea judged by the live engine, where nothing is known about the opponent's last move: no crash, and a capture is not Great (Task 2).
- A serious error inside the gap of a known opening line: judged as an error, not as Book (Task 3).
- A labelled game with a misspelt or missing label: the command names the move instead of counting wrongly (Task 1).
- A labelled game whose moves were corrected after its analysis: it is analysed again instead of being compared with the wrong evidence (Task 1).

---

### Task 1: Labelled games and `npm run compare:labels`

**Files:**
- Create: `data/labels/games.pgn`, `data/labels/README.md`, `data/labels/evidence/<id>.json`, `scripts/labels.ts`, `scripts/compare-labels.ts`, `scripts/run.mjs`
- Modify: `package.json` (script `"compare:labels": "node scripts/run.mjs scripts/compare-labels.ts"`), `THIRD_PARTY_NOTICES.md`
- Test: `tests/unit/classification/labels.test.ts`

**Interfaces:**
- Produces, in `scripts/labels.ts`:
  - `interface LabelledGame { id: string; title: string; line: GameLine; fens: string[]; complete: boolean; labels: (MoveClass | undefined)[] }`
  - `readLabelledGames(pgn: string): LabelledGame[]`
  - `interface StoredEvidence extends GameEvidence { moves: string[]; depth: number }`, `fits(game: LabelledGame, stored: StoredEvidence): boolean`
  - `classify(game: LabelledGame, evidence: GameEvidence, book: OpeningBook): MoveClass[]`
  - `interface Comparison { game: LabelledGame; kinds: MoveClass[]; same: number; near: number; counts: Record<MoveClass, { theirs: number; right: number; extra: number }> }`
  - `compareLabels(game: LabelledGame, kinds: MoveClass[]): Comparison`
  - `formatReport(results: Comparison[], withMoves: boolean): string`

The format of `games.pgn`: the label of a move is the comment after it. The tag `Id` names the evidence file. `Labels "all"` means that every move has a label; `Labels "notable"` that Chess.com's list showed only some, and a move without one is Best, Excellent, Good, Book or Forced. `Forced` is read as Best, because this app has no such class.

- [ ] **Step 1: Write the failing tests**

```ts
const pgn = (labels: string, moves: string) => `[Id "test"]\n[White "A"]\n[Black "B"]\n[Labels "${labels}"]\n\n${moves} *`;

it('reads the label of every move from the comment after it', () => {
  const [game] = readLabelledGames(pgn('all', '1. e4 {Book} e5 {Great} 2. Nf3 {Forced}'));
  expect(game).toMatchObject({ id: 'test', title: 'A - B', complete: true, labels: ['book', 'great', 'best'] });
});
it('says which label it cannot read, and which one is missing', () => {
  expect(() => readLabelledGames(pgn('all', '1. e4 {Book} e5 {Graet}'))).toThrow('test, 1...e5: "Graet" is no label');
  expect(() => readLabelledGames(pgn('all', '1. e4 {Book} e5'))).toThrow('test, 1...e5: the label is missing');
  expect(readLabelledGames(pgn('notable', '1. e4 e5 {Great}'))[0]!.labels).toEqual([undefined, 'great']);
});
it('counts what is right, missed and extra', () => {
  const [game] = readLabelledGames(pgn('all', '1. e4 {Best} e5 {Great} 2. Nf3 {Great} Nc6 {Mistake}'));
  const result = compareLabels(game!, ['excellent', 'great', 'best', 'great']);
  expect(result).toMatchObject({ same: 1, near: 3 });
  expect(result.counts.great).toEqual({ theirs: 2, right: 1, extra: 1 });
  expect(result.counts.excellent).toEqual({ theirs: 0, right: 0, extra: 1 });
});
it('leaves plain labels out where Chess.com showed only the notable ones', () => {
  const [game] = readLabelledGames(pgn('notable', '1. e4 e5 {Great} 2. Nf3 {Best}'));
  const { counts } = compareLabels(game!, ['good', 'best', 'great']);
  expect(counts.great).toEqual({ theirs: 1, right: 0, extra: 1 });
  expect(counts.good.extra + counts.best.theirs).toBe(0);
});
it('does not use evidence that belongs to other moves', () => {
  const [game] = readLabelledGames(pgn('notable', '1. e4 e5'));
  const stored = (moves: string[]) => ({ moves, depth: 16, positions: [null, null, null], accepted: {} });
  expect(fits(game!, stored(['e2e4', 'e7e5']))).toBe(true);
  expect(fits(game!, stored(['e2e4', 'c7c5']))).toBe(false);
});
```

- [ ] **Step 2: Run them** with `npx vitest run --project unit tests/unit/classification/labels.test.ts`. Expected: FAIL, `scripts/labels` does not exist.

- [ ] **Step 3: Write `scripts/labels.ts`.** One step apart means neighbours in Best, Excellent, Good, Inaccuracy, Mistake, Blunder; Brilliant, Great and Book stand with Best, Miss with Mistake, and Tricky between Good and Inaccuracy. The report has one line per game, then the table `Label / Chess.com / right / missed / extra`, and with `withMoves` every move whose label differs.

- [ ] **Step 4: Run the tests.** Expected: PASS.

- [ ] **Step 5: Add the three games** to `games.pgn` (ids `rapid-475-455`, `byrne-fischer-1956`, `kasparov-topalov-1999`), the README with source, date and engine of the labels, and the credit in the notices.

- [ ] **Step 6: Write `scripts/run.mjs` and `scripts/compare-labels.ts`.** The launcher imports a TypeScript module through `runnerImport` with the alias `@`; the module does its work at the top level, because the runner closes afterwards. For a game without fitting evidence the command runs `runReview` at Standard strength with three lines and up to four engines, and stores the result.

- [ ] **Step 7: Run `npm run compare:labels`.** Expected, with today's rules: Great 5 right, 11 missed, 4 extra; 62 of 111 labels the same in the rapid game. The second run takes about a second.

- [ ] **Step 8: Add the guard on the stored games** (the numbers of today, raised in the next tasks) and commit.

```ts
it.each([['rapid-475-455', 1, 0], ['byrne-fischer-1956', 0, 1], ['kasparov-topalov-1999', 4, 3]])('%s: Great', …right, extra…);
```

### Task 2: Great

**Files:**
- Modify: `src/classification/config.ts`, `src/classification/classify.ts`, `src/classification/explain.ts`, `src/state/settings.ts`
- Test: `tests/unit/classification/classify.test.ts`, `tests/unit/classification/explain.test.ts`, `tests/unit/state/settings.test.ts`, `tests/unit/classification/labels.test.ts`

**Interfaces:**
- Produces: `turnsGame(verdict: Pick<MoveVerdict, 'bestPoints' | 'gift'>, config: ClassificationConfig): boolean` in `classify.ts`: the opponent's last move gave away at least `missMinGift`, and that moved the player up from losing (under `greatMinAfter`) to equal, or to winning (`1 - greatMinAfter` or more).

- [ ] **Step 1: Write the failing tests**

```ts
it('is the move without which every other one would be a mistake', () => {
  expect(only(0.6, 0.49)).toBe('great');
  expect(only(0.6, 0.51)).toBe('best');
});
it('may answer a threat, however quickly the engine finds it', () => {
  const line = lineOf('Qe4+', '4k3/8/8/8/3n4/8/2Q5/4K3 w - - 0 1');
  expect(lastKind(line, evidenceFor(line, { 0: { settledAt: 1, lines: [['Qe4+', worth(0.8)], ['Qd1', worth(0.6)]] }, 1: { lines: [['Ne6', worth(0.8)]] } }))).toBe('great');
});
describe('for a capture', () => {
  const line = lineOf('Ke7 Rxd5', '4k3/8/8/3b4/8/8/8/3RK3 b - - 0 1');
  const capture = (before: number, best: number, second: number) =>
    lastKind(line, evidenceFor(line, { 0: { lines: [['Bf3', worth(before)]] }, 1: { lines: [['Rxd5', worth(best)], ['Kd2', worth(second)]] }, 2: { lines: [['Ke6', worth(best)]] } }));
  it('is given when it punishes an error that turned the game', () => {
    expect(capture(0.5, 0.86, 0.5)).toBe('great');
    expect(capture(0.2, 0.5, 0.2)).toBe('great');
  });
  it('is not given when the player was winning anyway, or without an error', () => {
    expect(capture(0.7, 0.86, 0.5)).toBe('best');
    expect(capture(0.62, 0.68, 0.5)).toBe('best');
  });
  it('is not given when nothing is known about the opponent\'s move', …the line from position 1 alone → 'best'…);
  it('is never given for a recapture', …'Bxd1 Rxd1' from '4k3/8/8/8/6b1/8/8/R2RK3 b - - 0 1', 0.5 before, 0.86 / 0.5 → 'best'…);
});
```

In `explain.test.ts`: a capture that turns the game has the headline `The only good move: it turns the game.`, the detail `It punishes 1...Ke7.`, and a rule that ends in `The opponent's last move changed who is better: before it, White had 0.50 expected points.` A quiet Great move has the rule `The second-best move gives 0.60 instead of 0.80. A gap of 0.10 makes a move Great.`

In `settings.test.ts`: saved in version 3 with `greatMinGap: 0.15` → 0.10; with 0.2 → 0.2; in version 2 both old defaults are replaced; in version 4 a chosen 0.15 stays.

- [ ] **Step 2: Run the three files.** Expected: the new tests FAIL, the old ones pass.

- [ ] **Step 3: Implement.** `greatMinGap: 0.1`. `isObvious` loses the rule for answers to threats; a capture is routine when it is a recapture or `turnsGame` is false. Settings version 4. The existing test about the mating combination gets the opponent's error before it, because its first move is a capture.

- [ ] **Step 4: Run them again, then `npm run compare:labels`.** Expected: Great 11 right, 5 missed, 4 extra; in the rapid game 4 right, 0 extra and 65 of 111 labels the same. Raise the guard to 4/0, 1/0 and 6/4. Commit.

### Task 3: Book

**Files:**
- Modify: `src/chess/openings.ts`, `src/classification/explain.ts`
- Test: `tests/unit/chess/openings.test.ts`, `tests/unit/classification/classify.test.ts`, `tests/unit/classification/explain.test.ts`, `tests/unit/classification/labels.test.ts`

- [ ] **Step 1: Write the failing tests**

```ts
it('goes on after a short gap, because that is only another move order', async () => {
  expect(followBook(await loadBook(), fensOf('1. d4 d5 2. Bf4 Nf6 3. Nf3 g5')).bookPlies).toBe(5);
  const bookOf = (...known: number[]) => ({ has: (fen: string) => known.includes(Number(fen)), nameAt: () => null });
  const plies = Array.from({ length: 12 }, (_, ply) => String(ply));
  expect(followBook(bookOf(1, 2, 5), plies).bookPlies).toBe(5);
  expect(followBook(bookOf(1, 2, 6), plies).bookPlies).toBe(2);
});
```

In `classify.test.ts`: with `bookPlies` 3, a second move that loses 0.25 is a blunder and the third is no longer Book. In `explain.test.ts`: the rule of a book move reads `The move belongs to a known opening line and loses 0.00, less than 0.15.`

- [ ] **Step 2: Run them.** Expected: the first and the last FAIL.
- [ ] **Step 3: Implement.** `followBook` accepts a known position up to three plies after the last one; the field's comment says so.
- [ ] **Step 4: Run them again, then `npm run compare:labels`.** Expected: Book 5 of 5 in the rapid game, 67 of 111 labels the same. Add this to the guard. Commit.

### Task 4: Figures, documents and the whole check

**Files:**
- Modify: `src/review/summary.ts` (`FORMULAS = 4`), `docs/CLASSIFICATION.md`, `docs/ARCHITECTURE.md`, `README.md`, `CLAUDE.md`

- [ ] **Step 1:** Raise `FORMULAS`, so that reviewed games get the new labels at the next start.
- [ ] **Step 2:** Update the documents: the rules of Great and Book, the new comparison with its size and its weakness (the rule was found on the same games), the older comparison marked as made with the rules before, the share of Great moves in the nine famous games measured again, the new command, the number of tests, and what was not checked.
- [ ] **Step 3:** Run `npm run check`. Expected: types, lint and all tests pass.
- [ ] **Step 4:** Open the app in Chromium, import the rapid game, review it, and look at 20...f5, 22...Bd5+, 28.Rxd5 and 3.Nf3 and their explanations.
- [ ] **Step 5:** Commit and push `claude/wonderful-hawking-ecl241`.
