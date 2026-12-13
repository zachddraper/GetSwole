# GetSwole — Product & Technical Spec (v1)

GetSwole is a simple, fully customizable, offline-first workout tracker for iPhone and Android.
It is open source, has no accounts and no server. Everything lives in a local SQLite database
on the phone. Friends share routines, workouts and exercises as files.

## 1. Goals

- **Simple, list-focused UI.** Open the app, see today's workout, check off sets.
- **Everything is a configurable template.** No exercises ship with the app; users build their own library.
- **Edit on the fly.** Reorder, regroup, swap and configure exercises while working out.
- **Own your data.** Offline, local SQLite, full backup/restore to a file.
- **Shareable.** Export any routine, workout or exercise as a file a friend imports as their own copy.

### Non-goals for v1

Accounts, cloud sync, social feeds, charts (planned), bundled exercise library, video file storage
(only video *links*), Apple Health / Google Fit integration.

## 2. Concepts

| Concept | Description |
|---|---|
| **Exercise** | A blank template: name, category, tags, how it is tracked, default targets, weight increment, notes, video links. Has per-user history and PRs. |
| **Workout** | An ordered list of exercises ("items"). Items can be grouped into **supersets** or **circuits**. Each item can override the exercise's default targets (sets, reps, time, distance, rest). |
| **Routine** | A schedule that assigns a workout (or **rest**) to each weekday. Weekly repeating; supports a multi-week rotation (e.g. Week A / Week B). The user has one **active** routine. |
| **Session** | One performance of a workout on a date. Logged sets are saved; finishing it puts it in History. |

### 2.1 Exercise tracking types

| Type | Logged per set | Typical example |
|---|---|---|
| `weight_reps` | weight + reps | Bench press 3×8 @ 135 lb |
| `reps` | reps (bodyweight) | Push-ups 3×15 |
| `to_failure` | reps (+ optional weight) | Pull-ups to failure |
| `time` | seconds (with countdown timer) | Plank 3×60 s |
| `distance` | distance (mi/km/m) | Run 1 mi |

Each exercise also has `uses_weight` (so e.g. a timed weighted carry or weighted to-failure set can log weight),
a `weight_increment` (default 5 lb / 2.5 kg) used by the +/- buttons, and an optional default rest time.

### 2.2 Working weight

Each exercise has one **working weight** that persists until changed. During a session the user
adjusts it with **−/+** buttons (by the exercise's increment) or by typing. The new value is
remembered for the rest of the week and beyond, so next session starts where the user left off.

### 2.3 Groups (supersets / circuits)

Items in a workout are ordered. Consecutive items may share a `group_id`; the group has a kind
(`superset` or `circuit`). In the editor and in a live session the user can:

- **Drag** (long-press handle) to reorder.
- **Link** an item to the one above it (joins/creates a group) or **unlink** it.
- **Swap** an item's exercise for another from the library.
- **Configure** the item (sets/reps/time/rest/notes) in a popup.

Groups are always kept contiguous: after a drag, any group split into pieces is normalized.
Edits made mid-session change the workout template itself (by design), so the next time
that workout comes up it reflects the change.

## 3. Screens

Bottom tabs: **Today · Plan · History · Settings**.

1. **Today** — Shows today's date and what the active routine says: a rest day card, or the
   workout with its exercise list and a **Start** button (or **Resume** if a session is in progress).
   Users can also start any other workout from here ("Do a different workout"), or type a name and tap `+` to
   create a new workout and start it immediately. The session screen always has **Add exercise** at the bottom.
2. **Session** (full screen) — Exercises listed in order with group brackets. Each exercise is a collapsible card
   (collapsed by default) whose header shows name, sets done (e.g. 2/3), target, and a check that turns solid green
   once every set is done; tapping that check completes all remaining sets (or clears them if done).
   Supersets/circuits are collapsible too (header: exercise names, n/m done, same check-all). Exercises and supersets
   open automatically when everything above them is checked off and they aren't done yet (so the first one starts
   open and each closes as you finish it); exercises added mid-workout open too. Tapping a header overrides that.
   Expanded, an exercise shows
   its working weight with −/+ and rows of sets; tap the checkmark to complete a set (reps prefilled from
   target, editable). Timed sets get a start/stop countdown timer with a haptic at zero. If the exercise has a
   rest time, a rest countdown banner appears after each checked set (+15s / Skip). An **Edit** toggle
   switches to reorder/link/swap/configure mode. **Finish** saves to History (only completed sets are kept);
   **Discard** throws the session away.
