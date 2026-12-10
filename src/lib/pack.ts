/**
 * The .getswole.json file format used for sharing and backups. See SPEC.md §5.
 */
import type { DistanceUnit, Exercise, GroupKind, Session, SessionSet, Tracking } from './types';

export const PACK_FORMAT = 'getswole';
export const PACK_VERSION = 1;

export type PackKind = 'exercise' | 'workout' | 'routine' | 'library' | 'backup';

export type PackExercise = Omit<Exercise, 'created_at' | 'updated_at'>;

export interface PackWorkout {
  id: string;
  name: string;
  notes: string;
  tags?: string[];
  groups: { id: string; kind: GroupKind }[];
  items: {
    exercise_id: string;
    group_id: string | null;
    sets: number | null;
    reps: number | null;
    seconds: number | null;
    distance: number | null;
    rest_seconds: number | null;
    notes: string;
  }[];
}

export interface PackRoutine {
  id: string;
  name: string;
  notes: string;
  cycle_weeks: number;
  start_date?: string;
  days: { week_index: number; weekday: number; workout_id: string | null }[];
}

export interface Pack {
  format: typeof PACK_FORMAT;
  version: number;
  kind: PackKind;
  exportedAt: string;
  includesWeights: boolean;
  exercises: PackExercise[];
  workouts: PackWorkout[];
  routines: PackRoutine[];
  /** Backup only. */
  sessions?: (Session & { sets: SessionSet[] })[];
  /** Backup only. */
  settings?: Record<string, string>;
}

const TRACKINGS: Tracking[] = ['weight_reps', 'reps', 'to_failure', 'time', 'distance'];
const DIST_UNITS: DistanceUnit[] = ['mi', 'km', 'm'];

export class PackError extends Error {}

const str = (v: unknown, d = ''): string => (typeof v === 'string' ? v : v == null ? d : String(v));
const num = (v: unknown): number | null => {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/** Fill defaults so hand-written or script-generated packs only need `id` and `name`. */
export function normalizeExercise(raw: unknown): PackExercise {
  const r = (raw ?? {}) as Record<string, unknown>;
  const id = str(r.id);
  const name = str(r.name).trim();
  if (!id || !name) throw new PackError('Every exercise needs an id and a name.');
  const tracking = TRACKINGS.includes(r.tracking as Tracking) ? (r.tracking as Tracking) : 'weight_reps';
  return {
    id,
    name,
    category: str(r.category),
    tags: arr(r.tags).map((t) => str(t)).filter(Boolean),
    tracking,
    uses_weight: r.uses_weight == null ? tracking === 'weight_reps' : !!r.uses_weight,
    default_sets: num(r.default_sets) ?? 3,
    default_reps: num(r.default_reps),
    default_seconds: num(r.default_seconds),
    default_distance: num(r.default_distance),
    distance_unit: DIST_UNITS.includes(r.distance_unit as DistanceUnit) ? (r.distance_unit as DistanceUnit) : 'mi',
    rest_seconds: num(r.rest_seconds),
    weight_increment: num(r.weight_increment) ?? 5,
    working_weight: num(r.working_weight),
    notes: str(r.notes),
    video_urls: arr(r.video_urls).map((t) => str(t)).filter(Boolean),
  };
}

function normalizeWorkout(raw: unknown): PackWorkout {
  const r = (raw ?? {}) as Record<string, unknown>;
  const id = str(r.id);
  if (!id) throw new PackError('Every workout needs an id.');
  return {
    id,
    name: str(r.name, 'Workout') || 'Workout',
    notes: str(r.notes),
    tags: arr(r.tags).map((t) => str(t)).filter(Boolean),
    groups: arr(r.groups).map((g) => {
      const gg = g as Record<string, unknown>;
      return { id: str(gg.id), kind: gg.kind === 'circuit' ? 'circuit' : 'superset' };
    }),
    items: arr(r.items).map((i) => {
      const ii = i as Record<string, unknown>;
      return {
        exercise_id: str(ii.exercise_id),
        group_id: ii.group_id ? str(ii.group_id) : null,
        sets: num(ii.sets),
        reps: num(ii.reps),
        seconds: num(ii.seconds),
        distance: num(ii.distance),
        rest_seconds: num(ii.rest_seconds),
        notes: str(ii.notes),
      };
    }),
  };
}

function normalizeRoutine(raw: unknown): PackRoutine {
  const r = (raw ?? {}) as Record<string, unknown>;
  const id = str(r.id);
  if (!id) throw new PackError('Every routine needs an id.');
  return {
    id,
    name: str(r.name, 'Routine') || 'Routine',
    notes: str(r.notes),
    cycle_weeks: Math.max(1, Math.min(8, num(r.cycle_weeks) ?? 1)),
    start_date: typeof r.start_date === 'string' ? r.start_date : undefined,
    days: arr(r.days).map((d) => {
      const dd = d as Record<string, unknown>;
      return {
        week_index: num(dd.week_index) ?? 0,
        weekday: Math.max(0, Math.min(6, num(dd.weekday) ?? 0)),
        workout_id: dd.workout_id ? str(dd.workout_id) : null,
      };
    }),
  };
}

/** Parse and validate a pack. Throws PackError with a user-facing message. */
export function parsePack(text: string): Pack {
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new PackError("That file isn't valid JSON.");
  }
  if (!raw || raw.format !== PACK_FORMAT) throw new PackError("That file isn't a GetSwole export.");
  const version = num(raw.version) ?? 0;
  if (version > PACK_VERSION) throw new PackError('That file was made by a newer version of GetSwole. Update the app first.');
  const kinds: PackKind[] = ['exercise', 'workout', 'routine', 'library', 'backup'];
  const kind = kinds.includes(raw.kind as PackKind) ? (raw.kind as PackKind) : 'library';
  const pack: Pack = {
    format: PACK_FORMAT,
    version,
    kind,
    exportedAt: str(raw.exportedAt),
    includesWeights: !!raw.includesWeights,
    exercises: arr(raw.exercises).map(normalizeExercise),
    workouts: arr(raw.workouts).map(normalizeWorkout),
    routines: arr(raw.routines).map(normalizeRoutine),
  };
  if (kind === 'backup') {
    pack.sessions = arr(raw.sessions) as Pack['sessions'];
    pack.settings = (raw.settings ?? {}) as Record<string, string>;
  }
  // Referential checks: items must point at included exercises; days at included workouts.
  const exIds = new Set(pack.exercises.map((e) => e.id));
  for (const w of pack.workouts) {
    for (const it of w.items) {
      if (!exIds.has(it.exercise_id)) throw new PackError(`Workout "${w.name}" references a missing exercise.`);
    }
  }
  const wIds = new Set(pack.workouts.map((w) => w.id));
  for (const r of pack.routines) {
    for (const d of r.days) {
      if (d.workout_id && !wIds.has(d.workout_id)) throw new PackError(`Routine "${r.name}" references a missing workout.`);
    }
  }
  return pack;
}

export function packSummary(p: Pack): string {
  const parts: string[] = [];
  const n = (c: number, w: string) => `${c} ${w}${c === 1 ? '' : 's'}`;
  if (p.routines.length) parts.push(n(p.routines.length, 'routine'));
  if (p.workouts.length) parts.push(n(p.workouts.length, 'workout'));
  if (p.exercises.length) parts.push(n(p.exercises.length, 'exercise'));
  if (p.sessions?.length) parts.push(n(p.sessions.length, 'logged workout'));
  return parts.join(', ') || 'nothing';
}

export function packFileName(p: Pack, title: string): string {
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || p.kind;
  return `${slug}.getswole.json`;
}
