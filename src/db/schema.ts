import type { Db } from './db';

/**
 * Ordered migrations. Never edit a shipped migration; append a new one.
 * The index + 1 is the schema version stored in PRAGMA user_version.
 */
export const MIGRATIONS: string[] = [
  `
  CREATE TABLE settings (
    key TEXT PRIMARY KEY NOT NULL,
    value TEXT NOT NULL
  );

  CREATE TABLE exercises (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT '',
    tags TEXT NOT NULL DEFAULT '[]',
    tracking TEXT NOT NULL DEFAULT 'weight_reps',
    uses_weight INTEGER NOT NULL DEFAULT 1,
    default_sets INTEGER NOT NULL DEFAULT 3,
    default_reps INTEGER,
    default_seconds INTEGER,
    default_distance REAL,
    distance_unit TEXT NOT NULL DEFAULT 'mi',
    rest_seconds INTEGER,
    weight_increment REAL NOT NULL DEFAULT 5,
    working_weight REAL,
    notes TEXT NOT NULL DEFAULT '',
    video_urls TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE workouts (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    notes TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE workout_groups (
    id TEXT PRIMARY KEY NOT NULL,
    workout_id TEXT NOT NULL REFERENCES workouts(id) ON DELETE CASCADE,
    kind TEXT NOT NULL DEFAULT 'superset'
  );

  CREATE TABLE workout_items (
    id TEXT PRIMARY KEY NOT NULL,
    workout_id TEXT NOT NULL REFERENCES workouts(id) ON DELETE CASCADE,
    exercise_id TEXT NOT NULL REFERENCES exercises(id) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    group_id TEXT REFERENCES workout_groups(id) ON DELETE SET NULL,
    sets INTEGER,
    reps INTEGER,
    seconds INTEGER,
    distance REAL,
    rest_seconds INTEGER,
    notes TEXT NOT NULL DEFAULT ''
  );
  CREATE INDEX workout_items_workout ON workout_items(workout_id, position);

  CREATE TABLE routines (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    notes TEXT NOT NULL DEFAULT '',
    cycle_weeks INTEGER NOT NULL DEFAULT 1,
    start_date TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE routine_days (
    routine_id TEXT NOT NULL REFERENCES routines(id) ON DELETE CASCADE,
    week_index INTEGER NOT NULL DEFAULT 0,
    weekday INTEGER NOT NULL,
    workout_id TEXT REFERENCES workouts(id) ON DELETE SET NULL,
    PRIMARY KEY (routine_id, week_index, weekday)
  );

  CREATE TABLE sessions (
    id TEXT PRIMARY KEY NOT NULL,
    workout_id TEXT REFERENCES workouts(id) ON DELETE SET NULL,
    workout_name TEXT NOT NULL,
    date TEXT NOT NULL,
    started_at TEXT NOT NULL,
    finished_at TEXT,
    notes TEXT NOT NULL DEFAULT ''
  );
  CREATE INDEX sessions_date ON sessions(date);

  CREATE TABLE session_sets (
    id TEXT PRIMARY KEY NOT NULL,
    session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    item_id TEXT,
    exercise_id TEXT,
    exercise_name TEXT NOT NULL,
    tracking TEXT NOT NULL,
    position INTEGER NOT NULL DEFAULT 0,
    set_index INTEGER NOT NULL,
    weight REAL,
    reps INTEGER,
    seconds INTEGER,
    distance REAL,
    completed_at TEXT NOT NULL
  );
  CREATE INDEX session_sets_session ON session_sets(session_id);
  CREATE INDEX session_sets_exercise ON session_sets(exercise_id);
  `,
  // v2: unsaved ("draft") items. A new routine/workout/exercise is a draft until the user taps Save.
  `
  ALTER TABLE routines ADD COLUMN draft INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE workouts ADD COLUMN draft INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE exercises ADD COLUMN draft INTEGER NOT NULL DEFAULT 0;
  `,
  // v3: automatic snapshots (full backups kept inside the app; the newest few are retained).
  `
  CREATE TABLE snapshots (
    id TEXT PRIMARY KEY NOT NULL,
    created_at TEXT NOT NULL,
    reason TEXT NOT NULL,
    summary TEXT NOT NULL,
    data TEXT NOT NULL
  );
  `,
  // v4: user-defined tags on workouts (JSON array of strings).
  `
  ALTER TABLE workouts ADD COLUMN tags TEXT NOT NULL DEFAULT '[]';
  `,
];

export const SCHEMA_VERSION = MIGRATIONS.length;

export async function migrate(db: Db): Promise<void> {
  await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  const current = row?.user_version ?? 0;
  for (let v = current; v < MIGRATIONS.length; v++) {
    await db.withTransactionAsync(async () => {
      await db.execAsync(MIGRATIONS[v]);
      await db.execAsync(`PRAGMA user_version = ${v + 1}`);
    });
  }
}
