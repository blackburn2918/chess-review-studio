# Level and Mates Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Labels that depend on the level of the game, and Chess.com's rules for forced mates.

**Architecture:** `atLevel` turns the saved limits into those of one game before anything is classified, so `classifyGame` and `explain` keep their interfaces. Mates get a module of their own, which says what a move changed about a mate and which label follows; `classify.ts` asks it after Best and before the points.

**Tech Stack:** TypeScript, Vitest.

**Spec:** docs/superpowers/specs/2026-12-31-level-and-mates-design.md

## Global Constraints

- Scale 0.9 up to level 750, 1.75 from 1900, linear in between; no level, no change. Ratings outside 100 to 4000 do not count.
- The numbers for mates exactly as in the spec. Miss: at least 0.35, room 0.15.
- Accuracy, Brilliant's own limits and the saved settings are not changed. `FORMULAS` goes to 5.
- Each rule has a test that fails without it. Everything in the repository is in English.

## Review Focus

- A game without ratings, or with "?" or "-" as rating: labels as before (Task 1).
- The ratings of a reviewed game are edited: the library shows the same counts as the analysis page (Task 1).
- Stalemate instead of a mate: a Miss, not a crash (Task 2).
- A Good or Miss that comes from a mate with no points lost: the explanation must not speak of a loss from 0.02 to 0.05 (Task 2).
- An en passant capture that is the only good move: it wins a pawn, so it is no trade (Task 3).

---

### Task 1: Level

**Files:** Create `src/classification/level.ts`, `tests/unit/classification/level.test.ts`. Modify `src/state/analysis.tsx`, `src/state/reviews.ts`, `src/state/game.ts`, `src/ui/analysis/BoardPane.tsx`, `src/ui/analysis/EvalGraph.tsx`, `src/ui/settings/SettingsPage.tsx` (note), `scripts/labels.ts`, `data/labels/games.pgn` (ratings), `tests/unit/state/reviews.test.ts`, `tests/unit/classification/labels.test.ts`.

**Interfaces:** `levelOf(headers: Readonly<Record<string, string | undefined>>): number | null`, `atLevel(config: ClassificationConfig, level: number | null): ClassificationConfig`. `GameAnalysis` gets `config: ClassificationConfig`, the limits at the level of the open game. `refreshFigures(gameId: string): Promise<void>` in `reviews.ts`. `LabelledGame` gets `level: number | null`.

- [ ] **Step 1: Failing tests:** `levelOf` for two ratings (1200 and 1400: 1300), one, none, `?`, `0` and `99999`; `atLevel` gives 0.9 at 400 and 750, 1.325 at 1325, 1.75 at 1900 and 2800, and the same object for null; the same loss is Good at 600 and a Mistake at 2500; stored figures follow edited ratings.
- [ ] **Step 2:** Run them, see them fail. **Step 3:** Implement. **Step 4:** Run them and `npm run compare:labels`. Raise the guard. Commit.

### Task 2: Mates

**Files:** Create `src/classification/mates.ts`, `tests/unit/classification/mates.test.ts`. Modify `src/classification/classify.ts`, `src/classification/explain.ts` and their tests.

**Interfaces:** `type MateChange = { kind: 'slower' | 'sooner'; mate: number; by: number } | { kind: 'gone' | 'allowed'; mate: number }`; `mateChange(before: Score, after: Score, color: Color): MateChange | null`; `labelByMate(change: MateChange, before: Score, after: Score, color: Color, byPoints: MoveClass): MoveClass`. `MoveVerdict` gets `mate: MateChange | null`.

- [ ] **Step 1: Failing tests:** one row per cell of the spec, both colours, stalemate; in `explain.test.ts` the rule and headline of a slower, a gone, an allowed and a sooner mate.
- [ ] **Step 2:** Run them, see them fail. **Step 3:** Implement. **Step 4:** Run them and `npm run compare:labels`. Raise the guard. Commit.

### Task 3: Miss and Great

**Files:** Modify `src/classification/classify.ts`, `src/classification/explain.ts` and their tests.

- [ ] **Step 1: Failing tests:** a gift in a position under 0.35 is no Miss; one that gives back 0.12 more than the gift is; an even trade that is the only good move is Great and its rule says that it wins nothing; an en passant capture is not.
- [ ] **Step 2:** Run them, see them fail. **Step 3:** Implement. **Step 4:** Run them and `npm run compare:labels`. Raise the guard. Commit.

### Task 4: Measure, documents, check

- [ ] **Step 1:** `FORMULAS` 5, with the test that old figures are refreshed.
- [ ] **Step 2:** Measure the 17 and 16 games outside the repository again with the finished code; expected close to 67.5% and 59.9%.
- [ ] **Step 3:** CLASSIFICATION.md (sections 2, 3, 7, 8), ARCHITECTURE.md, CLAUDE.md, README, data/labels/README.md.
- [ ] **Step 4:** `npm run check`; the finished app in Chromium with a library of the version before.
- [ ] **Step 5:** Self-review of the whole branch, fixes with tests, push.
