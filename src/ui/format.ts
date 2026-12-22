/** Small display helpers for the UI. Times are always shown in UTC, as the export records them. */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad = (n: number) => String(n).padStart(2, '0');
const HOUR = 3_600_000;

export const num = (n: number) => n.toLocaleString('en-GB');
export const plural = (n: number, word: string) => `${num(n)} ${word}${n === 1 ? '' : 's'}`;

/** "23:45" */
export function clock(ms: number, seconds = false): string {
  const d = new Date(ms);
  const t = `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
  return seconds ? `${t}:${pad(d.getUTCSeconds())}` : t;
}

/** "3 Nov" */
export function day(ms: number): string {
  const d = new Date(ms);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

/** "3 Nov 23:45" */
export const dayTime = (ms: number, seconds = false) => `${day(ms)} ${clock(ms, seconds)}`;

/** "3 Nov 08:23–11:58", "3 Nov 23:45–00:06" just past midnight, else both dates in full. */
export function when(first: number | null, last: number | null): string {
  if (first === null) return 'Time unknown';
  if (last === null || clock(last) + day(last) === clock(first) + day(first)) return dayTime(first);
  if (day(first) === day(last) || last - first < HOUR) return `${dayTime(first)}–${clock(last)}`;
  return `${dayTime(first)} – ${dayTime(last)}`;
}

/** "1–7 Nov 2026", "30 Oct – 2 Nov 2026" */
export function dates(first: number | null, last: number | null): string {
  if (first === null || last === null) return 'dates unknown';
  const [a, b] = [new Date(first), new Date(last)];
  const [ya, yb] = [a.getUTCFullYear(), b.getUTCFullYear()];
  if (ya !== yb) return `${day(first)} ${ya} – ${day(last)} ${yb}`;
  if (day(first) === day(last)) return `${day(first)} ${ya}`;
  if (a.getUTCMonth() === b.getUTCMonth()) return `${a.getUTCDate()}–${day(last)} ${ya}`;
  return `${day(first)} – ${day(last)} ${ya}`;
}

export const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "Amsterdam, NL" → "Amsterdam, Netherlands" */
const names = new Intl.DisplayNames(['en-GB'], { type: 'region' });
export function placeName(place: string, country: string | null): string {
  if (!country || !place.endsWith(country)) return place;
  let name = country;
  try {
    name = names.of(country) ?? country;
  } catch {
    // Not a country code: shown as the export has it.
  }
  const city = place.slice(0, -country.length).replace(/, $/, '');
  return city && city !== name ? `${city}, ${name}` : name;
}

/** Saves text through a Blob URL. The URL is local to this page, so nothing is uploaded. */
export function saveText(filename: string, mime: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
