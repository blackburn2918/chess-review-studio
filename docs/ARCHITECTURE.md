# Chess Review Studio: architecture

Sections 1 to 4 and 6 were written before any application code, on 2026-12-24, from an inspection of the machine
and of the sources the app depends on. Section 5 was completed at the end and says what was checked, and how.

## 1. What the inspection found

| Checked | Result |
| --- | --- |
| Existing project | None. The parent folder holds unrelated projects, so this one gets its own folder. |
| Toolchain | Node 22.22, npm 9.2, Firefox 161 (snap). No Chrome. 16 logical cores with AVX2. |
| Official Stockfish 18 release | 27 native binaries, **no WASM build**. A port is needed for a browser. |
| WASM port | `stockfish@18.0.8` (nmrugg/stockfish.js, GPL-3.0, the one Chess.com sponsors). |
| Same nets as official? | Yes: `nn-c288c895ea92` and `nn-37f18f62d772`, the names in the official source. |
| Same search as official? | Yes: replaying the official bench gives **2,050,811 nodes**, exactly the official signature. The 7 MB "lite" build does not match (2,568,240), so it is only an explicit opt-in. |
| Lichess API | Public, allows browser calls. |
| Chess.com API | The documented Published-Data API is public and allows browser calls, but is indexed by *player*, not by game id. The site's own per-game endpoint is disallowed in its `robots.txt`, so it is not used. |

### How to spend the CPU on a review

48 middlegame positions, MultiPV 2, WASM in Node:

| Strategy | Depth 16 | Depth 18 | Slowest position |
| --- | --- | --- | --- |
| 1 engine, 8 threads | 939 ms/position | 2731 ms/position | 52.8 s |
| 4 engines, 1 thread each | **228 ms/position** | **432 ms/position** | 4.2 s |
| 6 engines, 1 thread each | 138 ms/position | not measured | 1.5 s |

Parallel single-threaded engines are about four times faster, have no long outliers, need no special
HTTP headers, and are **deterministic**: the same game with the same settings always gets the same
review. The cost is memory, about 570 MB per engine.

## 2. Architecture

```
 PGN / Lichess / Chess.com / manual
              |
         importers ---> chess (rules, game tree, PGN, openings, phases, attack maps)
              |                                   |
              v                                   v
          library  <---  review runner  --->  engine pool --> N x Stockfish 18 (Web Workers)
        (IndexedDB)            |
              |                v  raw engine lines per position (stored as they arrive)
              |         classification (pure function of moves + engine lines + thresholds)
              |                |
              v                v
          insights         statistics --> UI (board, panels, graph) --> exporters (PGN, PDF)

 board position ----> live analysis ----> 1 x multi-threaded Stockfish 18
```

| Module | Owns | May not import |
| --- | --- | --- |
| `src/chess` | Rules (chess.js), game tree, PGN reader, openings, phases, attack maps, exchange evaluation | everything below |
| `src/engine` | UCI parsing, one-engine client, pool, live analysis, worker transports, loading and keeping the engine's file | UI, classification |
| `src/classification` | Expected points, thresholds, the level of a game, forced mates, sacrifice and tactic detection, the eleven classes, explanations | UI, engine |
| `src/review` | Which searches to run, resume and cancel, accuracy, phases, performance estimate | UI |
| `src/importers`, `src/exporters` | Lichess, Chess.com, PGN text, annotated PGN, PDF | UI |
| `src/library` | IndexedDB, search, recurring mistakes | UI |
| `src/state`, `src/ui` | Stores, board, panels, dialogs, effects, sound | |

The "may not import" column is enforced by the linter, not by convention.

The folder `android` holds a small app that shows the built page on Android ([README](../android/README.md)). It answers the page's requests with the
files from its own package, so to the page it looks like a web server. What only Android can do, the page asks for through `AndroidApp` in
`src/state/device.ts`. In a browser that is not there, and the page does without.

Three decisions carry most of the weight:

1. **Raw engine lines are stored; classes are computed.** Changing a threshold or a rating re-labels a game at
   once without running the engine again, and any label can be traced back to the numbers behind it.
2. **All scores are from White's side** from the UCI parser onwards. Side-relative scores never leave
   the engine module. This removes the most common source of sign bugs.
