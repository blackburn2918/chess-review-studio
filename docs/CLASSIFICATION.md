# How moves are judged

Everything on this page is computed from two things: the moves, and what Stockfish 18 said about the positions.
Nothing is random and nothing is looked up in a list of famous moves. The code is in `src/classification` and
`src/review`, and every number marked with ⚙ can be changed in the settings.

## 1. What the engine is asked

A review has three stages.

1. **Survey.** Every position of the game is searched to the chosen depth (standard: 16) with three lines.
2. **Second looks**, four plies deeper, where the first answer may be wrong: positions in which the engine changes its
   mind from one move to the next, and moves that offer a piece.
3. **Offers.** For sacrifices and possible traps, the engine also searches the position *after* the piece is
   taken. This is where "If Black takes with …" comes from.

Each search starts with an empty memory on a single thread. The same game with the same settings therefore always gives
the same result. This was checked across two browsers and across interrupted and resumed reviews.

## 2. Expected points

An evaluation in pawns says little by itself: two pawns decide an even game and mean nothing when a queen ahead.
So every evaluation is first turned into *expected points*, from 0 (lost) over 0.5 (even) to 1 (won):

```
expected points = 1 / (1 + e^(-0.00368208 × steepness × centipawns))
```

The constant ⚙ is the one [Lichess published](https://lichess.org/page/accuracy). A forced mate counts as 1 or 0.

**The steepness depends on the level of the game**, because the same evaluation decides more between strong players. The level is the average
of the two ratings in the PGN, or the only one that is known:

| Level | up to 750 | 1000 | 1325 | 1600 | from 1900 | not known |
| --- | --- | --- | --- | --- | --- | --- |
| Steepness | 0.9 | 1.08 | 1.33 | 1.53 | 1.75 | 1 |

Chess.com also adjusts its curve to the ratings, but has not published how. The two ends come from games whose labels are known. The
straight line between them is a guess, because there are hardly any such games between 830 and 1900 ([section 8](#where-the-new-rules-come-from)).
Ratings are taken as the PGN gives them, although Lichess and FIDE use other scales than Chess.com. The labels, their explanations, the
evaluation bar and the graphs use this curve. The accuracy (section 5) uses the one with steepness 1 for every game.

A move **loses** the expected points of the engine's first choice minus those of the position after the move. The first
choice itself loses nothing, even when the next search sees things differently.

## 3. The classes

The first rule that applies decides.

| | Class | Rule |
| --- | --- | --- |
| 1 | **Book** | The move belongs to a line that the openings table knows, and so did all before it. Up to two positions in a row may be missing in the table, because that is only another order of moves. The move loses less than 0.15 ⚙ and is not mate. |
| 2 | **Brilliant** | A sound sacrifice, see below. |
| 3 | **Great** | The engine's choice, and every other move is worse by 0.10 ⚙ or more, so it would be a mistake. A capture that wins something needs more, see below. Not given when the second-best move still wins easily (0.88 ⚙), when the position stays bad (under 0.35 ⚙), or for forced replies, promotions to a queen, mate itself, and the later moves of a mating combination. |
| 4 | **Best** | The engine's first choice, a move with exactly the same evaluation, or an equally short mate. |
| 5 | *A forced mate* | The move changed something about a forced mate. Then fixed rules decide, [see below](#forced-mates). |
| 6 | **Miss** | Loses 0.10 ⚙ or more, but mostly gives back what the opponent's last move had given away (at least 0.10 ⚙): the position is at most 0.15 worse than before that move. At least 0.35 must have been possible. |
| 7 | **Tricky** | Good or Inaccuracy by points, but it sets a real problem, see below. |
| 8 | **Excellent** | Loses less than 0.02 ⚙ |
| | **Good** | Loses less than 0.05 ⚙ |
| | **Inaccuracy** | Loses less than 0.10 ⚙ |
| | **Mistake** | Loses less than 0.20 ⚙ |
| | **Blunder** | Loses 0.20 ⚙ or more |

The limits 0.02, 0.05, 0.10 and 0.20 and the ideas behind the special classes come from Chess.com's
[article on move classification](https://support.chess.com/en/articles/8572705-how-are-moves-classified-what-is-a-blunder-or-brilliant-etc). The exact
conditions for the special classes are this project's own.

### Brilliant

All of these have to be true:

- **A piece is really offered.** The opponent can take a piece for clearly less than it is worth: for pawns only, or at a loss of
  two pawns or more. All recaptures on the square are counted, and pinned defenders are not. An even trade is no offer.
- **It was a choice.** If every legal move loses material, saving one of two attacked pieces is not a sacrifice. Neither is a move
  after a check that left at most five answers.
- **It is sound.** The move loses at most 0.05 ⚙, no more than a Good move.
- **It is not desperate:** at least 0.45 ⚙ expected points remain.
- **It was needed.** Without the sacrifice, no other move gives more than 0.92 ⚙.

The material may come back, or the piece may be protected by a mate: Chess.com counts such moves too, and the explanation says
what the point is.

Leaving the same piece on the same square again is not a new idea and does not count twice.

### Great captures

Chess.com calls few captures Great, even where nothing else was good ([the numbers](#where-the-new-rules-come-from)). So here

- a recapture is never Great.
- A capture that wins nothing, after the best exchange on its square, counts like a quiet move.
- One that wins material is Great only when the opponent's last move was an error of 0.10 ⚙ or more that changed who is better: from losing
  (under 0.35 ⚙) to about equal, or from about equal to winning (0.65 or more, the same distance from the other end).

How quickly the engine finds a move does not matter: an answer to a threat can be Great too.

### Forced mates

Chess.com does not judge these moves by points but by fixed rules, which can be read off its own numbers
([section 8](#where-the-new-rules-come-from)). They are not settings.

| What the move does | Class |
| --- | --- |
| It still mates, but later | From a mate in one: one move longer is Excellent, more is a Miss. From two: one is Excellent, two are Good, more is a Miss. From three: up to two are Excellent, more is Good. From four: up to three are Excellent, more is Good. From a longer one: always Excellent. |
| It lets a mate go | A mate in three or less: a Miss. A longer one: Good with more than 2.25 pawns left, otherwise a Miss. |
| It lets the opponent mate | In three moves or less: at least a Mistake. In more: at least an Inaccuracy, but Good when the position was 9.5 pawns or more behind anyway. A Miss stays a Miss, and points that say something worse decide. |
| It is mated sooner than necessary | Excellent. But an Inaccuracy when a mate in three or more is now one in one, or a mate in five or more is now one in two. |

### Tricky

The move is Good or an Inaccuracy, it is not a retreat or a recapture, and one of these is true:

- **A bait.** Something can be taken, taking it costs the opponent 0.10 ⚙ or more, and the punishment was not visible beforehand.
- **A threat with one answer.** The move threatens mate or material, only one reply keeps the balance (the next one is
  0.10 ⚙ worse), the engine itself needs a depth of 7 ⚙ to settle on it, and the engine's own choice does not make the same kind of threat.

## 4. Explanations

The sentences are put together from the engine's lines and the rules of chess: what is captured in the line and what comes
back, whether a mate appears or disappears, and tactics that can be recognised on the board (forks, pins, skewers,
discovered attacks, double checks, trapped pieces, removed defenders, back-rank mates, promotions). If none of that explains the
change, the text only states the evaluations. It does not invent a reason.

"In the engine's line" marks gains that come after several moves.

## 5. Accuracy and centipawn loss

Accuracy is built the way Chess.com builds it: every move gets a score, and the accuracy is their plain average.

```
score = 200 × e^(-4.7 × expected points lost) - 100
```

- The best move and book moves score 100, a loss of 0.05 scores 58, one of 0.15 about zero, and throwing a won game away nearly -100.
- Evaluations are held at 10 pawns. A mate that takes longer than it had to scores 80. A move that lets a forced mate slip away, or
  allows one, scores at most 30, even when the game was decided anyway.
- The only legal move has no score. The average is never shown below 0.

Chess.com has not published how it scores a move, so this is an approximation. Its shape was found with one review whose scores are
known, and the number 4.7 was fitted to Chess.com's accuracies for 213 public games. `npm run fit:accuracy` repeats the fit, and
[data/accuracy](../data/accuracy/README.md) describes the data. On games left out of the fit it is typically 3.3 points off.

The centipawn loss of a single move counts for at most 1000. In an earlier comparison with 50 analysed Lichess games the average was
within one centipawn for all 100 players. The phases of a game follow Lichess's rule; the boundaries were identical in all 75 games
compared.

## 6. The performance estimate

> rating ≈ 2627 − 547 · ln(average centipawn loss + 5) + 376 · ln(number of moves)

**It answers one question:** if nothing is known about a player except the moves of this one game, what is the best guess for their rating
on Lichess?

- **Data:** 1,137 rated public games, 2,274 players from about 800 to 3000, analysed by this app. See
  [data/performance](../data/performance/README.md). `npm run fit:performance` repeats the fit.
- **Error:** on games that were not used for the fit, two out of three players were within 490 points. The app shows this range and
  rounds to 50.
- **More inputs do not help.** Accuracy, blunders, mistakes and the speed of the game together improved the error by about 2%.

What follows from this:

- One game is weak evidence. Accuracy in a single blitz game has a correlation of only about 0.5 with the player's rating.
- The estimate leans towards the middle. Very strong players are usually estimated too low and beginners too high. That is what a
  careful guess has to do when the evidence is weak.
- It is on the Lichess scale, which differs from FIDE and Chess.com ratings.
- It is not shown for fewer than ten moves.

When the PGN contains the player's real rating, the app shows it next to the estimate, so the two cannot be confused.

## 7. How the rules were checked

**Games whose verdict is known.** The nine famous games in `samples/famous-games.pgn` were reviewed at depth 16. Among the results:

| Move | Verdict here | How the move is known |
| --- | --- | --- |
| Morphy 16.Qb8+ (1858) | Brilliant | The queen sacrifice that ends the Opera Game |
| Anderssen 19.Rad1 (1852) | Tricky: 19…Qxf3 loses | Long praised for its depth, although 19.Be4 is objectively stronger |
| Rubinstein 22…Rxc3, 23…Rd2 (1907) | Brilliant, Brilliant | The double offer of "Rubinstein's Immortal" |
| Fischer 11…Na4, 17…Be6 (1956) | Brilliant, Brilliant | The two moves that made the "Game of the Century" |
| Kasparov 24.Rxd4, 25.Re7+, 36.Bf1 (1999) | Brilliant, each | The sacrifice, its point, and the hidden finish |
| Topalov 24…cxd4 | Mistake | 24…Kb6 would have held |
| Kasparov 28.Qc3 | Miss | 28.Ra7 was stronger |
| Carlsen 50.Qh6+ (2016) | Brilliant | The last move of the 2016 world championship |

In these nine games 3.4% of all moves are Brilliant and 6.2% Great. The two games with ratings were judged at their level. In 16 ordinary
games of players rated around 750 there were 4 Brilliant and 26 Great moves among 1,278. Those games are not in the repository.

**Tests.** Every class has tests for moves that must get it. The point limits are tested from both sides, and the special classes also with
look-alikes that must not get them. A second set reviews real games with the real engine.

## 8. How close it comes to Chess.com

An exact match is not possible. Chess.com's Game Review now runs by default on its own engine, Torch Human, which is closed source,
and its rating-dependent curve, accuracy formula and rating estimate are not published. Its help pages also say that the same move can get
another label on the website than in the app.

### Results

Measured on 2026-12-31 at standard strength. The second version brought new rules for Great and Book. The third, the one described here,
also knows the level of a game and the rules for forced mates.

| The same label as on Chess.com | First version | Second | Third |
| --- | --- | --- | --- |
| 18 games, nearly all between players rated 390 to 830 (1,471 labels) | 63.4% | 64.2% | 66.6% |
| 16 games of titled players (1,083 labels) | 54.1% | 55.7% | 60.1% |
| The rapid game in `data/labels`, 475 against 455 (111 labels) | 56% | 60% | 61% |

In the third version 95.1% of the labels in the 18 games and 92.5% in the 16 games are the same or one step apart. Label by label, with the
moves that have it only here in brackets:

| Label | On Chess.com, 18 games | First version | Third | On Chess.com, 16 games | First version | Third |
| --- | --- | --- | --- | --- | --- | --- |
| Brilliant | 5 | 4 (+4) | 4 (+4) | 23 | 18 (+5) | 16 (+3) |
| Great | 49 | 11 (+1) | 26 (+6) | 68 | 14 (+6) | 40 (+11) |
| Best | 483 | 389 (+130) | 384 (+114) | 434 | 326 (+136) | 325 (+106) |
| Excellent | 307 | 189 (+175) | 179 (+147) | 156 | 77 (+154) | 73 (+127) |
| Good | 201 | 90 (+106) | 106 (+118) | 73 | 17 (+77) | 22 (+76) |
| Book | 113 | 99 (+2) | 102 (+4) | 131 | 71 (+7) | 76 (+4) |
| Inaccuracy | 130 | 63 (+64) | 71 (+51) | 60 | 19 (+51) | 26 (+47) |
| Mistake | 97 | 30 (+20) | 38 (+15) | 77 | 18 (+21) | 30 (+23) |
| Miss | 51 | 29 (+14) | 41 (+16) | 34 | 11 (+13) | 22 (+10) |
| Blunder | 35 | 29 (+16) | 28 (+11) | 27 | 15 (+17) | 21 (+20) |

The 18 games were collected by [ChessProfessor](https://github.com/carlopognant-spec/ChessProfessor), which has no licence, the 16 by
[open-brilly-finder](https://github.com/Dash1971/open-brilly-finder), which is under the AGPL. So this repository contains only what came out.

How far these numbers can be trusted:

- **The rules for mates and for Miss** were read off games of titled players. The weaker players' games had no part in that, and match
  better as well.
- **The two ends of the curve** were chosen on these games. When each game is judged with the steepness that fits the *other* games of its
  group best, 68.4% of the labels are the same instead of 67.6% with the standard curve (the 16 of the 18 games that have ratings), and
  59.7% instead of 56.5% (titled players). So the gain does not come from fitting the same games.
- **Between a level of 820 and 2100** no labels were compared with this app.
- **Brilliant** became a little stricter between strong players, because on a steeper curve more positions count as won without the sacrifice.

### The small engine

Phones and tablets start with the small network of Stockfish: 7 MB instead of 113, and a third of the memory. The same games with both:

| The same label as on Chess.com | Full engine | Small engine |
| --- | --- | --- |
| The 18 games at Standard | 66.6% | 63.2% |
| The 18 games at Quick | 60.4% | 58.4% |
| The 16 games of titled players at Quick | 57.1% | 55.9% |

So the small engine costs less than going from Standard to Quick. On a phone it is better to keep Standard and the small engine than the reverse.

### Where the new rules come from

open-brilly-finder has published 77,696 moves of titled players with Chess.com's label, its evaluation of the move and that of its best move.
Its names for Miss and Blunder are swapped, as [Eloholic](https://github.com/isharghura/eloholic/blob/main/docs/labels.md) found, a project that
has compared its own rules with about 1,300 games. These numbers say, read on 2026-12-31:

- **The published limits are right, but the curve is another one.** Of the 22,756 moves without a mate that Chess.com calls Excellent, Good or
  Inaccuracy, 0.02, 0.05 and 0.10 give 89% to 91% their label on a curve of 0.0071 to 0.0083, and only 57% on one of 0.0037.
- **The curve depends on the level of the game.** Games between players rated 390 to 830 fit best at 0.0030 to 0.0037, those with an average of
  about 1900 or more at the steep end. In between there is too little data. Bullet, blitz and rapid do not differ. This app's own
  evaluations fit best with 0.0031 to 0.0033 and with 0.0055 to 0.0063.
- **Forced mates have rules of their own.** Applied to Chess.com's evaluations, the ones in [section 3](#forced-mates) give its label in 1,979 of
  2,057 cases: in all 478 in which a mate takes longer, in all 356 in which it is gone, in 772 of 814 in which the opponent gets one, and in
  373 of 409 in which it only comes sooner.
- **A Miss** needs a position in which something was possible, at least about 0.35, and may give back a little more than the gift. Of 2,229
  such moves without a mate the rule finds 1,520 and marks 420 others. The one before found 1,231 and marked 534 others.
- **Best is only the first choice.** None of 34,843 other moves got it. Here a move with exactly the same evaluation is Best too: in a trial
  without that, fewer labels were the same.

The rule for Great comes from the 18 games and the three below. When nothing else was good, Chess.com called 83% of the quiet moves Great,
none of 26 recaptures, 3 of 4 captures that won nothing, and of the captures that won a piece 8 of 11 that turned the game and 3 of 13
others. A gap of 0.05 instead of 0.10 would find more of them, 35 of 49 and 56 of 68, but also mark 23 and 37 others instead of 6 and 11, and fewer labels
would be the same.

### What is still different

- **Mistakes.** On Chess.com 43% of them do not follow from the points. Its own evaluations would make 963 of 6,486 Excellent, nearly all in
  positions that were lost by five pawns or more, and 1,833 a Blunder. Perhaps it matters whether the move loses material. This is the
  largest difference that is left.
- **Openings.** Chess.com knows more lines: only 76 of the 131 Book moves of the titled players are Book here.
- **The engines.** After 32.Qxa6+ in Kasparov - Topalov Chess.com shows +2.92, and Stockfish 18 stays at +0.52 even at depth 23.
- **Tricky** could not be compared. Chess.com added it only on 2026-12-15, and none of these games has it.
- **Accuracy** does not come closer with a curve that depends on the rating: 3.25 points off on games left out of the fit, 3.23 without it.

### Three games that can be measured again

`npm run compare:labels` compares this app with Chess.com's labels in [data/labels](../data/labels/README.md): 259 half-moves in a rapid
game between players rated 475 and 455, in Byrne - Fischer 1956 and in Kasparov - Topalov 1999. The labels are from July 2026.

| Compared | On Chess.com | First version | Second | Third |
| --- | --- | --- | --- | --- |
| Great, all three games | 16 | 5 (+4) | 11 (+4) | 12 (+5) |
| Great, the rapid game alone | 4 | 1 | 4 | 4 |
| Book, the rapid game | 5 | 3 | 5 | 5 |
| All labels of the rapid game | 111 | 62 (56%) | 67 (60%) | 68 (61%) |

- **The rules for Great and Book were found on these games**, and three games are few. The results above say more.
- **Four of the five extra Great moves** are in Kasparov - Topalov, where the two engines see different things.
- **Accuracy** in the rapid game is 70.4 and 64.5 here. The average of Chess.com's move scores is 64.9 and 58.4, further apart than the
  typical 3 points. The new rules did not change this. Many of the largest differences are in the last moves before the mate.

### The first comparison

Made on 2026-12-31 at standard strength with the first version.

| Compared | With | Result |
| --- | --- | --- |
| Label of every move | 1,582 moves in 19 games whose Chess.com labels two public projects had collected | 63% the same, 94% the same or one step apart |
| Is the move an error? | The same games | 92% agreement; 35 of Chess.com's 41 blunders are blunders here too |
| Great | The same games | 12 of 53; most of the others are Best here |
| Brilliant | 100 moves that Chess.com calls Brilliant ([benchmark](https://www.chessigma.com/benchmarks/brilliant)) | 79 of 100, and 43 in these games that the benchmark does not list |
| Tricky | Three published examples | 1 of 3 |
| Accuracy | 213 public games, ratings from 115 to 3500 | Typically 3 points apart, 77% within 5; the same player is ahead in 205 games |

- **Other limits would not help.** Fitted to these labels, the first three limits came out at 0.02, 0.05 and 0.10 again, and games
  left out of the fit did not match any better.
- **Depth helps a little:** 60% of the labels were the same at Quick, 67% at Standard and 69% at Deep (617 moves).
- **Accuracy and Brilliant were adjusted to Chess.com** on the same day. Before, accuracy followed Lichess's formula and was typically
  7 points apart, and 40 of the 100 Brilliant moves were found. The looser rule for Brilliant finds more of them, and also marks
  more moves that Chess.com does not list: 43 instead of 12 in these 100 games.

Apart from that:

- Depth matters. A quick review can call a deep sacrifice a mistake, and the reverse. *Strength* in the settings trades time for certainty.
- The tactics detector knows the common patterns. A move can be strong for reasons it has no word for; then the explanation stays with the numbers.
