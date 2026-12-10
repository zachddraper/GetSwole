import type { Db, Param } from './db';
import { newId } from '../lib/id';
import { normalizeGroups } from '../lib/groups';
import { planFor, type DayPlan } from '../lib/schedule';
import { toLocalDate } from '../lib/dates';
import {
  resolveItem,
  type Exercise,
  type GroupKind,
  type ResolvedItem,
  type Routine,
  type RoutineDay,
  type Session,
  type SessionSet,
  type Units,
  type Workout,
  type WorkoutGroup,
  type WorkoutItem,
} from '../lib/types';

const now = () => new Date().toISOString();

// ---------------------------------------------------------------- settings

export interface Settings {
  units: Units;
  activeRoutineId: string | null;
  defaultIncrement: number;
  /** When the user last exported a backup file (ISO), if ever. */
  lastBackupAt: string | null;
}

export async function getSettings(db: Db): Promise<Settings> {
  const rows = await db.getAllAsync<{ key: string; value: string }>('SELECT key, value FROM settings');
  const m = new Map(rows.map((r) => [r.key, r.value]));
  const units = (m.get('units') as Units) ?? 'lb';
  return {
    units,
    activeRoutineId: m.get('active_routine_id') || null,
    defaultIncrement: Number(m.get('default_increment') ?? (units === 'kg' ? 2.5 : 5)),
    lastBackupAt: m.get('last_backup_at') || null,
  };
}

export async function setSetting(db: Db, key: string, value: string | null): Promise<void> {
  if (value == null) await db.runAsync('DELETE FROM settings WHERE key = ?', key);
  else
    await db.runAsync(
      'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
      key,
      value,
    );
}

// ---------------------------------------------------------------- exercises

type ExerciseRow = Omit<Exercise, 'tags' | 'video_urls' | 'uses_weight'> & {
  tags: string;
  video_urls: string;
  uses_weight: number;
};

function parseJsonArray(s: string | null | undefined): string[] {
  try {
    const v = JSON.parse(s ?? '[]');
    return Array.isArray(v) ? v.map(String) : [];
  } catch {
    return [];
  }
}

export function rowToExercise(r: ExerciseRow): Exercise {
  return { ...r, tags: parseJsonArray(r.tags), video_urls: parseJsonArray(r.video_urls), uses_weight: !!r.uses_weight };
}

export function exerciseDefaults(name = 'New exercise', increment = 5): Exercise {
  const t = now();
  return {
    id: newId(),
    name,
    category: '',
    tags: [],
    tracking: 'weight_reps',
    uses_weight: true,
    default_sets: 3,
    default_reps: 10,
    default_seconds: null,
    default_distance: null,
    distance_unit: 'mi',
    rest_seconds: null,
    weight_increment: increment,
    working_weight: null,
    notes: '',
    video_urls: [],
    created_at: t,
    updated_at: t,
  };
}

const EXERCISE_COLS = [
  'id', 'name', 'category', 'tags', 'tracking', 'uses_weight', 'default_sets', 'default_reps', 'default_seconds',
  'default_distance', 'distance_unit', 'rest_seconds', 'weight_increment', 'working_weight', 'notes', 'video_urls',
  'created_at', 'updated_at',
] as const;

function exerciseParams(e: Exercise): Param[] {
  return EXERCISE_COLS.map((c) => {
    const v = e[c];
    if (c === 'tags' || c === 'video_urls') return JSON.stringify(v);
    if (c === 'uses_weight') return v ? 1 : 0;
    return (v ?? null) as Param;
  });
}

export async function insertExercise(db: Db, e: Exercise): Promise<Exercise> {
  await db.runAsync(
    `INSERT INTO exercises (${EXERCISE_COLS.join(', ')}) VALUES (${EXERCISE_COLS.map(() => '?').join(', ')})`,
    ...exerciseParams(e),
  );
  return e;
}

