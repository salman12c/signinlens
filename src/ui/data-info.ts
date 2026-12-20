/**
 * What this build's bundled data is and how old it is. The manifest is metadata only (names,
 * licences, dates, hashes); the datasets themselves stay in the worker.
 */
import manifest from 'virtual:sil-data/manifest';

export const datasets = manifest.datasets;

/** After this many days the network data is called out as possibly out of date. */
export const STALE_AFTER_DAYS = 30;

const DAY = 86_400_000;

/** Oldest retrieval date across the bundled datasets (YYYY-MM-DD), or null if none. */
export const dataDate: string | null = datasets.map((d) => d.retrieved).sort()[0] ?? null;

/** Whole days between the data date and `now` (the browser's clock). */
export function dataAgeDays(now: number = Date.now()): number | null {
  if (!dataDate) return null;
  const t = Date.parse(`${dataDate}T00:00:00Z`);
  return Number.isNaN(t) ? null : Math.floor((now - t) / DAY);
}
