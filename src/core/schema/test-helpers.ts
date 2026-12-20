import { readFileSync } from 'node:fs';
import Papa from 'papaparse';

/** Read the header row of a CSV file the way the app will (BOM tolerated). Test-only. */
export function readHeaders(path: string): string[] {
  const text = readFileSync(path, 'utf8');
  const parsed = Papa.parse<string[]>(text, { preview: 1 });
  return (parsed.data[0] ?? []).map((h, i) => (i === 0 ? h.replace(/^\uFEFF/, '') : h));
}