export async function createExercise(db: Db, patch: Partial<Exercise> = {}, opts: { draft?: boolean } = {}): Promise<Exercise> {
  const s = await getSettings(db);
  const e = { ...exerciseDefaults(patch.name, s.defaultIncrement), ...patch };
  if (!patch.id) e.id = newId();
  await insertExercise(db, e);
  if (opts.draft) {
    await db.runAsync('UPDATE exercises SET draft = 1 WHERE id = ?', e.id);
    e.draft = 1;
  }
  return e;
}

export async function duplicateExercise(db: Db, id: string): Promise<Exercise | null> {
  const e = await getExercise(db, id);
  if (!e) return null;
  const { id: _id, created_at: _c, updated_at: _u, draft: _d, ...rest } = e;
  return createExercise(db, { ...rest, name: `${e.name} (copy)` }, { draft: true });
}

export async function updateExercise(db: Db, id: string, patch: Partial<Exercise>): Promise<void> {
  const cur = await getExercise(db, id);
  if (!cur) return;
  const e: Exercise = { ...cur, ...patch, id, updated_at: now() };
  const cols = EXERCISE_COLS.filter((c) => c !== 'id');
  await db.runAsync(
    `UPDATE exercises SET ${cols.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`,
    ...exerciseParams(e).slice(1),
    id,
  );
}

export async function setWorkingWeight(db: Db, id: string, weight: number | null): Promise<void> {
  await db.runAsync('UPDATE exercises SET working_weight = ?, updated_at = ? WHERE id = ?', weight, now(), id);
}

export async function getExercise(db: Db, id: string): Promise<Exercise | null> {
  const r = await db.getFirstAsync<ExerciseRow>('SELECT * FROM exercises WHERE id = ?', id);
  return r ? rowToExercise(r) : null;
}

export async function listExercises(db: Db): Promise<Exercise[]> {
  const rows = await db.getAllAsync<ExerciseRow>('SELECT * FROM exercises WHERE draft = 0 ORDER BY name COLLATE NOCASE');
  return rows.map(rowToExercise);
}

export async function deleteExercise(db: Db, id: string): Promise<void> {
  await db.withTransactionAsync(async () => {
    const wids = await db.getAllAsync<{ workout_id: string }>(
      'SELECT DISTINCT workout_id FROM workout_items WHERE exercise_id = ?',
      id,
    );
    await db.runAsync('DELETE FROM workout_items WHERE exercise_id = ?', id);
    await db.runAsync('DELETE FROM exercises WHERE id = ?', id);
    for (const w of wids) await renumberAndCleanGroups(db, w.workout_id);
  });
}

// ---------------------------------------------------------------- workouts

type WorkoutRow = Omit<Workout, 'tags'> & { tags: string };
const rowToWorkout = <T extends WorkoutRow>(r: T): Omit<T, 'tags'> & { tags: string[] } => ({ ...r, tags: parseJsonArray(r.tags) });

export interface WorkoutListItem extends Workout {
  item_count: number;
  /** Saved routines that schedule this workout on at least one day. */
  routines: { id: string; name: string }[];
}

export async function listWorkouts(db: Db): Promise<WorkoutListItem[]> {
  const rows = await db.getAllAsync<WorkoutRow & { item_count: number }>(
    `SELECT w.*, (SELECT COUNT(*) FROM workout_items i WHERE i.workout_id = w.id) AS item_count
     FROM workouts w WHERE w.draft = 0 ORDER BY w.name COLLATE NOCASE`,
  );
  const links = await db.getAllAsync<{ workout_id: string; id: string; name: string }>(
    `SELECT DISTINCT d.workout_id, r.id, r.name FROM routine_days d JOIN routines r ON r.id = d.routine_id
     WHERE d.workout_id IS NOT NULL AND r.draft = 0 ORDER BY r.name COLLATE NOCASE`,
  );
  const byWorkout = new Map<string, { id: string; name: string }[]>();
  for (const l of links) byWorkout.set(l.workout_id, [...(byWorkout.get(l.workout_id) ?? []), { id: l.id, name: l.name }]);
  return rows.map((r) => ({ ...rowToWorkout(r), routines: byWorkout.get(r.id) ?? [] }));
}

