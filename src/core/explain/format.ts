/** Deterministic text helpers for explanations: UTC times, durations, plurals, lists. */
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad = (n: number) => String(n).padStart(2, '0');

/** "3 Nov 2026 03:12 UTC" */
export function fmtTime(t: number | null): string {
  if (t === null) return 'an unknown time';
  const d = new Date(t);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())} UTC`;
}

/**
 * "4 Nov 2026 02:32 to 03:11 UTC" on one day, else "5 Nov 2026 23:40 UTC to 6 Nov 2026 00:01 UTC";
 * a single instant when both are equal.
 */
export function fmtRange(first: number | null, last: number | null): string {
  if (first === null || last === null || first === last) return fmtTime(first ?? last);
  const a = new Date(first);
  const b = new Date(last);
  const sameDay =
    a.getUTCFullYear() === b.getUTCFullYear() &&
    a.getUTCMonth() === b.getUTCMonth() &&
    a.getUTCDate() === b.getUTCDate();
  return sameDay
    ? `${fmtTime(first).replace(' UTC', '')} to ${fmtClock(last)}`
    : `${fmtTime(first)} to ${fmtTime(last)}`;
}

/** "03:12 UTC" */
export function fmtClock(t: number | null): string {
  if (t === null) return 'an unknown time';
  const d = new Date(t);
  return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())} UTC`;
}

/** "40 minutes", "2 hours 5 minutes", "3 days" */
export function fmtDuration(ms: number): string {
  const minutes = Math.round(ms / 60_000);
  if (minutes < 1) return 'under a minute';
  if (minutes < 60) return plural(minutes, 'minute');
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours < 48)
    return rest ? `${plural(hours, 'hour')} ${plural(rest, 'minute')}` : plural(hours, 'hour');
  return plural(Math.round(hours / 24), 'day');
}

export function plural(n: number, word: string, many = `${word}s`): string {
  return `${n.toLocaleString('en-GB')} ${n === 1 ? word : many}`;
}

/** "a, b and c" (at most `max` items, then "and N more"). */
export function list(items: readonly string[], max = 4): string {
  if (items.length === 0) return '';
  const shown = items.slice(0, max);
  const extra = items.length - shown.length;
  if (extra > 0) return `${shown.join(', ')} and ${plural(extra, 'other')}`;
  if (shown.length === 1) return shown[0]!;
  return `${shown.slice(0, -1).join(', ')} and ${shown.at(-1)}`;
}

export const km = (n: number) => `${Math.round(n).toLocaleString('en-GB')} km`;
