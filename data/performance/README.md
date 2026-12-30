# Data behind the performance estimate

`players.csv` has one row per player and game: speed, rating, number of moves, average centipawn loss and
accuracy. It contains no names and no moves.

- 1,137 rated standard games from public Lichess arenas and from leading players' recent games, fetched on
  2026-12-24 through the public API, balanced over speed and rating level (about 800 to 3000).
- Every game went through this app's own engine code and statistics: Stockfish 18 with the full networks,
  depth 12, one line, a fresh hash for every position.
- Players with a provisional rating, berserked games and games under 24 half-moves were left out, and so were
  players with fewer than ten judged moves.

The accuracy column comes from the formula that the app used until 2026-12-31. The performance estimate does not use it.

`npm run fit:performance` fits the formula in `src/review/performance.ts` and prints its error.

45 of the games were analysed again with the app's standard settings (depth 16, three lines, second looks).
Average centipawn loss correlated at 0.97 with the depth 12 values, and the estimate moved by -22 points on
average, so no correction is applied.
