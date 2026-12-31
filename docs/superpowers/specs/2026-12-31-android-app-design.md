# The app for Android

Proposed to the owner in chat on 2026-12-31 and approved with "ok so apk banao ab".

## Why

The owner wants the app on an Android phone, as a file that can be installed directly.

## Goals

- **One APK** of about 90 MB with everything in it. Reviews work without a connection; only importing from Lichess or Chess.com needs one.
- **The same labels as on a computer.** Phones with enough memory use the full engine, the others the small one. Android says how much memory a
  phone has, so the app does not have to guess. When Android ends the page for lack of memory, the app starts it again with the small
  engine and says so.
- PGN and PDF go through Android's own *Share* window, because a page inside an app cannot save files.
- The back gesture closes a window that is open, then goes back a page, and only then leaves the app.
- The screen stays on while a review runs. A sleeping phone stops the engines. The same on the website.
- Held sideways, a phone shows a board that is large enough to play on. The same on the website.

## Not goals

- The Play Store. It costs money, and this project uses no paid services.
- A native Stockfish. It would be faster, but it would be a second engine to look after. First the owner should see how fast this one is.
- One library for phone and computer.

## Approaches

| | Approach | Verdict |
| --- | --- | --- |
| A | A small app of our own that shows the built page in a WebView, with Google's `WebViewAssetLoader` | **Chosen.** About 250 lines, nothing new in the web app's dependencies, and every line can be read. |
| B | Capacitor | No. It does the same, with a tool, a bridge and plugins around it. Its current version needs a newer Node than this project. |
| C | A Trusted Web Activity | No. It shows the website, so the website would have to be online, and the engine would have to be downloaded. |

## Constraints

- The app never leaves its own files: links to other sites open in the browser.
- `applicationId` and the signing key must stay the same for ever, or a new version cannot replace an old one, and the library is lost with the old
  app. The key does not belong in the repository. The owner keeps it.
- There is no Android phone here. The documents say what was tried instead.

## Left to the builder

The numbers for memory, the icon, and how files get from the page to Android.