/** Every tag used on a saved workout, sorted. */
export function allWorkoutTags(workouts: Pick<Workout, 'tags'>[]): string[] {
  const set = new Map<string, string>();
  for (const w of workouts) for (const t of w.tags) if (!set.has(t.toLowerCase())) set.set(t.toLowerCase(), t);
  return [...set.values()].sort((a, b) => a.localeCompare(b));
}

const UNASSIGNED = '__unassigned__';

export interface WorkoutSection {
  key: string;
  title: string;
  count: number;
  data: WorkoutListItem[];
}

/** Group workouts by the routine(s) they're scheduled in (active routine first), then "Unassigned". */
export function groupWorkouts(workouts: WorkoutListItem[], activeRoutineId: string | null): WorkoutSection[] {
  const byRoutine = new Map<string, WorkoutSection>();
  const unassigned: WorkoutListItem[] = [];
  for (const w of workouts) {
    if (w.routines.length === 0) unassigned.push(w);
    for (const r of w.routines) {
      let s = byRoutine.get(r.id);
      if (!s) byRoutine.set(r.id, (s = { key: r.id, title: r.name, count: 0, data: [] }));
      s.data.push(w);
    }
  }
  const sections = [...byRoutine.values()].sort((a, b) =>
    a.key === activeRoutineId ? -1 : b.key === activeRoutineId ? 1 : a.title.localeCompare(b.title),
  );
  if (unassigned.length) sections.push({ key: UNASSIGNED, title: 'Unassigned', count: 0, data: unassigned });
  for (const s of sections) s.count = s.data.length;
  return sections;
}

export async function getWorkout(db: Db, id: string): Promise<Workout | null> {
  const r = await db.getFirstAsync<WorkoutRow>('SELECT * FROM workouts WHERE id = ?', id);
  return r ? rowToWorkout(r) : null;
}

export async function createWorkout(db: Db, name = 'New workout', opts: { id?: string; draft?: boolean } = {}): Promise<Workout> {
  const t = now();
  const w: Workout = { id: opts.id ?? newId(), name, notes: '', tags: [], created_at: t, updated_at: t, draft: opts.draft ? 1 : 0 };
  await db.runAsync(
    'INSERT INTO workouts (id, name, notes, created_at, updated_at, draft) VALUES (?, ?, ?, ?, ?, ?)',
    w.id, w.name, w.notes, w.created_at, w.updated_at, w.draft!,
  );
  return w;
}

export async function updateWorkout(db: Db, id: string, patch: Partial<Pick<Workout, 'name' | 'notes' | 'tags'>>) {
  const cur = await getWorkout(db, id);
  if (!cur) return;
  const tags = cleanTags(patch.tags ?? cur.tags);
  await db.runAsync(
    'UPDATE workouts SET name = ?, notes = ?, tags = ?, updated_at = ? WHERE id = ?',
    patch.name ?? cur.name, patch.notes ?? cur.notes, JSON.stringify(tags), now(), id,
  );
}

/** Trim, drop empties and case-insensitive duplicates. */
export function cleanTags(tags: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const t of tags.map((x) => x.trim()).filter(Boolean)) {
    if (seen.has(t.toLowerCase())) continue;
    seen.add(t.toLowerCase());
    out.push(t);
  }
  return out;
}

export async function deleteWorkout(db: Db, id: string): Promise<void> {
  await db.runAsync('DELETE FROM workouts WHERE id = ?', id);
}

