/** Small display helpers for the UI. Times are always shown in UTC, as the export records them. */

const pad = (n: number) => String(n).padStart(2, '0');

/** "2026-11-03 07:12 UTC" style, without the zone (column headers say UTC). */
export function utc(ms: number | null, seconds = false): string {
  if (ms === null) return '—';
  const d = new Date(ms);
  const base = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
  return seconds ? `${base}:${pad(d.getUTCSeconds())}` : base;
}

export function utcRange(a: number | null, b: number | null): string {
  if (a === null) return '—';
  if (b === null || b === a) return `${utc(a)} UTC`;
  const sameDay = new Date(a).toISOString().slice(0, 10) === new Date(b).toISOString().slice(0, 10);
  return `${utc(a)} – ${sameDay ? utc(b).slice(11) : utc(b)} UTC`;
}

export function label(s: string | null): string {
  return s ? s.replace(/-/g, ' ') : '—';
}

/**
 * Saves text through a Blob URL. The URL is local to this page, so nothing is uploaded.
 */
export function saveText(filename: string, mime: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
