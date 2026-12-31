# Chess Review Studio

A chess analysis app that runs in the browser, modelled on Chess.com's Game Review. React 19, TypeScript, Vite, Tailwind, and
Stockfish 18 with its full networks as WebAssembly. Everything stays on the user's device.

## Talking to the user

Reply in English or Hinglish (Hindi in Roman script). Never use Devanagari.

## Commands

- `npm install` also copies the engine (113 MB per build) from the `stockfish` package to `public/engine`. That folder is not in git.
- `npm run dev` serves http://localhost:5273, `npm start` builds and serves http://localhost:5274. Each address has its own library
  of games in the browser.
- A push to `main` publishes the app at https://blackburn2918.github.io/chess-review-studio/ (`.github/workflows/website.yml`). So nothing goes to
  `main` without a passed `npm run check` and the user's word. Phones and tablets start with the small engine there (`src/state/device.ts`).
- `npm run build:android` builds the signed APK (`android/README.md`). It needs the Android SDK, in a cloud session the environment "chess-review-studio",
  which may reach dl.google.com, and the user's two key files in `android/`: ask for them, never make a new key. Without the same key a phone does not
  accept the new version. Raise `version` in `package.json` before each build that the user gets.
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
  That Brilliant is a little stricter between strong players, because of the curve, is agreed.
- Great, Book, Miss, the curve at a level and the rules for mates follow Chess.com's labels and numbers (section 8 of
  `docs/CLASSIFICATION.md`). Change them when more labelled games say so, not on a guess.
- Other projects' labelled games stay out of the repository unless their licence fits. Results may be written down.
- A fix or a new rule gets a test that fails without it.
- Keep the documents true, above all the lists of what was checked and what was not.

## State on 2026-12-31

- All features of the original specification are built, and all 444 tests pass. The app was tried in Firefox and in the Chromium pane of
  the Claude desktop app, everything about the labels since then (Great, Book, level, mates) only in headless Chromium.
- The website is ready but not online yet. The user has to make the repository public and to switch Pages on (Settings, Pages, Source "GitHub
  Actions"), because a cloud session may not change settings on GitHub. After that a push to `main` puts it online.
- The Android app is built (folder `android`), version 0.1.0. Nobody has reported yet whether it works on a real phone, and how fast its engine is there.
  If it is too slow, a native Stockfish would be the next step. The user has the key files.
- The same label as on Chess.com: 66.6% in 18 games of players rated mostly 390 to 830 (63.4% with the first version), 60.1% in 16 games of
  titled players (54.1%).
- Next: Chess.com's Mistakes. 43% of them do not follow from the points, perhaps because it matters whether the move loses material. After
  that a larger openings table. Both are described under "What is still different" in section 8 of `docs/CLASSIFICATION.md`.
- Open compared with Chess.com: Tricky, which needs games reviewed after 2026-12-15, and everything between a rating of 820 and 2100.
- Not checked: Safari itself (only WebKitGTK, which shares its engine), a regular Chrome or Edge, real phones and tablets (only their sizes and
  touch in headless Chromium), machines with little memory.