export async function duplicateWorkout(db: Db, id: string): Promise<Workout | null> {
  const w = await getWorkout(db, id);
  if (!w) return null;
  let copy: Workout | null = null;
  await db.withTransactionAsync(async () => {
    copy = await createWorkout(db, `${w.name} (copy)`, { draft: true });
    await updateWorkout(db, copy.id, { notes: w.notes, tags: w.tags });
    const groups = await db.getAllAsync<WorkoutGroup>('SELECT * FROM workout_groups WHERE workout_id = ?', id);
    const gmap = new Map<string, string>();
    for (const g of groups) {
      const gid = newId();
      gmap.set(g.id, gid);
      await db.runAsync('INSERT INTO workout_groups (id, workout_id, kind) VALUES (?, ?, ?)', gid, copy.id, g.kind);
    }
    const items = await db.getAllAsync<WorkoutItem>('SELECT * FROM workout_items WHERE workout_id = ? ORDER BY position', id);
    for (const it of items) {
      await insertItem(db, { ...it, id: newId(), workout_id: copy.id, group_id: it.group_id ? gmap.get(it.group_id) ?? null : null });
    }
  });
  return copy;
}

// ---------------------------------------------------------------- workout items

export interface WorkoutDetail {
  workout: Workout;
  items: ResolvedItem[];
  groups: Map<string, GroupKind>;
}

export async function getWorkoutDetail(db: Db, workoutId: string): Promise<WorkoutDetail | null> {
  const workout = await getWorkout(db, workoutId);
  if (!workout) return null;
  const items = await db.getAllAsync<WorkoutItem>(
    'SELECT * FROM workout_items WHERE workout_id = ? ORDER BY position',
    workoutId,
  );
  const exRows = await db.getAllAsync<ExerciseRow>(
    'SELECT * FROM exercises WHERE id IN (SELECT exercise_id FROM workout_items WHERE workout_id = ?)',
    workoutId,
  );
  const ex = new Map(exRows.map((r) => [r.id, rowToExercise(r)]));
  const groups = await db.getAllAsync<WorkoutGroup>('SELECT * FROM workout_groups WHERE workout_id = ?', workoutId);
  return {
    workout,
    items: items.filter((i) => ex.has(i.exercise_id)).map((i) => resolveItem(i, ex.get(i.exercise_id)!)),
    groups: new Map(groups.map((g) => [g.id, g.kind])),
  };
}

const ITEM_COLS = [
  'id', 'workout_id', 'exercise_id', 'position', 'group_id', 'sets', 'reps', 'seconds', 'distance', 'rest_seconds', 'notes',
] as const;

async function insertItem(db: Db, it: WorkoutItem) {
  await db.runAsync(
    `INSERT INTO workout_items (${ITEM_COLS.join(', ')}) VALUES (${ITEM_COLS.map(() => '?').join(', ')})`,
    ...ITEM_COLS.map((c) => (it[c] ?? null) as Param),
  );
}

export async function addItem(db: Db, workoutId: string, exerciseId: string): Promise<WorkoutItem> {
  const row = await db.getFirstAsync<{ m: number | null }>(
    'SELECT MAX(position) AS m FROM workout_items WHERE workout_id = ?',
    workoutId,
  );
  const it: WorkoutItem = {
    id: newId(),
    workout_id: workoutId,
    exercise_id: exerciseId,
    position: (row?.m ?? -1) + 1,
    group_id: null,
    sets: null,
    reps: null,
    seconds: null,
    distance: null,
    rest_seconds: null,
    notes: '',
  };
  await insertItem(db, it);
  await touchWorkout(db, workoutId);
  return it;
}

export async function updateItem(
  db: Db,
  id: string,
  patch: Partial<Pick<WorkoutItem, 'sets' | 'reps' | 'seconds' | 'distance' | 'rest_seconds' | 'notes'>>,
) {
  const keys = Object.keys(patch) as (keyof typeof patch)[];
  if (!keys.length) return;
  await db.runAsync(
    `UPDATE workout_items SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`,
    ...keys.map((k) => (patch[k] ?? null) as Param),
    id,
  );
}

