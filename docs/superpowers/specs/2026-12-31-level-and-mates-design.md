# Labels closer to Chess.com, part two: the level of the game, and mates

Approved by the owner in chat on 2026-12-31, with the note that Brilliant becomes a little stricter in games between strong players.

## Why

The owner wants the labels to match Chess.com's. 77,696 published moves with Chess.com's own evaluations show two things that the app
does differently (docs/CLASSIFICATION.md, section 8): the same evaluation counts for more in games between stronger players, and
everything around a forced mate follows its own rules instead of the points.

## Goals

- **Level.** The curve of a game follows the average rating of its players: 0.9 times the standard curve up to 750, 1.75 times from 1900 on, a
  straight line in between. With one rating, that one counts. Without any, nothing changes. Labels, explanations, the figures in the
  library, the evaluation bar and the graph all use the same curve. When the ratings of a reviewed game are edited, its figures follow.
- **Mates.** The rules as read from the data:
  - A mate that takes longer. From a mate in one: one move longer is Excellent, more is Miss. From two: one Excellent, two Good, more Miss.
    From three: up to two Excellent, more Good. From four: up to three Excellent, more Good. From longer ones: Excellent.
  - A mate that is gone. From a mate in one to three: Miss. From a longer one: Good with more than 2.25 pawns left, otherwise Miss.
  - A mate for the opponent. In one to three moves: at least a Mistake. In more: at least an Inaccuracy, but Good when the position was
    9.5 pawns or more behind anyway.
  - Being mated anyway, only sooner: Excellent, but an Inaccuracy when it is now mate in one, two or more moves sooner, or mate in two, three or
    more moves sooner.
- **Miss** needs a position with at least 0.35 expected points, and may give back 0.15 more than the opponent had given away (0.05 before).
- **Great** also for a capture that wins nothing, when it is no recapture: an even trade is like a quiet move.
- The texts under *Why this class?* say which of these rules decided.

## Not goals

- Accuracy stays as it is. Its curve does not depend on the rating.
- No rule that a Blunder has to lose material, and no larger opening book. Both would help, but are work of their own.
- Tricky: there are still no labelled games with it.

## Approaches

| | Approach | Verdict |
| --- | --- | --- |
| A | Read the rules from Chess.com's own numbers of titled players, and test them on the games of weaker players | **Chosen.** The games that judge the rules are not the ones they come from. |
| B | Take over the limits of another project | No. Its code has another licence, and its engine is another one. |
| C | Fit a model to the labels | No. A label has to be something that can be explained. |

Tried in a throwaway copy: 65.3% to 67.5% equal labels in 17 games up to 830, 55.7% to 59.9% in 16 games of titled players.

## Constraints

- The two ends of the curve were chosen on those same games, and between 830 and 1900 there are hardly any data. The documents say so.
- Labelled games without a licence stay out of the repository. Only results are written down.
- Ratings are taken as the PGN gives them, although Lichess and FIDE use other scales.

## Left to the builder

File names, the exact wording of the texts, and where the figures are refreshed.
