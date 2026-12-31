# Chess Review Studio

A chess analysis app that runs in the browser, modelled on Chess.com's Game Review. React 19, TypeScript, Vite, Tailwind, and
Stockfish 18 with its full networks as WebAssembly. Everything stays on the user's computer.

## Talking to the user

Reply in English or Hinglish (Hindi in Roman script). Never use Devanagari.

## Commands

- `npm install` also copies the engine (113 MB per build) from the `stockfish` package to `public/engine`. That folder is not in git.
- `npm run dev` serves http://localhost:5273, `npm start` builds and serves http://localhost:5274. Each address has its own library
  of games in the browser.
- `npm run check` runs types, lint and all tests in about 80 seconds. Run it after every change. The integration tests start up to four
  real engines, each of which takes several hundred MB of memory.
- `npm run fit:accuracy` and `npm run fit:performance` repeat the two fits behind the formulas.
- `npm run compare:labels` shows how close the labels come to Chess.com's in the games of `data/labels`, and `-- --moves` lists the moves that
  differ. Run it before and after a change to a rule. Its results are fixed in `tests/unit/classification/labels.test.ts`.

## Read first

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): the modules and what each may not import (the linter enforces it), how engine failures
  are handled, and in section 5 what was and was not checked.
- [docs/CLASSIFICATION.md](docs/CLASSIFICATION.md): every rule for the labels, the accuracy, and in section 8 how close the app comes to
  Chess.com.

## Rules of this project

- Correctness comes before looks. No invented evaluations, and no claim to reproduce Chess.com's engine or to know a real rating.
- No paid services and nothing that needs a server.
- The engine's raw output is stored; labels and figures are computed from it. When a change gives other figures for the same output, raise
  `FORMULAS` in `src/review/summary.ts`. Saved settings have their own version in `src/state/settings.ts`.
- Accuracy and Brilliant were tuned towards Chess.com on purpose. The user chose that on 2026-12-31. Ask before making them stricter.
- Great and Book follow Chess.com's labels in three games. Change them when more labelled games say so, not on a guess.
- A fix or a new rule gets a test that fails without it.
- Keep the documents true, above all the lists of what was checked and what was not.

## State on 2026-12-31

- All features of the original specification are built, and all 374 tests pass. The app was tried in Firefox and in the Chromium pane of
  the Claude desktop app, the new rules for Great and Book only in headless Chromium.
- Great: 11 of 16 found in the games of `data/labels`, 5 before, and 24 of 49 in 18 games that the rule had not seen, 11 before.
- Next: a curve that depends on the level of the game, and rules for mates. Section 8 of `docs/CLASSIFICATION.md` has what Chess.com's own numbers
  say. Tried in a throwaway copy, this raised the share of equal labels from 65% to 67% for players rated 390 to 830.
- Open compared with Chess.com: Tricky, and mates that take longer than they had to. Both need more labelled games.
- Not checked: Safari, a regular Chrome or Edge, real phones and tablets (only iPad size and touch in headless Chromium), machines with
  little memory.