export async function swapItemExercise(db: Db, itemId: string, exerciseId: string) {
  // Reset per-item overrides that belong to the old exercise.
  await db.runAsync(
    'UPDATE workout_items SET exercise_id = ?, reps = NULL, seconds = NULL, distance = NULL WHERE id = ?',
    exerciseId,
    itemId,
  );
}

export async function removeItem(db: Db, itemId: string) {
  const it = await db.getFirstAsync<WorkoutItem>('SELECT * FROM workout_items WHERE id = ?', itemId);
  if (!it) return;
  await db.runAsync('DELETE FROM workout_items WHERE id = ?', itemId);
  await renumberAndCleanGroups(db, it.workout_id);
}

/**
 * Persist a new order and grouping for a workout. `order` is the full list of item ids with their group ids
 * (group ids may be new). Groups are normalized (contiguous, ≥2 items) and orphaned groups removed.
 */
export async function saveItemOrder(
  db: Db,
  workoutId: string,
  order: { id: string; group_id: string | null }[],
  newGroupKind: GroupKind = 'superset',
) {
  const normalized = normalizeGroups(order, newId);
  await db.withTransactionAsync(async () => {
    const existing = new Set(
      (await db.getAllAsync<{ id: string }>('SELECT id FROM workout_groups WHERE workout_id = ?', workoutId)).map((g) => g.id),
    );
    for (const gid of new Set(normalized.map((o) => o.group_id).filter((g): g is string => !!g))) {
      if (!existing.has(gid)) {
        await db.runAsync('INSERT INTO workout_groups (id, workout_id, kind) VALUES (?, ?, ?)', gid, workoutId, newGroupKind);
      }
    }
    for (let i = 0; i < normalized.length; i++) {
      await db.runAsync(
        'UPDATE workout_items SET position = ?, group_id = ? WHERE id = ? AND workout_id = ?',
        i, normalized[i].group_id, normalized[i].id, workoutId,
      );
    }
    await db.runAsync(
      'DELETE FROM workout_groups WHERE workout_id = ? AND id NOT IN (SELECT group_id FROM workout_items WHERE workout_id = ? AND group_id IS NOT NULL)',
      workoutId,
      workoutId,
    );
    await touchWorkout(db, workoutId);
  });
}

async function renumberAndCleanGroups(db: Db, workoutId: string) {
  const items = await db.getAllAsync<{ id: string; group_id: string | null }>(
    'SELECT id, group_id FROM workout_items WHERE workout_id = ? ORDER BY position',
    workoutId,
  );
  const normalized = normalizeGroups(items, newId);
  // Split groups get new ids; create their rows before pointing items at them.
  for (const gid of new Set(normalized.map((n) => n.group_id).filter((g): g is string => !!g))) {
    await db.runAsync('INSERT OR IGNORE INTO workout_groups (id, workout_id, kind) VALUES (?, ?, ?)', gid, workoutId, 'superset');
  }
  for (let i = 0; i < normalized.length; i++) {
    await db.runAsync('UPDATE workout_items SET position = ?, group_id = ? WHERE id = ?', i, normalized[i].group_id, normalized[i].id);
  }
  await db.runAsync(
    'DELETE FROM workout_groups WHERE workout_id = ? AND id NOT IN (SELECT group_id FROM workout_items WHERE workout_id = ? AND group_id IS NOT NULL)',
    workoutId,
    workoutId,
  );
}

export async function setGroupKind(db: Db, groupId: string, kind: GroupKind) {
  await db.runAsync('UPDATE workout_groups SET kind = ? WHERE id = ?', kind, groupId);
}

async function touchWorkout(db: Db, id: string) {
  await db.runAsync('UPDATE workouts SET updated_at = ? WHERE id = ?', now(), id);
}

// ---------------------------------------------------------------- routines

