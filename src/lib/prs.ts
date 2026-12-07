import type { SessionSet } from './types';

export interface PersonalRecords {
  heaviest: { weight: number; reps: number | null; date: string } | null;
  mostReps: { reps: number; weight: number | null; date: string } | null;
  bestE1RM: { value: number; weight: number; reps: number; date: string } | null;
  longestTime: { seconds: number; date: string } | null;
  longestDistance: { distance: number; date: string } | null;
}

/** Epley estimated one-rep max. */
export function e1rm(weight: number, reps: number): number {
  if (reps <= 0 || weight <= 0) return 0;
  if (reps === 1) return weight;
  return weight * (1 + reps / 30);
}

/** Compute PRs from completed sets. Each set needs the session date attached. */
export function computePRs(sets: (SessionSet & { date: string })[]): PersonalRecords {
  const pr: PersonalRecords = { heaviest: null, mostReps: null, bestE1RM: null, longestTime: null, longestDistance: null };
  for (const s of sets) {
    if (s.weight != null && s.weight > 0 && (!pr.heaviest || s.weight > pr.heaviest.weight)) {
      pr.heaviest = { weight: s.weight, reps: s.reps, date: s.date };
    }
    if (s.reps != null && s.reps > 0 && (!pr.mostReps || s.reps > pr.mostReps.reps)) {
      pr.mostReps = { reps: s.reps, weight: s.weight, date: s.date };
    }
    if (s.weight != null && s.reps != null) {
      const v = e1rm(s.weight, s.reps);
      if (v > 0 && (!pr.bestE1RM || v > pr.bestE1RM.value)) {
        pr.bestE1RM = { value: Math.round(v * 10) / 10, weight: s.weight, reps: s.reps, date: s.date };
      }
    }
    if (s.seconds != null && s.seconds > 0 && (!pr.longestTime || s.seconds > pr.longestTime.seconds)) {
      pr.longestTime = { seconds: s.seconds, date: s.date };
    }
    if (s.distance != null && s.distance > 0 && (!pr.longestDistance || s.distance > pr.longestDistance.distance)) {
      pr.longestDistance = { distance: s.distance, date: s.date };
    }
  }
  return pr;
}
