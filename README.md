# Larp Net 🎮

Daily word games and brain teasers, with streaks and stats saved on your device. No accounts.
It's a plain static website (no server, no build step) that also ships as an iPhone and Android app.

| Game | What it is |
|---|---|
| **Five Alive** | Guess the 5-letter word in 6 tries |
| **Lucky Seven** | Guess the 7-letter word in 7 tries |
| **Cinco Loco** | Guess the 5-letter Spanish word in 6 tries |
| **Checkmate Daily** | Find the mate in 1 or mate in 2 |
| **Target Smash** | Combine six numbers with + − × ÷ to hit a target |
| **Quad Squad** | Sort 16 words into 4 secret groups |
| **Sudo-Six** | A quick 6×6 sudoku against the clock |

Every game has a **daily** puzzle (the same for everyone on a given date) and an **Infinite** mode for endless play.

## Run it on your computer

```bash
npm run serve        # then open http://localhost:8080
```

Any static file server works; just serve the `www/` folder.

## Project layout

```
www/                  the whole website (this is what gets published)
  index.html          home page
  games/*.html        one page per game
  js/core.js          storage, daily seeds, streaks/stats, modals
  js/wordgame.js      engine for the three word games
  js/data/            word lists, groups puzzles, chess puzzles
  sw.js               offline support (PWA)
android/, ios/        native app projects (Capacitor)
resources/            app icon and splash source images
```

## Publish the website (free, GitHub Pages)

The workflow in `.github/workflows/pages.yml` deploys `www/` every time `main` changes.
One-time setup:

1. GitHub Pages is free for **public** repositories. This repo is private, so either make it public
   (Settings → General → Danger Zone → Change visibility) or use a GitHub Pro account.
2. Go to **Settings → Pages** and set **Source** to **GitHub Actions**.
3. Merge to `main` (or run the "Deploy website" workflow by hand). The site appears at
   `https://reemmyboi.github.io/larp-net/`.

## The app (iPhone & Android)

The app is the same website wrapped with [Capacitor](https://capacitorjs.com). After changing anything in `www/`, run:

```bash
npm install
npx cap sync         # copies www/ into the android and ios projects
```

Capacitor needs **Node.js 24 or newer**.

### Android

- **Try it now:** every pull request and push to `main` runs "Build Android app". Open the run in the
  **Actions** tab and download `larp-net-debug-apk` from **Artifacts**. Install the APK on an Android phone
  (you'll need to allow installs from unknown sources).
- **Google Play:** create a Google Play developer account ($25 one time). Then in Android Studio
  (`npm run android`): **Build → Generate Signed App Bundle**, create an upload key (keep it safe!),
  and upload the `.aab` in the Play Console. You'll need a short description, screenshots, a privacy
  policy URL (you can say: "Larp Net collects no data; stats are stored only on your device") and the
  content rating questionnaire.

### iPhone

- Needs a **Mac with Xcode** and an **Apple Developer account** ($99/year).
- Run `npm run ios` to open the project in Xcode. Under **Signing & Capabilities**, choose your team.
  Change the bundle ID if `net.larpnet.app` is taken.
- **Product → Archive**, then **Distribute App → App Store Connect**. Test it with TestFlight, then
  submit for review in App Store Connect.

Tip: Apple can reject apps that are "just a website". Larp Net works fully offline and feels like
a native game, which helps; adding haptics or notifications for the daily puzzle would help further.

### App icon and splash

Source images are in `resources/`. To regenerate every size after changing them:

```bash
npx @capacitor/assets generate --iconBackgroundColor '#3b1d8f' --splashBackgroundColor '#3b1d8f'
```

## Adding content

- **Quad Squad puzzles:** add a line to `www/js/data/groups.js` (four groups, easiest first).
- **Chess puzzles:** add `{ fen, n, sol }` entries to `www/js/data/chess-puzzles.js`.
- **New game:** add a page in `www/games/`, then an entry in `www/js/games.js` and the home page shows it.

See [CREDITS.md](CREDITS.md) for word-list, font and chess-piece sources.