export async function listRoutines(db: Db): Promise<Routine[]> {
  return db.getAllAsync<Routine>('SELECT * FROM routines WHERE draft = 0 ORDER BY name COLLATE NOCASE');
}

export async function getRoutine(db: Db, id: string): Promise<{ routine: Routine; days: RoutineDay[] } | null> {
  const routine = await db.getFirstAsync<Routine>('SELECT * FROM routines WHERE id = ?', id);
  if (!routine) return null;
  const days = await db.getAllAsync<RoutineDay>('SELECT * FROM routine_days WHERE routine_id = ?', id);
  return { routine, days };
}

export async function createRoutine(db: Db, name = 'New routine', opts: { id?: string; draft?: boolean } = {}): Promise<Routine> {
  const t = now();
  const r: Routine = {
    id: opts.id ?? newId(),
    name,
    notes: '',
    cycle_weeks: 1,
    start_date: toLocalDate(),
    created_at: t,
    updated_at: t,
    draft: opts.draft ? 1 : 0,
  };
  await db.runAsync(
    'INSERT INTO routines (id, name, notes, cycle_weeks, start_date, created_at, updated_at, draft) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    r.id, r.name, r.notes, r.cycle_weeks, r.start_date, r.created_at, r.updated_at, r.draft!,
  );
  if (!opts.draft) await activateIfNone(db, r.id);
  return r;
}

async function activateIfNone(db: Db, routineId: string) {
  const s = await getSettings(db);
  if (!s.activeRoutineId) await setSetting(db, 'active_routine_id', routineId);
}

export async function duplicateRoutine(db: Db, id: string): Promise<Routine | null> {
  const src = await getRoutine(db, id);
  if (!src) return null;
  const r = await createRoutine(db, `${src.routine.name} (copy)`, { draft: true });
  await updateRoutine(db, r.id, { notes: src.routine.notes, cycle_weeks: src.routine.cycle_weeks, start_date: src.routine.start_date });
  for (const d of src.days) await setRoutineDay(db, r.id, d.week_index, d.weekday, d.workout_id);
  return r;
}

// ---------------------------------------------------------------- drafts

export type DraftKind = 'routine' | 'workout' | 'exercise';
const DRAFT_TABLE: Record<DraftKind, string> = { routine: 'routines', workout: 'workouts', exercise: 'exercises' };

/** Commit a newly created item so it shows up in lists. */
export async function saveDraft(db: Db, kind: DraftKind, id: string) {
  await db.runAsync(`UPDATE ${DRAFT_TABLE[kind]} SET draft = 0 WHERE id = ?`, id);
  if (kind === 'routine') await activateIfNone(db, id);
}

/** Throw away a new item the user never saved. No-op for saved items. */
export async function discardDraft(db: Db, kind: DraftKind, id: string) {
  const n = await db.getFirstAsync<{ c: number }>(`SELECT COUNT(*) AS c FROM ${DRAFT_TABLE[kind]} WHERE id = ? AND draft = 1`, id);
  if (!n?.c) return;
  await db.runAsync(`DELETE FROM ${DRAFT_TABLE[kind]} WHERE id = ?`, id);
  if (kind === 'routine' && (await getSettings(db)).activeRoutineId === id) await setSetting(db, 'active_routine_id', null);
}

/** Remove drafts left behind (e.g. the app was closed mid-edit). Run at startup. */
export async function discardDrafts(db: Db) {
  for (const t of Object.values(DRAFT_TABLE)) await db.runAsync(`DELETE FROM ${t} WHERE draft = 1`);
}

