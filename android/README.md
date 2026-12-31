# The app for Android

A small app that shows the built web app without a browser around it. Everything is inside of the package, also both engines, so it works without a
connection. Only importing games from Lichess and Chess.com needs one.

| File | Contents |
| --- | --- |
| `MainActivity.java` | The window: shows the page, chooses files, opens other sites in the browser, handles the back gesture, starts the page again after Android has ended it |
| `PageBridge.java` | What the page can ask of Android: how much memory there is, to keep the screen on, to share a file. `AndroidApp` in `src/state/device.ts` is the other side |
| `app/build.gradle` | Versions, signing, and copying `dist` into the package |

## Build it

You need Node, a JDK (17 or newer), and the Android SDK with `platforms;android-36` and `build-tools;36.0.0`, with `ANDROID_HOME` set to its folder.
Then:

```bash
npm install
npm run build:android
```

The result is `android/ChessReview-<version>.apk`. A phone installs it when it is opened there, after asking whether this source may install apps.

## The key

Android installs a package over an older one only when both are signed with the same key. Without the key the old app would have to be removed first, and
its library with it. The key is not in this repository, because whoever has it can make updates that phones accept. It consists of two files that belong
in this folder:

- `chess-review-studio.keystore`, the key itself, and
- `key.properties`, with its password.

Keep both in a safe place. A new pair can be made, but only for phones that do not have the app yet:

```bash
keytool -genkeypair -alias chess-review-studio -keyalg RSA -keysize 4096 -validity 20000 -storetype PKCS12 -keystore chess-review-studio.keystore
```

```properties
storeFile=chess-review-studio.keystore
storePassword=the password
keyAlias=chess-review-studio
```

## A new version

Raise `version` in `package.json` first. Android refuses a package whose number is not higher than that of the installed one. Games, reviews and settings stay.
