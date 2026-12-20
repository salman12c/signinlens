/**
 * CSV writing with a guard against formula injection (CWE-1236): a cell that starts with
 * = + - @ tab or carriage return is prefixed with a single quote, so spreadsheet apps show it
 * as text instead of running it. Sign-in exports carry attacker-controlled text (user agents,
 * display names), so every string cell is guarded, not only "suspicious" columns.
 */
import type { Finding } from '../rules/types.ts';

const FORMULA_START = /^[=+\-@\t\r]/;

export type Cell = string | number | boolean | null | undefined;

export function csvCell(v: Cell): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : '';
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  const s = FORMULA_START.test(v) ? `'${v}` : v;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(header: readonly string[], rows: Iterable<readonly Cell[]>): string {
  const lines = [header.map(csvCell).join(',')];
  for (const row of rows) lines.push(row.map(csvCell).join(','));
  // CRLF per RFC 4180; a BOM so Excel reads UTF-8 correctly.
  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}

const iso = (t: number | null) => (t === null ? null : new Date(t).toISOString());

export const FINDINGS_CSV_HEADER = [
  'Finding ID',
  'Rule',
  'Title',
  'Severity',
  'Score',
  'Base severity',
  'Score modifiers',
  'Confidence',
  'User',
  'Users',
  'First (UTC)',
  'Last (UTC)',
  'Summary',
  'IP',
  'ASN',
  'Network',
  'Network type',
  'Country',
  'Sign-ins',
] as const;

export function findingsCsv(findings: readonly Finding[]): string {
  return toCsv(
    FINDINGS_CSV_HEADER,
    findings.map((f) => [
      f.id,
      f.ruleId,
      f.title,
      f.severity,
      f.score,
      f.baseSeverity,
      f.modifiers
        .map((m) => `${m.label} ${m.weight > 0 ? '+' : '-'}${Math.abs(m.weight)}`)
        .join('; '),
      f.confidence,
      f.user,
      f.users.join('; '),
      iso(f.first),
      iso(f.last),
      f.summary,
      f.network?.ip,
      f.network?.asn,
      f.network?.name,
      f.network?.class,
      f.network?.country,
      f.records.length,
    ]),
  );
}
