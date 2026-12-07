/** Build and apply .getswole.json packs (sharing + backup). */
import type { Db, Param } from './db';
import {
  createRoutine,
  getRoutine,
  getSettings,
  insertExercise,
  listExercises,
  rowToExercise,
  setRoutineDay,
  updateRoutine,
} from './repo';
import { newId } from '../lib/id';
import { PACK_FORMAT, PACK_VERSION, packSummary, parsePack, type Pack, type PackExercise, type PackKind, type PackRoutine, type PackWorkout } from '../lib/pack';
import type { Exercise, Session, SessionSet, WorkoutGroup, WorkoutItem } from '../lib/types';

function emptyPack(kind: PackKind, includesWeights: boolean): Pack {
  return {
    format: PACK_FORMAT,
    version: PACK_VERSION,
    kind,
    exportedAt: new Date().toISOString(),
    includesWeights,
    exercises: [],
    workouts: [],
    routines: [],
  };
}

function toPackExercise(e: Exercise, includeWeights: boolean): PackExercise {
  const { created_at: _c, updated_at: _u, draft: _d, ...rest } = e;
  return { ...rest, working_weight: includeWeights ? e.working_weight : null };
}

async function loadPackWorkout(db: Db, id: string): Promise<PackWorkout | null> {
  const w = await db.getFirstAsync<{ id: string; name: string; notes: string }>('SELECT * FROM workouts WHERE id = ?', id);
  if (!w) return null;
  const groups = await db.getAllAsync<WorkoutGroup>('SELECT * FROM workout_groups WHERE workout_id = ?', id);
  const items = await db.getAllAsync<WorkoutItem>('SELECT * FROM workout_items WHERE workout_id = ? ORDER BY position', id);
  return {
    id: w.id,
    name: w.name,
    notes: w.notes,
    groups: groups.map((g) => ({ id: g.id, kind: g.kind })),
    items: items.map((i) => ({
      exercise_id: i.exercise_id,
      group_id: i.group_id,
      sets: i.sets,
      reps: i.reps,
      seconds: i.seconds,
      distance: i.distance,
      rest_seconds: i.rest_seconds,
      notes: i.notes,
    })),
  };
}

async function addExercises(db: Db, pack: Pack, ids: Iterable<string>, includeWeights: boolean) {
  const have = new Set(pack.exercises.map((e) => e.id));
  for (const id of ids) {
    if (have.has(id)) continue;
    const r = await db.getFirstAsync<Parameters<typeof rowToExercise>[0]>('SELECT * FROM exercises WHERE id = ?', id);
    if (r) {
      pack.exercises.push(toPackExercise(rowToExercise(r), includeWeights));
      have.add(id);
    }
  }
}

export async function exportExercise(db: Db, id: string, includeWeights: boolean): Promise<Pack> {
  const pack = emptyPack('exercise', includeWeights);
  await addExercises(db, pack, [id], includeWeights);
  return pack;
}

export async function exportWorkout(db: Db, id: string, includeWeights: boolean): Promise<Pack> {
  const pack = emptyPack('workout', includeWeights);
  const w = await loadPackWorkout(db, id);
  if (w) {
    pack.workouts.push(w);
    await addExercises(db, pack, w.items.map((i) => i.exercise_id), includeWeights);
  }
  return pack;
}

export async function exportRoutine(db: Db, id: string, includeWeights: boolean): Promise<Pack> {
  const pack = emptyPack('routine', includeWeights);
  const r = await getRoutine(db, id);
  if (!r) return pack;
  pack.routines.push({
    id: r.routine.id,
    name: r.routine.name,
    notes: r.routine.notes,
    cycle_weeks: r.routine.cycle_weeks,
    days: r.days.map((d) => ({ week_index: d.week_index, weekday: d.weekday, workout_id: d.workout_id })),
  });
  const wids = [...new Set(r.days.map((d) => d.workout_id).filter((x): x is string => !!x))];
  for (const wid of wids) {
    const w = await loadPackWorkout(db, wid);
    if (w) {
      pack.workouts.push(w);
      await addExercises(db, pack, w.items.map((i) => i.exercise_id), includeWeights);
    }
  }
  return pack;
}

