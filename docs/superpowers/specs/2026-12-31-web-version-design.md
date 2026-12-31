# The app as a website

Asked for by the owner in chat on 2026-12-31: make the repository public, to use the app on the web as well, at the moment from an iPhone.

## Why

Until now the app has to be started on a computer. A phone or an iPad cannot do that. The app needs no server, so a website that only
delivers its files is enough. GitHub Pages does this without cost once the repository is public.

## Goals

- `main` is at https://blackburn2918.github.io/chess-review-studio/ a few minutes after every push.
- **The engine is loaded once.** Its file has 113 MB, more than browsers keep in their own cache. The page keeps it itself until a
  new version comes. A slow connection only takes longer, it is no error, and the page says how far it is.
- **It works on phones and tablets.** They have less memory than a computer, and Safari does not say how much. So they start with the small
  engine and few of them side by side, and the live engine gives its memory back during a review. The settings can change that.
- The library shows the names of the players on a phone, and the card the whole label.
- The page can be put on the Home Screen and then looks like an app. That also protects the library: Safari deletes the data of
  a page after seven days of use without a visit, but not that of apps on the Home Screen.
- The licence of Stockfish is kept: the page links to its text and to the source code.

## Not goals

- Working without a connection. The page itself is loaded from the network every time, only the engine is not.
- Several threads for the live engine. They need two HTTP headers that GitHub Pages cannot send.
- One library for all devices. Every browser keeps its own, as before. PGN files carry games from one to another.
- An Android package. The owner asked whether it is possible, and a page on the Home Screen may already be enough.

## Approaches

| | Approach | Verdict |
| --- | --- | --- |
| A | GitHub Pages, built by a workflow | **Chosen.** Free for a public repository, and nothing new to sign up for. |
| B | GitHub Pages from a branch with the finished files | No. GitHub takes no files over 100 MB in a repository, and the engine has 113 MB. |
| C | Another free host | No. It needs another account, and some take no files over 25 MB. |

## Constraints

- Only the owner can make the repository public and switch Pages on. This session may not change settings on GitHub.
- Safari cannot be tested here. The documents say what was tried instead.
- On the owner's computer everything stays as it is: same engine, same number of engines, no copy of the file in the browser.

## Left to the builder

The numbers for phones, the wording, the icons, and how the download is watched.
