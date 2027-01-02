# GetSwole — Module Catalog

The source of truth for what exists in GetSwole's code. Read it before planning or building
anything, and update it in the same change as any module change (new module, new switch, new
user, moved files or removal). Module rules come from the `modular-design` skill in
agent-toolkit; design elements shared by all apps (such as the list) are in its `design-library`
skill, and other shared patterns are in `modular-design`. Screens are in `src/app/` (Expo Router), listed
at the end.

`*.web.ts(x)` files are the web (PWA) version of the file with the same name; the bundler picks
one, so they count as one module.

## Data and storage (`src/db`)

| Module | What it does | Switches and options | Used by | Files | Pattern |
|---|---|---|---|---|---|
| Database | The `Db` interface every query goes through, on the phone (expo-sqlite) and on the web (sql.js) | platform: native or web | Database provider, repo, transfer, schema, backup, useData | `src/db/db.ts`, `src/db/webDb.ts` | - |
| Database provider | Opens the database, runs migrations, takes the on-open snapshot, gives `useDb` to screens | native / web (`.web.tsx`) | app layout, useData | `src/db/DbProvider.tsx`, `src/db/DbProvider.web.tsx` | - |
| Schema and migrations | Tables and the numbered migrations (`MIGRATIONS`, `SCHEMA_VERSION`) | - | Database provider | `src/db/schema.ts` | - |
| Repository | Every read and write: settings, exercises, working weight, workouts and items, groups, routines and days, drafts, today, sessions and sets, history, PR history | - | every screen, WorkoutItemsEditor, useDraftGuard, Database provider, transfer, backup | `src/db/repo.ts` | - |
| Transfer | Export an exercise, workout or routine as a pack; full backup and restore; import a shared pack; automatic snapshots (`SNAPSHOTS_KEPT`) | include weights or not | exercise, workout, routine, session and settings screens; Database provider; backup | `src/db/transfer.ts` | - |

## Logic (`src/lib`)

| Module | What it does | Switches and options | Used by | Files | Pattern |
|---|---|---|---|---|---|
| Types | Shared types (Exercise, Workout, Routine, Session…), tracking labels, `resolveItem` (item targets over exercise defaults) | - | most modules and screens | `src/lib/types.ts` | - |
| Pack format | The share/backup file format: version, kinds (exercise, workout, routine), parsing, summary, file name | - | transfer, files, csvImport, settings | `src/lib/pack.ts` | - |
| Files | Share a pack, pick a text file, ask whether to include weights | native / web (`.web.ts`) | exercise, workout, routine and settings screens; backup | `src/lib/files.ts`, `src/lib/files.web.ts` | - |
| Backup | Export the full backup to a file | - | settings | `src/lib/backup.ts` | - |
| CSV import | Parse CSV and turn it into a pack (Notion/CSV import) | - | settings | `src/lib/csv.ts`, `src/lib/csvImport.ts` | - |
| Groups | Superset/circuit rules: link, unlink, move, keep groups together, position in group | - | WorkoutItemsEditor, repo | `src/lib/groups.ts` | - |
| Schedule | Which workout (or rest) a routine gives a day, with multi-week rotation | - | repo, routine screen | `src/lib/schedule.ts` | - |
| PRs | Personal records and estimated 1RM | - | exercise screen | `src/lib/prs.ts` | - |
| Dates | Local dates, weeks, date and duration text | - | most screens, Timers, repo, schedule, format, backup | `src/lib/dates.ts` | - |
| Format | Weight, target and set text | units (lb/kg) | WorkoutItemsEditor, today, session, exercise and history screens | `src/lib/format.ts` | - |
| IDs | New record IDs (swappable generator for tests) | `setIdGenerator` | repo, transfer, WorkoutItemsEditor, app layout, settings | `src/lib/id.ts` | - |
| Data hooks | `useData` (load and refresh), `useMutate` (write then refresh), `invalidate` | - | every screen, WorkoutItemsEditor, useDraftGuard | `src/lib/useData.ts` | - |
| Draft guard | Warns before leaving an unsaved new exercise, workout or routine | draft kind | exercise, workout and routine screens | `src/lib/useDraftGuard.ts` | - |

## UI (`src/components`)

| Module | What it does | Switches and options | Used by | Files | Pattern |
|---|---|---|---|---|---|
| Theme | Colours, spacing, corner radius | - | every component and screen | `src/components/theme.ts` | - |
| UI basics | Card, SectionTitle, ListRow, Button, IconButton, Field, Input, NumberInput, Segmented, AddButton, Chip, Empty | ListRow: subtitle, left, right, onPress; Button: kind (primary, secondary, danger, ghost), icon, disabled; NumberInput: decimal | most screens, TagEditor, ItemConfigModal | `src/components/ui.tsx` | - |
| Dialog | The app's alert and confirm (`showAlert`, `DialogHost`) | buttons | most screens, WorkoutItemsEditor, files | `src/components/Dialog.tsx` | - |
| Picker modal | Pick one option from a list | subtitle per option, selected | WorkoutItemsEditor, routine screen | `src/components/PickerModal.tsx` | - |
| Workout items editor | The workout's exercise list: drag to reorder, link/unlink supersets and circuits, swap, configure, remove; writes straight to the template | header, footer | workout and session screens | `src/components/WorkoutItemsEditor.tsx` | design-library: `list` (reorder) |
| Item config modal | Edit one item's sets, reps, time, distance, rest and notes | - | WorkoutItemsEditor | `src/components/ItemConfigModal.tsx` | - |
| Tag editor | Add and remove a workout's tags | - | workout screen | `src/components/TagEditor.tsx` | - |
| Timers | Set countdown timer and the rest banner (+15s, Skip) | - | session screen | `src/components/Timers.tsx` | - |

## Screens (`src/app`)

| Screen | Route file |
|---|---|
| Tabs: Today, Plan, History, Settings | `src/app/(tabs)/index.tsx`, `plan.tsx`, `history.tsx`, `settings.tsx`, `_layout.tsx` |
| Session (live workout) | `src/app/session/[id].tsx` |
| Workout, Routine, Exercise editors | `src/app/workout/[id].tsx`, `routine/[id].tsx`, `exercise/[id].tsx` |
| Past session | `src/app/history/[id].tsx` |
| Pick exercise | `src/app/pick-exercise.tsx` |
| App layout (database, dialogs) | `src/app/_layout.tsx` |
