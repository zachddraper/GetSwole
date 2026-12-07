import { describe, expect, it } from 'vitest';
import { makeTestDb } from './nodeDb';
import * as repo from '../src/db/repo';
import { exportBackup, exportRoutine, importShared, restoreBackup } from '../src/db/transfer';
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