export async function updateRoutine(
  db: Db,
  id: string,
  patch: Partial<Pick<Routine, 'name' | 'notes' | 'cycle_weeks' | 'start_date'>>,
) {
  const cur = await db.getFirstAsync<Routine>('SELECT * FROM routines WHERE id = ?', id);
  if (!cur) return;
  const r = { ...cur, ...patch };
  r.cycle_weeks = Math.max(1, Math.min(8, r.cycle_weeks | 0));
  await db.runAsync(
    'UPDATE routines SET name = ?, notes = ?, cycle_weeks = ?, start_date = ?, updated_at = ? WHERE id = ?',
    r.name, r.notes, r.cycle_weeks, r.start_date, now(), id,
  );
  await db.runAsync('DELETE FROM routine_days WHERE routine_id = ? AND week_index >= ?', id, r.cycle_weeks);
}

/** workoutId: string = that workout, null = rest day, undefined = clear the day. */
export async function setRoutineDay(db: Db, routineId: string, weekIndex: number, weekday: number, workoutId: string | null | undefined) {
  if (workoutId === undefined) {
    await db.runAsync('DELETE FROM routine_days WHERE routine_id = ? AND week_index = ? AND weekday = ?', routineId, weekIndex, weekday);
    return;
  }
  await db.runAsync(
    `INSERT INTO routine_days (routine_id, week_index, weekday, workout_id) VALUES (?, ?, ?, ?)
     ON CONFLICT(routine_id, week_index, weekday) DO UPDATE SET workout_id = excluded.workout_id`,
    routineId, weekIndex, weekday, workoutId,
  );
}

export async function deleteRoutine(db: Db, id: string) {
  await db.runAsync('DELETE FROM routines WHERE id = ?', id);
  const s = await getSettings(db);
  if (s.activeRoutineId === id) await setSetting(db, 'active_routine_id', null);
}

export interface TodayInfo {
  date: string;
  routine: Routine | null;
  plan: DayPlan;
  workout: Workout | null;
  openSession: Session | null;
  doneToday: Session[];
}

export async function getToday(db: Db, date = new Date()): Promise<TodayInfo> {
  const s = await getSettings(db);
  const day = toLocalDate(date);
  const openSession = await getOpenSession(db);
  const doneToday = await db.getAllAsync<Session>(
    'SELECT * FROM sessions WHERE date = ? AND finished_at IS NOT NULL ORDER BY started_at',
    day,
  );
  let routine: Routine | null = null;
  let plan: DayPlan = { kind: 'none' };
  let workout: Workout | null = null;
  if (s.activeRoutineId) {
    const r = await getRoutine(db, s.activeRoutineId);
    if (r) {
      routine = r.routine;
      plan = planFor(r.routine, r.days, date);
      if (plan.kind === 'workout') workout = await getWorkout(db, plan.workoutId);
    }
  }
  return { date: day, routine, plan, workout, openSession, doneToday };
}

// ---------------------------------------------------------------- sessions

export async function getOpenSession(db: Db): Promise<Session | null> {
  return db.getFirstAsync<Session>('SELECT * FROM sessions WHERE finished_at IS NULL ORDER BY started_at DESC LIMIT 1');
}

export async function startSession(db: Db, workoutId: string, date = new Date()): Promise<Session> {
  const open = await getOpenSession(db);
  if (open && open.workout_id === workoutId) return open;
  const w = await getWorkout(db, workoutId);
  const s: Session = {
    id: newId(),
    workout_id: workoutId,
    workout_name: w?.name ?? 'Workout',
    date: toLocalDate(date),
    started_at: now(),
    finished_at: null,
    notes: '',
  };
  await db.runAsync(
    'INSERT INTO sessions (id, workout_id, workout_name, date, started_at, finished_at, notes) VALUES (?, ?, ?, ?, ?, ?, ?)',
    s.id, s.workout_id, s.workout_name, s.date, s.started_at, s.finished_at, s.notes,
  );
  return s;
}

export async function getSession(db: Db, id: string): Promise<Session | null> {
  return db.getFirstAsync<Session>('SELECT * FROM sessions WHERE id = ?', id);
}

