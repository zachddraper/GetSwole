# GetSwole

Simple, fully customizable workout app. Offline, open source, no account.

- **Today** shows today's workout from your routine (or a rest day). Check off sets, bump weights with −/+, run timers.
- **Plan** your own exercises, workouts (with supersets/circuits) and weekly or rotating routines. Everything is editable, even mid-workout.
- **History** of every finished workout, plus per-exercise PRs.
- **Share** any routine, workout or exercise as a file; your friend imports their own copy. You choose whether your weights go with it. History never does.
- **Back up** all your data to a file and restore it on a new phone.

No exercises ship with the app. Build your library, import a friend's, or import a CSV (e.g. a Notion export).

See [SPEC.md](SPEC.md) for the full product and technical spec.

## Use it on your phone (no App Store)

Open **https://zachddraper.github.io/GetSwole/** in Safari (iPhone) or Chrome (Android), then
**Share → Add to Home Screen** (iPhone) or **⋮ → Install app** (Android). It runs full screen, works offline,
and keeps your data on the phone. The site is rebuilt automatically whenever `main` changes.

## Run it from source

Requires Node 22+.

```bash
npm install
npx expo start
```

Then scan the QR code with **Expo Go** on your phone (iOS or Android). Everything this app uses is included in Expo Go.

To install it as a real app without Expo Go, build with EAS: `npx eas-cli@latest build --profile preview --platform android` (APK you can sideload) or use TestFlight for iOS.

## Develop

```bash
npm run web         # run the web version locally
npm run build:web   # build the installable web app into dist/ (GETSWOLE_BASE_URL=/GetSwole for GitHub Pages)
npm test            # unit + database tests (Vitest, uses Node's built-in node:sqlite)
npm run typecheck   # tsc --noEmit
npm run lint        # eslint (expo config)
```

Layout:

```
src/app/          screens (Expo Router: tabs + stack)
src/components/   UI pieces: editor list, timers, popups
src/db/           SQLite schema/migrations, repository, share/backup import-export
src/lib/          pure logic: schedule, groups, PRs, file format, CSV
tests/            Vitest tests
```

## Import from Notion (or any CSV)

Export the Notion database as CSV (••• → Export → Markdown & CSV), get the `.csv` onto your phone (AirDrop, Files, email),
then **Settings → Import from file**. Columns like `Name`/`Workout`, `Type`, `Body Target`, `Training`, `Day` and `Order` are
recognized; see SPEC.md §6.

## License

MIT
