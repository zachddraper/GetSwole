import { describe, expect, it } from 'vitest';
import { makeTestDb } from './nodeDb';
import * as repo from '../src/db/repo';
import {
  exportBackup,
  exportRoutine,
  importShared,
  listSnapshots,
  restoreBackup,
  restoreSnapshot,
  snapshotOnOpen,
  SNAPSHOTS_KEPT,
  takeSnapshot,
} from '../src/db/transfer';
import { parsePack } from '../src/lib/pack';

async function seed() {
  const db = await makeTestDb();
  const bench = await repo.createExercise(db, { name: 'Bench Press', working_weight: 135 });
  const row = await repo.createExercise(db, { name: 'Row' });
  const plank = await repo.createExercise(db, { name: 'Plank', tracking: 'time', uses_weight: false, default_seconds: 60 });
  const w = await repo.createWorkout(db, 'Upper');
  const i1 = await repo.addItem(db, w.id, bench.id);
  const i2 = await repo.addItem(db, w.id, row.id);
  const i3 = await repo.addItem(db, w.id, plank.id);
  const r = await repo.createRoutine(db, 'Main');
  await repo.setRoutineDay(db, r.id, 0, 1, w.id);
  await repo.setRoutineDay(db, r.id, 0, 2, null);
  return { db, bench, row, plank, w, r, items: [i1, i2, i3] };
}

describe('repo', () => {
  it('first routine becomes active and Today resolves the workout', async () => {
    const { db, w } = await seed();
    const monday = new Date(2026, 11, 7);
    const t = await repo.getToday(db, monday);
    expect(t.plan).toEqual({ kind: 'workout', workoutId: w.id });
    expect(t.workout?.name).toBe('Upper');
    const tue = await repo.getToday(db, new Date(2026, 11, 8));
    expect(tue.plan.kind).toBe('rest');
  });

  it('reorders and groups items, cleaning orphan groups', async () => {
    const { db, w, items } = await seed();
    await repo.saveItemOrder(db, w.id, [
      { id: items[1].id, group_id: 'G' },
      { id: items[0].id, group_id: 'G' },
      { id: items[2].id, group_id: null },
    ]);
    let d = (await repo.getWorkoutDetail(db, w.id))!;
    expect(d.items.map((i) => i.exercise.name)).toEqual(['Row', 'Bench Press', 'Plank']);
    expect(d.items[0].item.group_id).toBe('G');
    expect(d.groups.get('G')).toBe('superset');
    await repo.removeItem(db, items[0].id);
    d = (await repo.getWorkoutDetail(db, w.id))!;
    expect(d.items.map((i) => i.item.group_id)).toEqual([null, null]);
    expect(d.groups.size).toBe(0);
  });

  it('logs sets, finishes to history, and reports exercise history', async () => {
    const { db, w, bench } = await seed();
    const s = await repo.startSession(db, w.id);
    expect((await repo.startSession(db, w.id)).id).toBe(s.id); // resume
    const d = (await repo.getWorkoutDetail(db, w.id))!;
    await repo.logSet(db, s.id, d.items[0], 0, { weight: 135, reps: 10, seconds: null, distance: null });
    await repo.logSet(db, s.id, d.items[0], 1, { weight: 140, reps: 8, seconds: null, distance: null });
    await repo.logSet(db, s.id, d.items[0], 1, { weight: 140, reps: 9, seconds: null, distance: null }); // update
    await repo.logSet(db, s.id, d.items[0], 2, { weight: 140, reps: 8, seconds: null, distance: null });
    await repo.unlogSet(db, s.id, d.items[0].item.id, 2);
    await repo.finishSession(db, s.id);
    expect(await repo.getOpenSession(db)).toBeNull();
    const hist = await repo.listHistory(db);
    expect(hist).toHaveLength(1);
    expect(hist[0].set_count).toBe(2);
    const eh = await repo.exerciseHistory(db, bench.id);
    expect(eh.map((x) => x.reps)).toEqual([10, 9]);
  });

  it('swapping an exercise keeps logged history attached to the old exercise', async () => {
    const { db, w, row, plank } = await seed();
    const s = await repo.startSession(db, w.id);
    const d = (await repo.getWorkoutDetail(db, w.id))!;
    await repo.logSet(db, s.id, d.items[1], 0, { weight: 50, reps: 10, seconds: null, distance: null });
    await repo.swapItemExercise(db, d.items[1].item.id, plank.id);
    await repo.finishSession(db, s.id);
    expect(await repo.exerciseHistory(db, row.id)).toHaveLength(1);
  });

  it('deleting an exercise removes it from workouts but keeps history', async () => {
    const { db, w, bench } = await seed();
    const s = await repo.startSession(db, w.id);
    const d = (await repo.getWorkoutDetail(db, w.id))!;
    await repo.logSet(db, s.id, d.items[0], 0, { weight: 135, reps: 5, seconds: null, distance: null });
    await repo.finishSession(db, s.id);
    await repo.deleteExercise(db, bench.id);
    expect((await repo.getWorkoutDetail(db, w.id))!.items).toHaveLength(2);
    expect((await repo.listHistory(db))[0].set_count).toBe(1);
  });
});