/** Full backup: every table, including history and settings. */
export async function exportBackup(db: Db): Promise<Pack> {
  const pack = emptyPack('backup', true);
  pack.exercises = (await listExercises(db)).map((e) => toPackExercise(e, true));
  const workouts = await db.getAllAsync<{ id: string }>('SELECT id FROM workouts WHERE draft = 0');
  for (const w of workouts) {
    const pw = await loadPackWorkout(db, w.id);
    if (pw) pack.workouts.push(pw);
  }
  const routines = await db.getAllAsync<{ id: string }>('SELECT id FROM routines WHERE draft = 0');
  for (const r of routines) {
    const pr = await getRoutine(db, r.id);
    if (pr)
      pack.routines.push({
        id: pr.routine.id,
        name: pr.routine.name,
        notes: pr.routine.notes,
        cycle_weeks: pr.routine.cycle_weeks,
        start_date: pr.routine.start_date,
        days: pr.days.map((d) => ({ week_index: d.week_index, weekday: d.weekday, workout_id: d.workout_id })),
      });
  }
  const sessions = await db.getAllAsync<Session>('SELECT * FROM sessions WHERE finished_at IS NOT NULL ORDER BY started_at');
  const sets = await db.getAllAsync<SessionSet>('SELECT * FROM session_sets');
  const bySession = new Map<string, SessionSet[]>();
  for (const s of sets) {
    const list = bySession.get(s.session_id) ?? [];
    list.push(s);
    bySession.set(s.session_id, list);
  }
  pack.sessions = sessions.map((s) => ({ ...s, sets: bySession.get(s.id) ?? [] }));
  const settings = await db.getAllAsync<{ key: string; value: string }>('SELECT * FROM settings');
  pack.settings = Object.fromEntries(settings.map((s) => [s.key, s.value]));
  return pack;
}

export interface ImportResult {
  exercisesAdded: number;
  exercisesReused: number;
  workoutsAdded: number;
  routinesAdded: number;
}

/**
 * Import shared items as the user's own copies (new ids). Exercises whose name matches an existing
 * exercise (case-insensitive) are reused. Weights are only applied when the pack includes them and the
 * exercise is new. History in the pack, if any, is ignored.
 */
export async function importShared(db: Db, pack: Pack): Promise<ImportResult> {
  const res: ImportResult = { exercisesAdded: 0, exercisesReused: 0, workoutsAdded: 0, routinesAdded: 0 };
  await db.withTransactionAsync(async () => {
    const existing = await listExercises(db);
    const byName = new Map(existing.map((e) => [e.name.trim().toLowerCase(), e.id]));
    const settings = await getSettings(db);
    const exMap = new Map<string, string>();
    const t = new Date().toISOString();
    for (const pe of pack.exercises) {
      const key = pe.name.trim().toLowerCase();
      const hit = byName.get(key);
      if (hit) {
        exMap.set(pe.id, hit);
        res.exercisesReused++;
        continue;
      }
      const id = newId();
      await insertExercise(db, {
        ...pe,
        id,
        weight_increment: pe.weight_increment || settings.defaultIncrement,
        working_weight: pack.includesWeights ? pe.working_weight : null,
        created_at: t,
        updated_at: t,
      });
      exMap.set(pe.id, id);
      byName.set(key, id);
      res.exercisesAdded++;
    }
    const wMap = new Map<string, string>();
    for (const pw of pack.workouts) {
      wMap.set(pw.id, await insertPackWorkout(db, pw, exMap, true));
      res.workoutsAdded++;
    }
    for (const pr of pack.routines) {
      await insertPackRoutine(db, pr, wMap, true);
      res.routinesAdded++;
    }
  });
  return res;
}

