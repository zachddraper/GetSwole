import { formatSeconds } from './dates';
import type { ResolvedItem, SessionSet, Tracking } from './types';

export function formatWeight(w: number | null | undefined, units: string): string {
  if (w == null) return '—';
  return `${Number.isInteger(w) ? w : w.toFixed(1)} ${units}`;
}

/** Short target description, e.g. "3 × 10", "3 × 60s", "3 × failure", "1 × 2 mi". */
export function describeTarget(ri: ResolvedItem): string {
  const { sets, reps, seconds, distance, exercise } = ri;
  switch (exercise.tracking) {
    case 'time':
      return `${sets} × ${seconds ? formatSeconds(seconds) : '—'}`;
    case 'distance':
      return `${sets} × ${distance ?? '—'} ${exercise.distance_unit}`;
    case 'to_failure':
      return `${sets} × failure`;
    default:
      return `${sets} × ${reps ?? '—'}`;
  }
}

export function describeSet(s: Pick<SessionSet, 'weight' | 'reps' | 'seconds' | 'distance'> & { tracking: Tracking }, units: string, distUnit = ''): string {
  const parts: string[] = [];
  if (s.tracking === 'time' && s.seconds != null) parts.push(formatSeconds(s.seconds));
  if (s.tracking === 'distance' && s.distance != null) parts.push(`${s.distance} ${distUnit}`.trim());
  if (s.reps != null && (s.tracking === 'weight_reps' || s.tracking === 'reps' || s.tracking === 'to_failure')) parts.push(`${s.reps} reps`);
  if (s.weight != null && s.weight > 0) parts.push(`@ ${formatWeight(s.weight, units)}`);
  return parts.join(' ') || '✓';
}