3. **The engine sits behind a small transport interface**, so the same client code runs against a Web
   Worker in the browser and against the same WASM file in Node for the integration tests.

### Engine reliability

- One command queue per engine. A new search never starts before the previous `bestmove` arrives.
- After a crash, or when it no longer answers, the engine is restarted and the position is searched again. A
  position that keeps failing is marked and skipped; the rest of the review continues.
- Depth is never the only limit. Ordinary positions took the live engine 22 seconds to depth 24 (median of 44, eight threads).
  After 26.Qxd4+ in Kasparov – Topalov, where a long forced line turns up in the middle of the search, it had not got there
  after 20 minutes and 2.2 billion nodes. Reviews therefore also have a limit in nodes, which keeps them repeatable, and the
  live engine has one in seconds. Only a live search with depth 0 has no end, because the user asked for that.
- Silence does not prove that a search hangs. In that same search the engine printed nothing for twelve minutes and still
  obeyed "stop" at once. A silent engine is therefore asked whether it is there before it is restarted. An engine that
  answers but never ends a search with a time limit is restarted as well.
- The page loads the 113 MB engine file once and gives the compiled result to every engine. When engines loaded it
  themselves, Chromium completed only one of several downloads at a time and the others failed (`ERR_CACHE_WRITE_FAILURE`).
- An engine that cannot start holds nothing up: it takes no work before it runs, and the others take over what it leaves behind.
- On a website the file is on its way for as long as the connection takes. The time that an engine has for starting counts from when the file is
  there. A download is given up only when nothing has arrived for 45 seconds.
- Multi-threaded build fails to start: fall back to the full single-threaded build, and say so.
- Results are saved while the review runs. Closing the tab or pressing Stop loses nothing; the review
  resumes with the positions that are still missing.
- The engine never runs on the UI thread.

A test in the desktop app's browser pane showed that it blocks a worker started by another worker by
URL. The engine is therefore started by a small host script that starts its helper threads from a
blob. That works in the pane and in Firefox (about 3.4 and 4.1 million nodes/s with 8 threads).

### Measured in the finished app

- A game of 82 half-moves takes about 48 seconds at standard strength with four engines (Core i5-13400F, Firefox).
- In the production build, with a reader stepping through the game during that review, frames took 17 ms at the
  median and 33 ms at the 95th percentile. The longest single pause was 175 ms.
- Classification runs on the page. Opening a long reviewed game for the first time costs up to about 0.2 seconds; after that a few
  milliseconds, because the slow part (what can be captured after each alternative move) is remembered. The lists of key
  moments and tactical chances wait until a review is finished.

## 3. Classification

These were the starting rules. [CLASSIFICATION.md](CLASSIFICATION.md) has the final ones.

