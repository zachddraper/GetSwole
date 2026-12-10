/** Local-date helpers. Dates are stored as YYYY-MM-DD in the device's local time. */

export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const WEEKDAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function pad(n: number) {
  return n < 10 ? `0${n}` : String(n);
}

export function toLocalDate(d: Date = new Date()): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function parseLocalDate(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, (m ?? 1) - 1, d ?? 1);
}

/** Sunday-based start of the week containing the date, as a local Date at midnight. */
export function startOfWeek(d: Date): Date {
  const r = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  r.setDate(r.getDate() - r.getDay());
  return r;
}

/** Whole weeks between the weeks containing a and b (b - a). DST-safe via rounding. */
export function weeksBetween(a: Date, b: Date): number {
  const ms = startOfWeek(b).getTime() - startOfWeek(a).getTime();
  return Math.round(ms / (7 * 24 * 3600 * 1000));
}

export function formatDate(s: string): string {
  const d = parseLocalDate(s);
  return d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
}

export function formatDuration(startIso: string, endIso: string | null): string {
  if (!endIso) return '';
  const mins = Math.max(0, Math.round((Date.parse(endIso) - Date.parse(startIso)) / 60000));
  if (mins < 60) return `${mins} min`;
  return `${Math.floor(mins / 60)} h ${mins % 60} min`;
}

export function formatSeconds(total: number): string {
  const s = Math.max(0, Math.round(total));
  const m = Math.floor(s / 60);
  return `${m}:${pad(s % 60)}`;
}
