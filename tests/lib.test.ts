import { describe, expect, it } from 'vitest';
import { linkWithPrevious, moveItem, normalizeGroups, unlink, groupPosition } from '../src/lib/groups';
import { planFor, weekIndexFor } from '../src/lib/schedule';
import { computePRs, e1rm } from '../src/lib/prs';
import { parseCsv } from '../src/lib/csv';
import { parsePack, PackError } from '../src/lib/pack';
import { csvToPack } from '../src/lib/csvImport';

let n = 0;
const gen = () => `g${++n}`;
const items = (spec: (string | null)[]) => spec.map((g, i) => ({ id: `i${i}`, group_id: g }));

describe('groups', () => {
  it('ungroups singletons and splits non-contiguous groups', () => {
    n = 0;
    const out = normalizeGroups(items(['a', null, 'a', 'a', 'b']), gen);
    expect(out.map((o) => o.group_id)).toEqual([null, null, 'a', 'a', null]);
    const out2 = normalizeGroups(items(['a', 'a', null, 'a', 'a']), gen);
    expect(out2.map((o) => o.group_id)).toEqual(['a', 'a', null, 'g1', 'g1']);
  });

  it('links and unlinks', () => {
    n = 0;
    let list = items([null, null, null]);
    list = linkWithPrevious(list, 1, gen);
    expect(list.map((o) => o.group_id)).toEqual(['g1', 'g1', null]);
    list = linkWithPrevious(list, 2, gen);
    expect(list.map((o) => o.group_id)).toEqual(['g1', 'g1', 'g1']);
    expect(groupPosition(list, 0)).toBe('first');
    expect(groupPosition(list, 1)).toBe('middle');
    expect(groupPosition(list, 2)).toBe('last');
    list = unlink(list, 0, gen);
    expect(list.map((o) => o.group_id)).toEqual([null, 'g2', 'g2']);
  });

  it('dragging an item out of the middle of a group splits it correctly', () => {
    n = 0;
    const list = moveItem(items(['a', 'a', 'a', null]), 1, 3);
    expect(normalizeGroups(list, gen).map((o) => o.group_id)).toEqual(['a', 'a', null, null]);
  });
});

describe('schedule', () => {
  const days = [
    { routine_id: 'r', week_index: 0, weekday: 1, workout_id: 'A' },
    { routine_id: 'r', week_index: 1, weekday: 1, workout_id: 'B' },
    { routine_id: 'r', week_index: 0, weekday: 2, workout_id: null },
  ];
  it('weekly routine ignores week index', () => {
    const r = { cycle_weeks: 1, start_date: '2026-12-06' };
    expect(planFor(r, days, new Date(2026, 11, 7))).toEqual({ kind: 'workout', workoutId: 'A' }); // Monday
    expect(planFor(r, days, new Date(2026, 11, 8))).toEqual({ kind: 'rest' });
    expect(planFor(r, days, new Date(2026, 11, 9))).toEqual({ kind: 'none' });
  });
  it('rotating routine alternates weeks', () => {
    const r = { cycle_weeks: 2, start_date: '2026-12-06' };
    expect(weekIndexFor(r, new Date(2026, 11, 7))).toBe(0);
    expect(planFor(r, days, new Date(2026, 11, 14))).toEqual({ kind: 'workout', workoutId: 'B' });
    expect(planFor(r, days, new Date(2026, 11, 21))).toEqual({ kind: 'workout', workoutId: 'A' });
    expect(weekIndexFor(r, new Date(2026, 10, 30))).toBe(1); // week before start
  });
});

describe('prs', () => {
  it('computes records', () => {
    const base = { id: '', session_id: '', item_id: null, exercise_id: 'e', exercise_name: 'x', tracking: 'weight_reps' as const, position: 0, set_index: 0, seconds: null, distance: null, completed_at: '' };
    const pr = computePRs([
      { ...base, weight: 100, reps: 10, date: '2026-01-01' },
      { ...base, weight: 120, reps: 3, date: '2026-01-02' },
      { ...base, weight: 50, reps: 20, date: '2026-01-03' },
    ]);
    expect(pr.heaviest?.weight).toBe(120);
    expect(pr.mostReps?.reps).toBe(20);
    expect(pr.bestE1RM?.weight).toBe(100);
    expect(e1rm(100, 1)).toBe(100);
  });
});

describe('csv', () => {
  it('parses quotes, commas and BOM', () => {
    const rows = parseCsv('﻿Workout,Type,Day\r\n"Squat, goblet",Strength,"0, 1"\r\nPlank,Daily,2\n');
    expect(rows).toEqual([
      { Workout: 'Squat, goblet', Type: 'Strength', Day: '0, 1' },
      { Workout: 'Plank', Type: 'Daily', Day: '2' },
    ]);
  });
});

describe('pack', () => {
  it('rejects non-getswole files and dangling refs', () => {
    expect(() => parsePack('{}')).toThrow(PackError);
    expect(() =>
      parsePack(JSON.stringify({ format: 'getswole', version: 1, kind: 'workout', workouts: [{ id: 'w', items: [{ exercise_id: 'nope' }] }] })),
    ).toThrow(/missing exercise/);
  });
  it('fills defaults for minimal exercises', () => {
    const p = parsePack(JSON.stringify({ format: 'getswole', version: 1, kind: 'library', exercises: [{ id: 'a', name: 'Plank', tracking: 'time' }] }));
    expect(p.exercises[0]).toMatchObject({ name: 'Plank', tracking: 'time', uses_weight: false, default_sets: 3 });
  });
});


describe('csv import', () => {
  it('handles a Notion-style export with days and order', () => {
    let k = 0;
    const csv = [
      'Workout,Type,Body Target,Training ,Day,Order,Complete',
      'Goblet Squat,Strength,"Lower, Core",Pressing,"0, 1",2,No',
      'Plank,Daily,Core,Balance,0,1,Yes',
      ',Strength,,,,,',
    ].join('\n');
    const p = csvToPack(csv, () => `id${++k}`);
    expect(p.exercises.map((e) => e.name)).toEqual(['Goblet Squat', 'Plank']);
    expect(p.exercises[0]).toMatchObject({ category: 'Strength', tags: ['Lower', 'Core', 'Pressing'] });
    expect(p.workouts.map((w) => w.name)).toEqual(['Day 0', 'Day 1']);
    expect(p.workouts[0].items.map((i) => i.exercise_id)).toEqual(['id2', 'id1']);
    expect(parsePack(JSON.stringify(p)).workouts).toHaveLength(2);
  });
});