Follows the idea and the cutoffs in Chess.com's
[published article](https://support.chess.com/en/articles/8572705-how-are-moves-classified-what-is-a-blunder-or-brilliant-etc):
an evaluation becomes *expected points* (0 = lost, 0.5 = even, 1 = won) and a move is judged by how many it gives away.

| Class | Rule (all numbers are settings) |
| --- | --- |
| Book | The position is in the openings table, all earlier ones were too, and the move is not itself a serious error |
| Brilliant | Best or nearly best, **and** a real piece sacrifice, **and** not losing afterwards, **and** not already winning without it |
| Great | The only good move: the second-best move is clearly worse; not a routine recapture |
| Best | The engine's first choice, or exactly equal to it |
| Excellent / Good | Loses under 0.02 / under 0.05 |
| Tricky | Good or Inaccuracy by points, but sets a concrete problem: a sacrifice or a threat whose answer is hard to find |
| Inaccuracy / Mistake / Blunder | Loses 0.05 or more / 0.10 or more / 0.20 or more |
| Miss | An opportunity was there (usually just after an opponent's error), it was not taken, and the position is not worse than before the opportunity |

Every label carries the numbers and the rule that produced it, plus a concrete reason taken from the
engine's own line (what is lost, what was missed, which tactic).

## 4. Statistics

- **Accuracy**: Lichess's published formula, per move and per game. Not Chess.com's CAPS2, which is not public. (Changed on
  2026-12-31, see [CLASSIFICATION.md](CLASSIFICATION.md#5-accuracy-and-centipawn-loss).)
- **Average centipawn loss**, and counts per class.
- **Phases**: Lichess's published rule for where the middlegame and endgame begin.
- **Performance estimate**: "typical of players rated about N", from a curve fitted on public games
  that go through this same pipeline, always shown with its error range and never called a rating.

## 5. Milestones and what was checked

| # | Milestone | Checks that were run |
| --- | --- | --- |
| 1 | Inspection | Sections 1 and 2 |
| 2 | Board and legal moves | Perft counts of six reference positions; dragging, clicking, castling, promotion and arrows in the browser; component tests of the board |
| 3 | Stockfish 18 | The official bench signature, as a permanent test; crash, stall, stop and fallback tests with the real engine in Node, among them an engine that still answers while its search hangs; a runaway live search ended by its time limit in Node, Firefox and the Chromium pane; crash and restart of the browser workers in Firefox; tests of the pool with engines that never start or die for good; the review of a game of 87 half-moves with four engines in Firefox and in the Chromium pane |
| 4 | Import and library | Tests on well-formed and broken PGN; live imports from Lichess and Chess.com; files with 540 and 5,000 games; choosing files, choosing none, and dropping them in Firefox |
| 5 | Move-by-move analysis | Tests in which a review is interrupted and resumed, and in which all engines are killed: both end with the evidence of an undisturbed review |
| 6 | Classification and statistics | Tests for all eleven classes; the special verdicts in nine famous games compared with how those moves are known; the explanations of the notable moves read in four famous and four club games; phases and centipawn loss compared with Lichess; labels and accuracy compared with Chess.com, three games of it by a command that can be repeated ([results](CLASSIFICATION.md#8-how-close-it-comes-to-chesscom)) |
| 7 | Dashboard, graph, effects | Both themes at 1440 pixels and the dark one at 500 pixels width in Firefox; an axe scan of the analysis page in both themes, the other pages in the light and four dialogs in the dark theme, without violations |
| 8 | Exports, search, recurring mistakes | Exported PGN read back with the same moves and without problems; two PDF reports rendered and looked at |
| 9 | Full pass | All tests; on the final production build in Firefox: import from files, a dropped file, both kinds of link and by hand, the review of an 87-move game, both exports, search, deleting, settings, a file with 5,000 games, a browser storage that is full, and leaving the page while the engine runs; most of this also on the development build; the main paths in the desktop app's Chromium pane |

**Not checked:** Safari itself, a regular Chrome or Edge, real phones and tablets, and machines with little memory. What was tried instead:

- At the size of an iPad, upright and on its side, the analysis page fitted in headless Chromium, and pieces could be moved by tapping and by
  dragging. At six widths from 360 to 1440 pixels the library showed the names of the players, and no label of a move was cut off.
- The website was served the way GitHub Pages does it, from a folder and without the headers for threads, and visited with headless Chromium as an
  iPhone and as a computer: import, review, a connection on which the full engine took 75 seconds to arrive, and a second visit that did not
  load it again.
- The same with WebKitGTK 2.52.6 on Linux, which shares its engine with Safari: import, a review with the small and with the full engine, and
  a reload, without errors. The full engine gave the same figures as in Chromium. With two small engines in the review and a third for the live
  board the page took up to 680 MB, with one full engine and another for the live board 1,320 MB.

None of this says how much memory a real iPhone or iPad allows.

The Android app has not been seen working on a phone. What was tried:

- The files of the signed package were shown to headless Chromium under the app's own address, with a stand-in for the Android side: the full engine from
  the package, a review, the back gesture, a PDF report that arrived whole, the screen kept on during the review, and the change to the small engine after
  Android has ended the page.
- Google's linter passes without a warning. The shrunk package still contains every method that the page and Android call.
- The emulator with Android 16 had to run without hardware acceleration. The app was installed there and opened with its icon, and then Android's WebView
  itself ended with an error about a minute after it was started. An empty test app with nothing but a WebView ended at the same address of the same
  library. So this says nothing about the app, and the page has not been seen inside of it. How the sounds sound was not checked either, only that they play without errors. Dropping a file was tried with a simulated drop, not by dragging one out of a
file manager.

What turned out differently from the plan:

- **Second looks and offers** became stages of their own. A single pass misjudged some sacrifices and could not say what
  happens when a piece is taken.
- **The performance estimate** is weaker than hoped, because one game carries little information about a rating. The app shows a wide range
  and says so.
- **Four classification rules were corrected after reading real games:** a recapture was counted twice, detours that win a piece straight back
  counted as sacrifices, baits counted that only work if the opponent ignores an attacked queen, and delivering mate was "Great". Each of
  these was covered by a test. The second correction was taken back later, see "Accuracy and Brilliant" below.
- **The list of waiting reviews** is remembered when the page is closed. That was missing until a batch got lost in a trial.
- **Importing files** was tried late, and the trial found real errors: closing the file chooser without a choice closed the whole import
  window, a dropped folder failed silently, and the text of a large file made the page stutter. All are fixed, and tests cover them. One
  import is limited to 10,000 games, because each takes about 50 kB of memory while it is being chosen.
- **The live engine** had only a depth as its limit. In a trial one search was still running after ten minutes; measured again, the same
  position was not done after twenty. It has a time limit now, and a test with that position.
- **The first review in a Chromium browser** ran on one engine for a minute and could stop short of the end, because the other engines
  had failed to load their file and nobody noticed. A game of 87 half-moves was stuck after three minutes. Now all its positions are
  searched after 20 seconds there, and the whole review takes 36 seconds in Firefox.
- **Accuracy and Brilliant** are closer to Chess.com than planned, because a comparison showed large differences and the user wanted
  Chess.com's view. Accuracy used Lichess's formula and is now an average of move scores that was fitted to Chess.com's figures. A piece
  that is won straight back no longer rules out Brilliant. Figures in the library are brought up to date when the app starts.
- **Great and Book** were changed once more after the project was finished, to follow Chess.com's own labels in three games. The first rule for
  Great was a guess from the published wording: it asked for too large a gap, left out answers to a threat, and treated all captures alike.
  It found 5 of 16 Great moves, the new one finds 11. `npm run compare:labels` measures this, so that no rule has to be changed on a guess.
  The review of the rapid game was looked at in headless Chromium, started with settings that the version before had saved.
- **The rating matters for the labels** after all. A first look at three games had shown nothing, and the plan above calls Chess.com's curve
  simply unknown. 77,696 published moves with Chess.com's own evaluations then showed that the curve gets steeper with the level of the
  game, and that forced mates have rules of their own. Both are built in. In games of titled players 60% of the labels are the same now, 54% with
  the first version. The rules for mates were checked with the finished code against 2,057 of those moves, 1,979 of them right.
- **The app is a website now**, which was not planned. A page that anyone can open has other problems than one on the own computer: the engine's file was
  loaded again on every visit, a connection under 15 Mbit/s was taken for an engine that does not start, and a phone would have run up to
  four engines of 600 MB. The library had no room for the names of the players on a phone. All of this is solved and has tests, except for the
  layout, which was measured in a browser.
- **Errors that nothing had caught** were invisible: a full disk made saving fail without a word, and a page that could not be loaded stayed
  empty. Both now say what happened.

## 6. Known limits

1. **It will not match Chess.com label for label.** Their Game Review runs on their own closed engine, and their
   rating-dependent curve and accuracy formula are not public. The published rules are followed; the rest is our own and
   documented. 60% to 67% of the labels are the same ([measurements](CLASSIFICATION.md#8-how-close-it-comes-to-chesscom)).
2. **A Chess.com game URL needs one player's username.** The documented API has no lookup by game id.
   Saved usernames are tried automatically.
3. **One game cannot reveal a rating.** The estimate is a comparison with typical games, with a wide range.
4. **Memory**: about 570 MB per review engine, 190 MB for a small one. The number of engines is chosen from the machine and is a setting.
5. **Multi-threading needs cross-origin isolation headers.** The included dev and preview servers send
   them. Other hosts must too, or the app uses the single-threaded build. GitHub Pages cannot send them.
6. **Standard chess only**, including custom start positions. No Chess960 or variants.
7. **The library lives in this browser.** Clearing site data deletes it, so there is a full export.
8. Stockfish 19 has been released since (September 2026). This project uses 18 because the brief asks for it;
   the version is one dependency and one constant.
