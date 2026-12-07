import { parseLocalDate, weeksBetween } from './dates';
import type { Routine, RoutineDay } from './types';

/** Which week of the rotation a date falls into (0-based). */
export function weekIndexFor(routine: Pick<Routine, 'cycle_weeks' | 'start_date'>, date: Date): number {
  const cycle = Math.max(1, routine.cycle_weeks | 0);
  if (cycle === 1) return 0;
  const w = weeksBetween(parseLocalDate(routine.start_date), date);
  return ((w % cycle) + cycle) % cycle;
}

export type DayPlan = { kind: 'rest' } | { kind: 'workout'; workoutId: string } | { kind: 'none' };

/** What the routine says for a given date. 'none' = no entry for that day (treated as rest in UI). */
export function planFor(
  routine: Pick<Routine, 'cycle_weeks' | 'start_date'>,
  days: RoutineDay[],
  date: Date,
): DayPlan {
  const week = weekIndexFor(routine, date);
  const day = days.find((d) => d.week_index === week && d.weekday === date.getDay());
  if (!day) return { kind: 'none' };
  return day.workout_id ? { kind: 'workout', workoutId: day.workout_id } : { kind: 'rest' };
}