3. **Plan** — Segmented list: **Routines | Workouts | Exercises**. Every tab has a search bar with a compact `+`
   button beside it (typing a name first and tapping `+` uses it as the new item's name). Tap a row to edit.
   - **Workouts list** is grouped into collapsible sections by the routine(s) each workout is scheduled in
     (active routine first, then by name), plus **Unassigned**. A workout in several routines shows under each.
     Workouts can carry free-form **tags** (e.g. "Push", "Travel"); a row of tag chips above the list filters
     by tag. While searching or filtering, all sections are expanded.
   - **Routine editor**: name, active toggle, rotation length (1–4 weeks), and for each weekday a picker of workout or Rest.
   - **Workout editor**: name, tags (all known tags as tap-to-toggle chips; the field above filters them and a
     "Create" chip turns the typed text into a new tag), notes, the item list (drag/link/swap/configure/remove), add exercise. Share button.
   - **Exercise editor** (popup/modal): all template fields; below it, PRs and recent history. Share button.
   - New routines, workouts and exercises are **drafts** until the user taps **Save**; leaving any other way
     discards them. Duplicate, Share and Delete only appear on saved items. Duplicates open as drafts named "… (copy)".
4. **History** — Completed sessions newest first (date, workout, sets, duration). Tap for detail.
5. **Settings** — Units (lb/kg), default weight increment, backup export/import, import exercises/workouts
   from a file (.getswole.json or CSV), about/open-source link.

## 4. Data model (SQLite)

All IDs are random UUID strings (so imported data never collides). Timestamps are ISO strings,
dates are local `YYYY-MM-DD`. Schema version tracked with `PRAGMA user_version`; migrations in
`src/db/schema.ts`.

```
settings(key PK, value)                       -- units, active_routine_id, default_increment
exercises(id PK, name, category, tags JSON, tracking, uses_weight, default_sets, default_reps,
          default_seconds, default_distance, distance_unit, rest_seconds, weight_increment,
          working_weight, notes, video_urls JSON, created_at, updated_at)
workouts(id PK, name, notes, tags JSON, created_at, updated_at)
workout_groups(id PK, workout_id FK, kind)    -- 'superset' | 'circuit'
workout_items(id PK, workout_id FK, exercise_id FK, position, group_id FK NULL,
              sets, reps, seconds, distance, rest_seconds, notes)   -- NULL = use exercise default
routines(id PK, name, notes, cycle_weeks, start_date, created_at, updated_at)
routine_days(routine_id FK, week_index, weekday 0=Sun..6, workout_id NULL=rest, PK(routine_id, week_index, weekday))
sessions(id PK, workout_id NULL, workout_name, date, started_at, finished_at NULL, notes)
session_sets(id PK, session_id FK, item_id, exercise_id, exercise_name, tracking, position,
             set_index, weight, reps, seconds, distance, completed_at)
```

- **Rotation:** `week_index = floor(weeks between routine.start_date's week and today's week) mod cycle_weeks`.
  v1 UI exposes 1–4 weeks; 1 = plain weekly schedule.
- **History is denormalized** (`workout_name`, `exercise_name`, `tracking` copied onto rows) so deleting or
  renaming templates never breaks history.
- **PRs** are computed from `session_sets`: heaviest weight, most reps, best estimated 1RM
  (Epley: `w × (1 + reps/30)`), longest time, longest distance.

## 5. Sharing & backup format

One JSON format, file extension `.getswole.json`:

```json
{
  "format": "getswole",
  "version": 1,
  "kind": "exercise | workout | routine | backup",
  "exportedAt": "2026-12-07T00:00:00.000Z",
  "includesWeights": false,
  "exercises": [...], "workouts": [...], "routines": [...],
  "sessions": [...], "settings": {...}          // backup only
}
```

- **Sharing** (exercise/workout/routine): includes everything the item references (a routine bundles its
  workouts and their exercises). The sender chooses whether working weights are included.
  **History is always stripped.** Sent through the OS share sheet (Messages, AirDrop, email, etc.).
- **Import of shared items** always creates **copies** with new IDs. An imported exercise whose name
  matches an existing one (case-insensitive) reuses the existing exercise instead of duplicating it.
- **Backup** includes all tables, history and settings. **Restore replaces all data** after a confirmation.

## 6. CSV / Notion import

No exercise data is committed to this open-source repo. Instead, **Settings → Import from file** accepts a CSV
(for example a Notion database exported via "Export → Markdown & CSV"). Column mapping (case-insensitive):

| CSV column | Becomes |
|---|---|
| `Name` / `Exercise` / `Workout` / `Title` | exercise name |
| `Category` / `Type` | category |
| `Tags`, `Body Target`, `Training`, `Muscles` | tags (comma-separated, merged) |
| `Tracking`, `Sets`, `Reps`, `Seconds` | tracking type and default targets |
| `Notes` / `Description` | notes |
| `Video` / `Video URL` / `Link` / `URL` | video links |
| `Day` + `Order` | workouts named "Day N", exercises ordered by `Order` |

So Zach's "Board Sports Workouts" database imports as his exercise library plus "Day 0/1/2" workouts, which he
then drops into a routine. Rows with the same name become one exercise.

## 7. Tech stack

- Expo SDK 58, React Native, TypeScript (strict), Expo Router (file-based tabs + stacks under `src/app`).
- `expo-sqlite` for storage, `expo-file-system` + `expo-sharing` for export/import, `expo-haptics` for timer feedback.
- `react-native-reorderable-list` (Reanimated + Gesture Handler) for drag-to-reorder.
- Pure logic (schedule, groups, PRs, share format, CSV) lives in `src/lib` and is unit-tested with Vitest;
  the repository layer is tested against Node's built-in `node:sqlite`.

### 7.1 Web app (PWA)

Because installing on iPhone without a paid Apple developer account isn't practical, the same codebase also ships as
an installable web app on GitHub Pages:

- **Database:** `src/db/DbProvider.web.tsx` swaps expo-sqlite for sql.js (SQLite compiled to WebAssembly) kept in
  memory and saved to IndexedDB shortly after every write (and immediately when the app is backgrounded). No special
  server headers are needed. `navigator.storage.persist()` is requested.
- **Platform shims:** `Dialog.tsx` (react-native-web's `Alert` is a no-op), `files.web.ts` (Web Share API with
  download fallback; `<input type=file>` for imports).
- **Offline/installable:** `public/manifest.webmanifest`, icons, and a generated service worker that precaches the
  whole build (`scripts/build-web.mjs`). `404.html` = `index.html` so deep links work on GitHub Pages.
- **Deploy:** `.github/workflows/deploy-web.yml` builds on every push to `main` and publishes to the `gh-pages` branch.

### 7.2 Data safety

All data is local by design (no accounts). In addition to manual backup files, the app keeps **automatic
snapshots** (full backups stored in a `snapshots` table) when it opens (at most every 20 hours) and after each
finished workout. The newest 5 are kept and can be restored from Settings; restoring first snapshots the current data.

## 8. Roadmap after v1

1. Charts per exercise (weight/volume/e1RM over time).
2. Rest timer notifications when the app is in the background.
3. Share via link / QR code.
4. Progression rules (e.g. auto +5 lb after hitting all reps).
5. Calendar view of history; streaks.
6. Plate calculator.
