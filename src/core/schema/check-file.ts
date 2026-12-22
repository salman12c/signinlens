/**
 * Quick format check when a file is added: reads the start of the file for its header row, never
 * the data, so it takes the same moment for a 1 MB and a 1 GB export.
 */
import { readHeaderRow } from '../parse/csv-stream.ts';
import type { Edition } from './edition.ts';
import { detectFileKind, signinKindFromFileName } from './columns.ts';
import type { Slot } from './coverage.ts';

export type FileCheck =
  | {
      ok: true;
      kind: 'signins' | 'authDetails' | 'rangePack';
      slot: Slot;
      /**
       * False when the file name doesn't say whether the export is interactive or
       * non-interactive. Both have the same columns, so nothing else in the header can tell.
       */
      named: boolean;
    }
  | {
      ok: false;
      /** One sentence on what the file is, or null when only its columns are known. */
      reason: string | null;
      /** The header row, as found. */
      columns: string[];
    };

const bad = (reason: string | null, columns: string[] = []): FileCheck => ({
  ok: false,
  reason,
  columns,
});

export async function checkFile(name: string, data: Blob, edition: Edition): Promise<FileCheck> {
  let headers: string[];
  try {
    headers = await readHeaderRow(data);
  } catch {
    return bad("The file couldn't be read.");
  }
  const columns = headers.map((h) => h.trim()).filter(Boolean);
  if (!columns.length) return bad('It has no header row.');
  if (columns[0]!.startsWith('# signinlens-range-pack')) {
    return edition === 'full'
      ? { ok: true, kind: 'rangePack', slot: 'interactive', named: true }
      : bad('Range packs are read by the full edition only.');
  }
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u0008\ufffd]/.test(columns.join(''))) return bad("It isn't a CSV file.");
  const kind = detectFileKind(headers);
  if (kind === 'servicePrincipal')
    return bad(
      'It is a service principal or managed identity export; only user sign-ins are read.',
      columns,
    );
  if (kind === 'unknown') return bad(null, columns);
  const slot = signinKindFromFileName(name);
  return { ok: true, kind, slot: slot ?? 'interactive', named: slot !== null };
}

/** "Columns found: Activity, Category, Initiated by and 4 more." */
export function columnsFound(columns: readonly string[], max = 6): string {
  const shown = columns.slice(0, max).map((c) => (c.length > 40 ? `${c.slice(0, 39)}…` : c));
  const more = columns.length - shown.length;
  return `Columns found: ${shown.join(', ')}${more ? ` and ${more} more` : ''}.`;
}