export async function getSessionSets(db: Db, sessionId: string): Promise<SessionSet[]> {
  return db.getAllAsync<SessionSet>(
    'SELECT * FROM session_sets WHERE session_id = ? ORDER BY position, set_index',
    sessionId,
  );
}

export interface SetValues {
  weight: number | null;
  reps: number | null;
  seconds: number | null;
  distance: number | null;
}

/** Mark a set complete (or update its values). One row per (session, item, set_index). */
export async function logSet(db: Db, sessionId: string, ri: ResolvedItem, setIndex: number, v: SetValues) {
  const existing = await db.getFirstAsync<{ id: string }>(
    'SELECT id FROM session_sets WHERE session_id = ? AND item_id = ? AND set_index = ?',
    sessionId, ri.item.id, setIndex,
  );
  if (existing) {
    await db.runAsync(
      'UPDATE session_sets SET weight = ?, reps = ?, seconds = ?, distance = ?, exercise_id = ?, exercise_name = ?, tracking = ?, position = ? WHERE id = ?',
      v.weight, v.reps, v.seconds, v.distance, ri.exercise.id, ri.exercise.name, ri.exercise.tracking, ri.item.position, existing.id,
    );
    return;
  }
  await db.runAsync(
    `INSERT INTO session_sets (id, session_id, item_id, exercise_id, exercise_name, tracking, position, set_index, weight, reps, seconds, distance, completed_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    newId(), sessionId, ri.item.id, ri.exercise.id, ri.exercise.name, ri.exercise.tracking, ri.item.position, setIndex,
    v.weight, v.reps, v.seconds, v.distance, now(),
  );
}

export async function unlogSet(db: Db, sessionId: string, itemId: string, setIndex: number) {
  await db.runAsync('DELETE FROM session_sets WHERE session_id = ? AND item_id = ? AND set_index = ?', sessionId, itemId, setIndex);
}

/** Finish: stamp the time and freeze set order to the workout's current order. */
export async function finishSession(db: Db, sessionId: string, notes?: string) {
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `UPDATE session_sets SET position = COALESCE((SELECT position FROM workout_items WHERE workout_items.id = session_sets.item_id), position)
       WHERE session_id = ?`,
      sessionId,
    );
    await db.runAsync(
      'UPDATE sessions SET finished_at = ?, notes = COALESCE(?, notes) WHERE id = ?',
      now(), notes ?? null, sessionId,
    );
  });
}

export async function deleteSession(db: Db, sessionId: string) {
  await db.runAsync('DELETE FROM sessions WHERE id = ?', sessionId);
}

export async function updateSessionNotes(db: Db, sessionId: string, notes: string) {
  await db.runAsync('UPDATE sessions SET notes = ? WHERE id = ?', notes, sessionId);
}

export async function listHistory(db: Db, limit = 200): Promise<(Session & { set_count: number; exercise_count: number })[]> {
  return db.getAllAsync(
    `SELECT s.*, COUNT(ss.id) AS set_count, COUNT(DISTINCT ss.exercise_name) AS exercise_count
     FROM sessions s LEFT JOIN session_sets ss ON ss.session_id = s.id
     WHERE s.finished_at IS NOT NULL
     GROUP BY s.id ORDER BY s.date DESC, s.started_at DESC LIMIT ?`,
    limit,
  );
}

export async function exerciseHistory(db: Db, exerciseId: string): Promise<(SessionSet & { date: string })[]> {
  return db.getAllAsync(
    `SELECT ss.*, s.date AS date FROM session_sets ss JOIN sessions s ON s.id = ss.session_id
     WHERE ss.exercise_id = ? AND s.finished_at IS NOT NULL
     ORDER BY s.date DESC, s.started_at DESC, ss.set_index`,
    exerciseId,
  );
}

// ---------------------------------------------------------------- backups

export async function markBackupExported(db: Db, now = new Date()) {
  await setSetting(db, 'last_backup_at', now.toISOString());
}
