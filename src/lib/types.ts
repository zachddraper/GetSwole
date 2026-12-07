export type Tracking = 'weight_reps' | 'reps' | 'to_failure' | 'time' | 'distance';
export type GroupKind = 'superset' | 'circuit';
export type Units = 'lb' | 'kg';
export type DistanceUnit = 'mi' | 'km' | 'm';

export const TRACKING_LABELS: Record<Tracking, string> = {
  weight_reps: 'Weight × reps',
  reps: 'Reps (bodyweight)',
  to_failure: 'To failure',
  time: 'Timed',
  distance: 'Distance',
};

export interface Exercise {
  id: string;
  name: string;
  category: string;
  tags: string[];
  tracking: Tracking;
  uses_weight: boolean;
  default_sets: number;
  default_reps: number | null;
  default_seconds: number | null;
  default_distance: number | null;
  distance_unit: DistanceUnit;
  rest_seconds: number | null;
  weight_increment: number;
  working_weight: number | null;
  notes: string;
  video_urls: string[];
  created_at: string;
  updated_at: string;
  /** 1 while a newly created item hasn't been saved yet. */
  draft?: number;
}

export interface Workout {
  id: string;
  name: string;
  notes: string;
  tags: string[];
  created_at: string;
  updated_at: string;
  draft?: number;
}

export interface WorkoutGroup {
  id: string;
  workout_id: string;
  kind: GroupKind;
}

export interface WorkoutItem {
  id: string;
  workout_id: string;
  exercise_id: string;
  position: number;
  group_id: string | null;
  sets: number | null;
  reps: number | null;
  seconds: number | null;
  distance: number | null;
  rest_seconds: number | null;
  notes: string;
}

export interface Routine {
  id: string;
  name: string;
  notes: string;
  cycle_weeks: number;
  start_date: string;
  created_at: string;
  updated_at: string;
  draft?: number;
}

export interface RoutineDay {
  routine_id: string;
  week_index: number;
  weekday: number; // 0 = Sunday
  workout_id: string | null; // null = rest
}

export interface Session {
  id: string;
  workout_id: string | null;
  workout_name: string;
  date: string;
  started_at: string;
  finished_at: string | null;
  notes: string;
}

export interface SessionSet {
  id: string;
  session_id: string;
  item_id: string | null;
  exercise_id: string | null;
  exercise_name: string;
  tracking: Tracking;
  position: number;
  set_index: number;
  weight: number | null;
  reps: number | null;
  seconds: number | null;
  distance: number | null;
  completed_at: string;
}

/** A workout item joined with its exercise and resolved targets. */
export interface ResolvedItem {
  item: WorkoutItem;
  exercise: Exercise;
  sets: number;
  reps: number | null;
  seconds: number | null;
  distance: number | null;
  rest_seconds: number | null;
}

export function resolveItem(item: WorkoutItem, exercise: Exercise): ResolvedItem {
  return {
    item,
    exercise,
    sets: item.sets ?? exercise.default_sets ?? 3,
    reps: item.reps ?? exercise.default_reps,
    seconds: item.seconds ?? exercise.default_seconds,
    distance: item.distance ?? exercise.default_distance,
    rest_seconds: item.rest_seconds ?? exercise.rest_seconds,
  };
}
