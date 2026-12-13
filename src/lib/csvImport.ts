/**
 * Convert a CSV (e.g. a Notion database export) into a pack of exercises and, if the CSV has a
 * "Day" column, workouts named "Day N" ordered by an "Order" column.
 *
 * Recognized columns (case-insensitive, first match wins):
 *   name:      Name, Exercise, Workout, Title
 *   category:  Category, Type
 *   tags:      Tags, Body Target, Training, Muscles  (comma-separated; all are merged)
 *   tracking:  Tracking  (weight_reps | reps | to_failure | time | distance)
 *   sets/reps/seconds: Sets, Reps, Seconds
 *   notes:     Notes, Description
 *   videos:    Video, Videos, Video URL, Link, URL
 *   day/order: Day, Order
 */
import { parseCsv } from './csv';
import { PACK_FORMAT, PACK_VERSION, normalizeExercise, type Pack, type PackWorkout } from './pack';

function pick(row: Record<string, string>, names: string[]): string {
  const keys = Object.keys(row);
  for (const n of names) {
    const k = keys.find((k) => k.trim().toLowerCase() === n.toLowerCase());
    if (k && row[k]) return row[k];
  }
  return '';
}

function list(v: string): string[] {
  return v
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export function csvToPack(text: string, makeId: () => string): Pack {
  const rows = parseCsv(text);
  const pack: Pack = {
    format: PACK_FORMAT,
    version: PACK_VERSION,
    kind: 'library',
    exportedAt: new Date().toISOString(),
    includesWeights: false,
    exercises: [],
    workouts: [],
    routines: [],
  };
  const byName = new Map<string, string>();
  const days = new Map<string, { order: number; exId: string }[]>();

  for (const row of rows) {
    const name = pick(row, ['Name', 'Exercise', 'Workout', 'Title']).trim();
    if (!name) continue;
    let id = byName.get(name.toLowerCase());
    if (!id) {
      id = makeId();
      byName.set(name.toLowerCase(), id);
      const tags = [
        ...list(pick(row, ['Tags'])),
        ...list(pick(row, ['Body Target'])),
        ...list(pick(row, ['Training'])),
        ...list(pick(row, ['Muscles'])),
      ];
      const tracking = pick(row, ['Tracking']);
      pack.exercises.push(
        normalizeExercise({
          id,
          name,
          category: pick(row, ['Category', 'Type']),
          tags: [...new Set(tags)],
          tracking: tracking || undefined,
          default_sets: pick(row, ['Sets']) || 3,
          default_reps: pick(row, ['Reps']) || (tracking === 'time' ? null : 10),
          default_seconds: pick(row, ['Seconds']) || null,
          notes: pick(row, ['Notes', 'Description']),
          video_urls: list(pick(row, ['Video', 'Videos', 'Video URL', 'Link', 'URL'])).filter((u) => /^https?:\/\//i.test(u)),
        }),
      );
    }
    const order = Number(pick(row, ['Order'])) || 0;
    for (const d of list(pick(row, ['Day']))) {
      const arr = days.get(d) ?? [];
      arr.push({ order, exId: id });
      days.set(d, arr);
    }
  }

  const dayKeys = [...days.keys()].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  for (const d of dayKeys) {
    const entries = days.get(d)!.sort((a, b) => a.order - b.order);
    const w: PackWorkout = {
      id: makeId(),
      name: `Day ${d}`,
      notes: '',
      groups: [],
      items: entries.map((e) => ({
        exercise_id: e.exId,
        group_id: null,
        sets: null,
        reps: null,
        seconds: null,
        distance: null,
        rest_seconds: null,
        notes: '',
      })),
    };
    pack.workouts.push(w);
  }
  return pack;
}
