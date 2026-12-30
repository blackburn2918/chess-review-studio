# Data behind the accuracy formula

`players.csv` has one row per player and game: speed, rating, the accuracy Chess.com shows for the game, and what this app's engine
said about each of the player's moves. The two players of a game follow each other. It contains no names and no moves.

- 213 public games from December 2026 whose accuracies Chess.com lists in its public interface, 22 to 24 for each of nine rating levels
  from 115 to 3500, at most two found through the same player. Bullet, blitz, rapid and a few daily games.
- Every game went through this app at standard strength: Stockfish 18, depth 16, three lines, second looks.
- In the column `moves`, `=` is a move that lost nothing or is opening theory, `~` a mate that took longer than necessary, and
  `35/-60` the evaluation in centipawns before and after any other move, from the player's side. `M` is a forced mate for the player and
  `-M` one for the opponent. Moves without an alternative are left out.

`npm run fit:accuracy` fits the formula in `src/review/accuracy.ts` and prints its error on games that were left out of the fit.

Three numbers were not fitted, because the accuracies hardly depend on them. They follow the one Chess.com review whose scores per move
are known (from the public repository jonasyr/SecondBoard): the lowest score near -100, 80 for a slower mate, and 30 when a mate slips
away.
