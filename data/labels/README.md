# Games with the labels of Chess.com's Game Review

`npm run compare:labels` compares them with the labels of this app. `npm run compare:labels -- --moves` also lists every move that has
another label.

## The games

| Game | Labels | Chess.com's engine |
| --- | --- | --- |
| Rapid game between players rated 475 and 455, June 2026 | All 111 | `torch-human`, reviewed on 2026-07-22 |
| Byrne - Fischer, 1956 | The notable ones | Not recorded, reviewed by July 2026 |
| Kasparov - Topalov, 1999 | The notable ones of moves 7 to 39 | Not recorded, reviewed by July 2026 |

They come from the public repository [jonasyr/SecondBoard](https://github.com/jonasyr/SecondBoard) at commit `e4b978a` (MIT licence,
Copyright (c) 2026 Jonas): the first from a recorded review, the others read from screenshots. The usernames were left out. Chess.com
added Tricky on 2026-12-15, so none of these games can say anything about that label.

These are only three games with 16 Great moves, and the rules for Great and Book were found on them. A good result here is therefore no
proof that other games match as well.

## The format

`games.pgn` is ordinary PGN. The comment after a move is its label on Chess.com, spelled as there: `{Great}`. Two tags are needed:

- `Id` names the file with the engine's output.
- `Labels "all"` means that every move has its label. `Labels "notable"` means that Chess.com's list showed only some, as it does unless
  *Move Strength Coloring* is set to *All Moves*: a move without a comment was then Best, Excellent, Good, Book or Forced.

`WhiteElo` and `BlackElo` should be there too, because the labels depend on the level of the game. Without them the standard curve applies.
The ratings of the two famous games are those in SecondBoard's PGN files; there were no official ones in 1956.

`{?}` is a move whose label nobody has seen. It is left out. `{Forced}`, the only legal move, counts as Best, because this app has no such
class.

## Adding a game

Add it to `games.pgn` and run the command. It names a move or a label that it cannot read. Then it analyses the game once with the app's
standard settings (Stockfish 18, depth 16, three lines, second looks) and stores the output in `evidence`. After that a comparison takes
about a second. When the moves of a game are corrected, it is analysed again.

At the end, add the new results to `tests/unit/classification/labels.test.ts`, so that a later change to a rule cannot make them worse
without anybody noticing.