describe('transfer', () => {
  it('shares a routine as a copy without weights or history', async () => {
    const { db, r } = await seed();
    const pack = parsePack(JSON.stringify(await exportRoutine(db, r.id, false)));
    expect(pack.exercises.every((e) => e.working_weight === null)).toBe(true);
    expect(pack.sessions).toBeUndefined();

    const friend = await makeTestDb();
    await repo.createExercise(friend, { name: 'bench press' }); // should be reused
    const res = await importShared(friend, pack);
    expect(res).toEqual({ exercisesAdded: 2, exercisesReused: 1, workoutsAdded: 1, routinesAdded: 1 });
    const routines = await repo.listRoutines(friend);
    expect(routines[0].id).not.toBe(r.id);
    const t = await repo.getToday(friend, new Date(2026, 11, 7));
    expect(t.workout?.name).toBe('Upper');
  });

  it('includes weights when asked', async () => {
    const { db, r } = await seed();
    const pack = parsePack(JSON.stringify(await exportRoutine(db, r.id, true)));
    const friend = await makeTestDb();
    await importShared(friend, pack);
    const ex = await repo.listExercises(friend);
    expect(ex.find((e) => e.name === 'Bench Press')?.working_weight).toBe(135);
  });

  it('backup round-trips everything', async () => {
    const { db, w } = await seed();
    const s = await repo.startSession(db, w.id);
    const d = (await repo.getWorkoutDetail(db, w.id))!;
    await repo.logSet(db, s.id, d.items[0], 0, { weight: 135, reps: 5, seconds: null, distance: null });
    await repo.finishSession(db, s.id);
    await repo.setSetting(db, 'units', 'kg');
    const text = JSON.stringify(await exportBackup(db));

    const other = await makeTestDb();
    await repo.createExercise(other, { name: 'Will be wiped' });
    await restoreBackup(other, parsePack(text));
    expect((await repo.listExercises(other)).map((e) => e.name).sort()).toEqual(['Bench Press', 'Plank', 'Row']);
    expect(await repo.listHistory(other)).toHaveLength(1);
    expect((await repo.getSettings(other)).units).toBe('kg');
    const t = await repo.getToday(other, new Date(2026, 11, 7));
    expect(t.workout?.id).toBe(w.id);
  });
});

describe('drafts and duplicates', () => {
  it('new items stay hidden until saved and are deleted if discarded', async () => {
    const db = await makeTestDb();
    const r = await repo.createRoutine(db, 'Draft routine', { draft: true });
    const w = await repo.createWorkout(db, 'Draft workout', { draft: true });
    const e = await repo.createExercise(db, { name: 'Draft ex' }, { draft: true });
    expect(await repo.listRoutines(db)).toHaveLength(0);
    expect(await repo.listWorkouts(db)).toHaveLength(0);
    expect(await repo.listExercises(db)).toHaveLength(0);
    expect((await repo.getSettings(db)).activeRoutineId).toBeNull();

    await repo.saveDraft(db, 'routine', r.id);
    expect((await repo.listRoutines(db)).map((x) => x.id)).toEqual([r.id]);
    expect((await repo.getSettings(db)).activeRoutineId).toBe(r.id);

    await repo.discardDraft(db, 'workout', w.id);
    await repo.discardDraft(db, 'routine', r.id); // saved: no-op
    expect(await repo.getWorkout(db, w.id)).toBeNull();
    expect(await repo.listRoutines(db)).toHaveLength(1);

    await repo.discardDrafts(db);
    expect(await repo.getExercise(db, e.id)).toBeNull();
  });

  it('duplicates routines, workouts and exercises as drafts', async () => {
    const db = await makeTestDb();
    const ex = await repo.createExercise(db, { name: 'Squat', working_weight: 225, notes: 'deep' });
    const w = await repo.createWorkout(db, 'Legs');
    await repo.addItem(db, w.id, ex.id);
    const r = await repo.createRoutine(db, 'Main');
    await repo.updateRoutine(db, r.id, { cycle_weeks: 2 });
    await repo.setRoutineDay(db, r.id, 1, 3, w.id);

    const rc = (await repo.duplicateRoutine(db, r.id))!;
    const rcFull = (await repo.getRoutine(db, rc.id))!;
    expect(rcFull.routine).toMatchObject({ name: 'Main (copy)', cycle_weeks: 2, draft: 1 });
    expect(rcFull.days).toEqual([{ routine_id: rc.id, week_index: 1, weekday: 3, workout_id: w.id }]);

    const ec = (await repo.duplicateExercise(db, ex.id))!;
    expect(await repo.getExercise(db, ec.id)).toMatchObject({ name: 'Squat (copy)', working_weight: 225, notes: 'deep', draft: 1 });

    const wc = (await repo.duplicateWorkout(db, w.id))!;
    expect((await repo.getWorkoutDetail(db, wc.id))!.items).toHaveLength(1);
    expect(await repo.listWorkouts(db)).toHaveLength(1);
  });
});

