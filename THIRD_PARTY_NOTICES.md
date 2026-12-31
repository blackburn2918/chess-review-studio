# Third-party notices

| Part | Used for | Licence |
| --- | --- | --- |
| [Stockfish 18](https://github.com/official-stockfish/Stockfish) by the Stockfish developers, in the WebAssembly port [stockfish.js](https://github.com/nmrugg/stockfish.js) 18.0.8 by Nathan Rugg, sponsored by Chess.com | Chess engine | GPL-3.0 |
| [chess.js](https://github.com/jhlywa/chess.js) | Rules of chess | BSD-2-Clause |
| [lichess-org/chess-openings](https://github.com/lichess-org/chess-openings) | Openings table | CC0-1.0 (public domain) |
| [jonasyr/SecondBoard](https://github.com/jonasyr/SecondBoard), Copyright (c) 2026 Jonas | Chess.com's labels for three games in `data/labels`. They are not part of the app. | MIT |
| [React](https://react.dev), [Recharts](https://recharts.org), [Zustand](https://github.com/pmndrs/zustand), [pdf-lib](https://pdf-lib.js.org), [Tailwind CSS](https://tailwindcss.com), [Vite](https://vite.dev) | Interface, charts, state, PDF, styles, build | MIT |
| [idb](https://github.com/jakearchibald/idb), [Lucide](https://lucide.dev) | IndexedDB, icons | ISC |
| [AndroidX](https://developer.android.com/jetpack/androidx) activity, core and webkit, with the Kotlin libraries they need, and the [Gradle](https://gradle.org) wrapper | The Android app and its build | Apache-2.0 |
| [Hanken Grotesk](https://fontsource.org/fonts/hanken-grotesk), [Source Serif 4](https://fontsource.org/fonts/source-serif-4) | Fonts | OFL-1.1 |

**Stockfish** runs as a separate program inside a Web Worker and talks to the app through the UCI text
protocol. Its files are not modified. The licence text is served next to them as `engine/COPYING.txt`. The source code
of this exact version is at <https://github.com/nmrugg/stockfish.js>. Whoever passes on a build of this app
also passes on Stockfish and has to follow its licence. The website at <https://blackburn2918.github.io/chess-review-studio/>
does that too. Its settings page links to the licence text and to the source code.

**Published methods.** The rule for the phases of a game follows `Divider` from
[scalachess](https://github.com/lichess-org/scalachess) (MIT licence, Copyright (c) 2012-2014 Thibault Duplessis).
Accuracy follows the formula at <https://lichess.org/page/accuracy>. The classes follow the
[article by Chess.com](https://support.chess.com/en/articles/8572705-how-are-moves-classified-what-is-a-blunder-or-brilliant-etc).
The code for all three was written for this project.