async function insertPackWorkout(db: Db, pw: PackWorkout, exMap: Map<string, string>, freshIds: boolean): Promise<string> {
  const id = freshIds ? newId() : pw.id;
  const t = new Date().toISOString();
  await db.runAsync(
    'INSERT INTO workouts (id, name, notes, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
    id, pw.name, pw.notes, t, t,
  );
  const gMap = new Map<string, string>();
  for (const g of pw.groups) {
    const gid = freshIds ? newId() : g.id;
    gMap.set(g.id, gid);
    await db.runAsync('INSERT INTO workout_groups (id, workout_id, kind) VALUES (?, ?, ?)', gid, id, g.kind);
  }
  let pos = 0;
  for (const it of pw.items) {
    const exId = exMap.get(it.exercise_id) ?? it.exercise_id;
    let gid = it.group_id ? gMap.get(it.group_id) ?? null : null;
    if (it.group_id && !gid) {
      // Group referenced but not declared: create it.
      gid = freshIds ? newId() : it.group_id;
      gMap.set(it.group_id, gid);
      await db.runAsync('INSERT INTO workout_groups (id, workout_id, kind) VALUES (?, ?, ?)', gid, id, 'superset');
    }
    const vals: Param[] = [newId(), id, exId, pos++, gid, it.sets, it.reps, it.seconds, it.distance, it.rest_seconds, it.notes];
    await db.runAsync(
      `INSERT INTO workout_items (id, workout_id, exercise_id, position, group_id, sets, reps, seconds, distance, rest_seconds, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ...vals,
    );
  }
  return id;
}

async function insertPackRoutine(db: Db, pr: PackRoutine, wMap: Map<string, string>, freshIds: boolean) {
  const r = await createRoutine(db, pr.name, { id: freshIds ? newId() : pr.id });
  await updateRoutine(db, r.id, { notes: pr.notes, cycle_weeks: pr.cycle_weeks, start_date: pr.start_date ?? r.start_date });
  for (const d of pr.days) {
    const wid = d.workout_id ? wMap.get(d.workout_id) ?? null : null;
    await setRoutineDay(db, r.id, d.week_index, d.weekday, wid);
  }
}

/** Replace ALL data with a backup. */
export async function restoreBackup(db: Db, pack: Pack): Promise<void> {
  await db.withTransactionAsync(async () => {
    for (const t of ['session_sets', 'sessions', 'routine_days', 'routines', 'workout_items', 'workout_groups', 'workouts', 'exercises', 'settings']) {
      await db.runAsync(`DELETE FROM ${t}`);
    }
    const t = new Date().toISOString();
    for (const pe of pack.exercises) await insertExercise(db, { ...pe, created_at: t, updated_at: t });
    const exMap = new Map(pack.exercises.map((e) => [e.id, e.id]));
    const wMap = new Map<string, string>();
    for (const pw of pack.workouts) wMap.set(pw.id, await insertPackWorkout(db, pw, exMap, false));
    for (const pr of pack.routines) await insertPackRoutine(db, pr, wMap, false);
    for (const [k, v] of Object.entries(pack.settings ?? {})) {
      await db.runAsync('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', k, String(v));
    }
    for (const s of pack.sessions ?? []) {
      await db.runAsync(
        'INSERT INTO sessions (id, workout_id, workout_name, date, started_at, finished_at, notes) VALUES (?, ?, ?, ?, ?, ?, ?)',
        s.id, s.workout_id && wMap.has(s.workout_id) ? s.workout_id : null, s.workout_name, s.date, s.started_at,
        s.finished_at ?? s.started_at, s.notes ?? '',
      );
      for (const ss of s.sets ?? []) {
        await db.runAsync(
          `INSERT INTO session_sets (id, session_id, item_id, exercise_id, exercise_name, tracking, position, set_index, weight, reps, seconds, distance, completed_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          ss.id, s.id, ss.item_id, ss.exercise_id, ss.exercise_name, ss.tracking, ss.position, ss.set_index,
          ss.weight, ss.reps, ss.seconds, ss.distance, ss.completed_at,
        );
      }
    }
  });
}

// ---------------------------------------------------------------- automatic snapshots

export const SNAPSHOTS_KEPT = 5;
const OPEN_SNAPSHOT_MIN_HOURS = 20;

export interface SnapshotInfo {
  id: string;
  created_at: string;
  reason: string;
  summary: string;
}

/** Save a full backup inside the app. Skips an empty library. Keeps the newest SNAPSHOTS_KEPT. */
export async function takeSnapshot(db: Db, reason: string): Promise<SnapshotInfo | null> {
  const pack = await exportBackup(db);
  if (!pack.exercises.length && !pack.workouts.length && !pack.routines.length && !pack.sessions?.length) return null;
  const snap: SnapshotInfo = { id: newId(), created_at: new Date().toISOString(), reason, summary: packSummary(pack) };
  await db.runAsync(
    'INSERT INTO snapshots (id, created_at, reason, summary, data) VALUES (?, ?, ?, ?, ?)',
    snap.id, snap.created_at, snap.reason, snap.summary, JSON.stringify(pack),
  );
  await db.runAsync(
    'DELETE FROM snapshots WHERE id NOT IN (SELECT id FROM snapshots ORDER BY created_at DESC, rowid DESC LIMIT ?)',
    SNAPSHOTS_KEPT,
  );
  return snap;
}

/** Called when the app opens: snapshot unless one was taken recently. */
export async function snapshotOnOpen(db: Db, now = new Date()): Promise<SnapshotInfo | null> {
  const last = await db.getFirstAsync<{ created_at: string }>('SELECT created_at FROM snapshots ORDER BY created_at DESC, rowid DESC LIMIT 1');
  if (last && now.getTime() - Date.parse(last.created_at) < OPEN_SNAPSHOT_MIN_HOURS * 3600 * 1000) return null;
  return takeSnapshot(db, 'App opened');
}

export async function listSnapshots(db: Db): Promise<SnapshotInfo[]> {
  return db.getAllAsync<SnapshotInfo>('SELECT id, created_at, reason, summary FROM snapshots ORDER BY created_at DESC, rowid DESC');
}

/** Restore a snapshot (replaces all data). A snapshot of the current data is taken first so it can be undone. */
export async function restoreSnapshot(db: Db, id: string): Promise<void> {
  const row = await db.getFirstAsync<{ data: string }>('SELECT data FROM snapshots WHERE id = ?', id);
  if (!row) throw new Error('Snapshot not found');
  const pack = parsePack(row.data);
  await takeSnapshot(db, 'Before restore');
  await restoreBackup(db, pack);
}
