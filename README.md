# Chess Review Studio

Review your chess games with Stockfish 18 on your own device. Import a game, and the app looks at every
move, says how good it was and why, shows what would have been better, and finds the mistakes that keep
coming back.

**Open it in the browser: <https://blackburn2918.github.io/chess-review-studio/>**

Everything runs in the browser. There is no account, no server and no subscription. The app goes online only
when you ask it to fetch a game from Lichess or Chess.com.

![The analysis page with a brilliant move by Kasparov](docs/images/analysis.png)

## On the web

The page above is this app, always as it is in the `main` branch. There is nothing to install. The engine runs in your browser and your games stay
there; the page only delivers its files.

- **The first visit loads the engine:** 113 MB on a computer, 7 MB on a phone or a tablet. After that the page keeps it.
- **On an iPhone or iPad**, open the page in Safari, tap *Share* and *Add to Home Screen*, and use it from there. Import your games there and
  not in Safari, because the two do not share them. Safari also deletes the data of a page after seven days of use without a visit, but
  not that of apps on the Home Screen. **On Android**, Chrome offers *Install app* or *Add to Home screen* in its menu.
- **Phones and tablets start with the small engine**, because a page may use little memory there. Its labels differ a little from those of the full
  one ([how much](docs/CLASSIFICATION.md#the-small-engine)). *Settings, Live engine, Networks* changes it for the live board and for reviews.
- The live engine uses one thread there. The headers that threads need cannot be set on GitHub Pages.
- This was tried with Chromium in the size of a phone and with WebKitGTK, which shares its engine with Safari, but not on a real phone.
- Every browser has a library of its own. *Settings, Your games, Export all* saves the games as PGN, to import them somewhere else.

## On Android

`npm run build:android` makes an APK of about 85 MB, a file that a phone installs directly. [android/README.md](android/README.md) says what that needs.

- Everything is inside, both engines too. Only importing games from Lichess and Chess.com needs a connection.
- Phones that are sold with 6 GB of memory or more use the full engine, as a computer does, the others the small one. If Android runs out of memory all
  the same, the app goes on with the small engine and says so.
- PGN files and PDF reports go through Android's *Share* window.
- It needs Android 8 or newer, and an *Android System WebView* from the last three years, which the Play Store updates by itself.

## On your own computer

You need [Node.js](https://nodejs.org) 22.12 or newer and a current browser. The app was tested in Firefox 161 and in the
Chromium browser of the Claude desktop app. Chrome and Edge are built on Chromium too, but were not tried, and neither was Safari itself.

```bash
npm install
```

```bash
npm run dev
```

Then open <http://localhost:5273>. The first command also puts the Stockfish 18 files in place (about 230 MB,
from the npm package).

For daily use, the finished build starts faster:

```bash
npm start
```

This builds the app and opens it at <http://localhost:5274>. The two addresses have separate libraries, because
browsers keep the data of every address apart. For the same reason the app never moves to another port by
itself: if one is taken, the start stops with a message. Usually the app is then already running.

**Memory:** every review engine needs about 600 MB, or 200 MB with the small one. The app picks one to four of them from what the
browser says about the machine, and the number can be changed in the settings.

## Use

**Bring in games.** Press <kbd>I</kbd>, or drop a PGN file anywhere on the page. The import box takes

- PGN text or files, with one game or thousands (10,000 at once at most). Broken games are kept up to the first illegal
  move, and the app says where that is. Every move is checked, so a file with 5,000 games took about a minute;
- a link to a Lichess game or study;
- a link to a Chess.com game. Their public interface finds games by player, so the app asks once for the username of either player. With your username in the settings, your own games need only the link;
- the name of a player on either site, to choose from their recent games;
- a position in FEN notation.

**Enter a game yourself.** Press <kbd>N</kbd> and move the pieces of both sides.

**Review.** A single imported game is reviewed at once. A 41-move game took 48 seconds at standard strength on the desktop
computer this was built on. You can stop at any time, close the page, and continue later: what was analysed is kept.

**Read the review.** Go through the game with the arrow keys. For every move you see its class, the reason in
words, the better line, and the numbers behind the verdict under *Why this class?* Click any move in any line
to play it on the board. Your own ideas are judged live as well.

**Find patterns.** The *Insights* page collects the errors of all reviewed games of one player: what kind they
are, what they cost, in which phase and which openings they happen, and how many were made with little time.
Every example opens on the board, one move before the mistake.

**Take it with you.** Press <kbd>X</kbd> for an annotated PGN that other chess programs can read, or a PDF
report with diagrams.

| Key | | Key | |
| --- | --- | --- | --- |
| <kbd>←</kbd> <kbd>→</kbd> | one move back or forward | <kbd>F</kbd> | flip the board |
| <kbd>Home</kbd> <kbd>End</kbd> | first or last position | <kbd>B</kbd> | show the best move |
| <kbd>↑</kbd> <kbd>↓</kbd> | other alternatives | <kbd>E</kbd> | live engine on or off |
| <kbd>Space</kbd> | play through the game | <kbd>R</kbd> | review |
| <kbd>Esc</kbd> | leave a side line | <kbd>M</kbd> | sound on or off |

Draw arrows and circles with the right mouse button; <kbd>Shift</kbd>, <kbd>Alt</kbd> and <kbd>Ctrl</kbd>
change the colour. Press <kbd>?</kbd> for the whole list.

![Statistics, phases and key moments](docs/images/statistics.png)

## What the numbers mean

- **Classes** (Brilliant to Blunder) follow the rules Chess.com has published, with the app's own reading where the
  published text leaves room. Most limits can be changed in the settings, and every game is re-labelled at once. As on Chess.com, the
  same slip counts for more between strong players. For that the app needs the ratings, which imported games usually have. They can also be
  entered with *Edit game details*.
- **Accuracy** is an average of move scores, built like Chess.com's. Chess.com has not published its formula, so this one was fitted to
  its accuracies in 213 public games. It is typically 3 points off.
- The **performance estimate** says which rating is typical for moves like these. It comes from 1,137 public games
  that went through this same app. One game says little about a player: only two out of three were within
  490 points of their estimate, so the app always shows the range. **It is not a rating.**

[docs/CLASSIFICATION.md](docs/CLASSIFICATION.md) explains every rule and how it was checked. Labels can differ from those of
other sites. This project is not connected with Chess.com or Lichess and does not claim to
reproduce their analysis.

## The engine

On a computer the app uses the full Stockfish 18 networks, not a reduced version. Its bench signature is identical to the
official release (2,050,811 nodes), and a test checks this. The live board uses several threads. Reviews use
several single-threaded engines side by side, which is faster for whole games and makes every review repeatable:
the same game and settings give the same result, to the last digit.

The live engine stops at depth 24 or after 60 seconds, whichever comes first, and says so when it was the time. Some
positions need many minutes for the last few plies. Both limits are in the settings; with depth 0 it searches until you
move on.

Threads need two HTTP headers, which `npm run dev` and `npm start` send:

```
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Embedder-Policy: require-corp
```

If you put the `dist` folder on another web server, configure them there. Without them everything still works,
with one thread for the live board. The folder can be served from any address, also from a folder below it.
[.github/workflows/website.yml](.github/workflows/website.yml) puts it on GitHub Pages whenever `main` changes.

The website at <https://blackburn2918.github.io/chess-review-studio/> runs that way, because GitHub Pages cannot send these
headers. `.github/workflows/pages.yml` builds it again after every push to `main`.

## Good to know

- **Your library lives in this browser.** Clearing the browser's data for this page deletes it. *Settings, Your games,
  Export all* saves every game as PGN. Reviews are not part of that file, but they can be made again.
- Use one tab at a time. A second tab shows changes made in the first one only after a reload.
- Standard chess only, from any starting position. No Chess960 and no variants.
- Chess.com's public archive has no unfinished games and no games against bots.

## Development

```bash
npm run check
```

runs the type check, the linter and all tests. Single parts: `npm run test:unit` (seconds),
`npm run test:integration` (about a minute; runs the real engine).

```bash
npm run compare:labels
```

compares the labels with Chess.com's in a few games whose labels are known. [data/labels](data/labels/README.md) explains how to add one.

| Folder | Contents |
| --- | --- |
| `src/chess` | Rules, game tree, PGN, openings, phases, attack maps, tactics |
| `src/engine` | UCI protocol, one engine, the pool, live analysis |
| `src/classification` | Expected points, the eleven classes, explanations |
| `src/review` | The stages of a review, accuracy, statistics, performance estimate |
| `src/importers`, `src/exporters` | Lichess, Chess.com, PGN and PDF |
| `src/library` | IndexedDB, search, recurring mistakes |
| `src/state`, `src/ui` | Stores and everything on screen |
| `samples` | PGN files for trying out and for the tests |
| `data` | Openings table, the data behind the accuracy and the performance estimate, games with Chess.com's labels |
| `scripts` | Preparing the engine, fitting the formulas, comparing the labels |

The linter keeps the layers apart: nothing below `src/state` may import React or the interface.
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) describes the design and why it is that way.

## Licences

Stockfish is free software under the GNU General Public License, version 3; its licence is copied next to the engine
files. The other parts and their licences are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
The piece drawings and sounds were made for this project.