describe('snapshots', () => {
  it('skips empty data, throttles on open, keeps the newest few, and restores', async () => {
    const db = await makeTestDb();
    expect(await snapshotOnOpen(db)).toBeNull(); // nothing to save yet
    const ex = await repo.createExercise(db, { name: 'Squat' });
    expect(await snapshotOnOpen(db)).not.toBeNull();
    expect(await snapshotOnOpen(db)).toBeNull(); // throttled
    expect(await snapshotOnOpen(db, new Date(Date.now() + 21 * 3600e3))).not.toBeNull();
    for (let i = 0; i < 6; i++) await takeSnapshot(db, `t${i}`);
    const snaps = await listSnapshots(db);
    expect(snaps).toHaveLength(SNAPSHOTS_KEPT);

    await repo.deleteExercise(db, ex.id);
    await repo.createExercise(db, { name: 'Lunge' });
    await restoreSnapshot(db, snaps[0].id);
    expect((await repo.listExercises(db)).map((e) => e.name)).toEqual(['Squat']);
    expect((await listSnapshots(db))[0].reason).toBe('Before restore');
  });
});

describe('workout tags and grouping', () => {
  it('cleans, saves, duplicates and shares tags', async () => {
    const { db, w, r } = await seed();
    expect(repo.cleanTags([' Push ', 'push', '', 'Legs'])).toEqual(['Push', 'Legs']);
    await repo.updateWorkout(db, w.id, { tags: ['Push', 'Gym'] });
    expect((await repo.getWorkout(db, w.id))?.tags).toEqual(['Push', 'Gym']);
    const copy = (await repo.duplicateWorkout(db, w.id))!;
    expect((await repo.getWorkout(db, copy.id))?.tags).toEqual(['Push', 'Gym']);

    const friend = await makeTestDb();
    await importShared(friend, parsePack(JSON.stringify(await exportRoutine(db, r.id, false))));
    const [fw] = await repo.listWorkouts(friend);
    expect(fw.tags).toEqual(['Push', 'Gym']);
  });

  it('groups workouts by routine with an Unassigned section', async () => {
    const { db, w, r } = await seed();
    const legs = await repo.createWorkout(db, 'Legs');
    const loose = await repo.createWorkout(db, 'Loose');
    const r2 = await repo.createRoutine(db, 'Alt');
    await repo.setRoutineDay(db, r2.id, 0, 3, w.id);
    await repo.setRoutineDay(db, r2.id, 0, 4, legs.id);
    await repo.setRoutineDay(db, r2.id, 0, 5, legs.id);
    const list = await repo.listWorkouts(db);
    expect(list.find((x) => x.id === w.id)?.routines.map((x) => x.name)).toEqual(['Alt', 'Main']);
    const sections = repo.groupWorkouts(list, r.id);
    expect(sections.map((s) => [s.title, s.data.map((x) => x.name)])).toEqual([
      ['Main', ['Upper']],
      ['Alt', ['Legs', 'Upper']],
      ['Unassigned', ['Loose']],
    ]);
    expect(loose.tags).toEqual([]);
    expect(repo.allWorkoutTags([{ tags: ['b', 'A'] }, { tags: ['a'] }])).toEqual(['A', 'b']);
  });
});
