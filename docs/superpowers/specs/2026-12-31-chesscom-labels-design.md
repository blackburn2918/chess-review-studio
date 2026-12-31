# Labels closer to Chess.com: Great, Book, and a way to measure it

Approved by the owner in chat on 2026-12-31.

## Why

The owner wants the labels of this app to match Chess.com's Game Review. Great is the weakest label (12 of 53 found in the first
comparison), and nobody could check a change: the labelled games of that comparison are not in the repository.

## What the data showed

The public project [SecondBoard](https://github.com/jonasyr/SecondBoard) (MIT licence) holds Chess.com's labels for three games, from
July 2026 with the engine `torch-human`: a rapid game between players rated 475 and 455 with every label, and Byrne – Fischer 1956 and
Kasparov – Topalov 1999 with the notable labels. Together 280 moves, 16 of them Great.

- Today's rule finds 5 of the 16 and adds 4 that Chess.com does not list. It misses them for three reasons: the limit of 0.15 is too
  high (20...f5), answers to a threat count as obvious (22...Bd5+), and so do captures that turn the game (28.Rxd5).
- Chess.com does not call ordinary captures Great, even when they are the only good move.
- In the rapid game Chess.com counts five book moves, this app three: one position of the line is missing in the openings table.

## Goals

- **Great:** the best move, when every other move would be a mistake (0.10 or more worse) and the position is not lost. A capture counts
  only when it punishes an error that changed who is better: from losing to equal, or from equal to winning. Never Great: recaptures,
  forced replies, mate, promotion to a queen, the later moves of a mating combination.
- **Book:** lasts until the last known opening position. A gap of at most two half-moves is another move order, not the end of theory.
- **A command, `npm run compare:labels`,** that shows for every label how many are right, missed and extra. New games are added as PGN.
- The texts that explain a label stay true. Reviewed games get the new labels without running the engine again.

## Not goals

- Brilliant stays as it is: the owner chose its looser rule.
- No dependence on the rating, and no other curve or limits. Both were tested without a benefit (below). *Found to be wrong for the rating later
  the same day, with 77,696 moves instead of three games: see section 8 of docs/CLASSIFICATION.md.*
- Miss for slower mates, and Tricky: they need more labelled games. The data is older than Chess.com's Tricky label.

## Approaches

| | Approach | Verdict |
| --- | --- | --- |
| A | Rules from Chess.com's published wording, checked against its real labels | **Chosen.** 11 of 16 Great with 4 extra, on the same three games. |
| B | A curve that depends on the rating | No better: 3.25 points off instead of 3.23 on held-out accuracies, and no pattern in the labels. |
| C | Drop the filter for obvious moves, or call nearly best moves Best | More wrong labels than right ones. |

## Constraints

- The rule was found on the same three games that measure it. New games will probably match less well, and the documents say so.
- Usernames are left out of the data.
- Saved settings contain the old limit of 0.15, so they need a new version. `FORMULAS` goes up.

## Left to the builder

The format of the files, the layout of the report, and where the comparison code lives, as long as the app does not load it.
