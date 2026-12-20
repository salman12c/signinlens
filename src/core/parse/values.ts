/**
 * Value parsers for Entra admin center CSV cells. Formats are documented in
 * docs/export-format.md. Every parser is total: bad input becomes null, never an exception,
 * because CSV files are untrusted input.
 */

/** Longest cell we keep. Real cells are well under this; longer ones are truncated. */
export const MAX_CELL_LENGTH = 4096;

export function clean(raw: string | undefined): string | null {
  if (raw === undefined) return null;
  let v = raw.trim();
  if (v === '') return null;
  if (v.length > MAX_CELL_LENGTH) v = `${v.slice(0, MAX_CELL_LENGTH)}…`;
  return v;
}

/**
 * ISO 8601 as exported ("2026-12-20T01:45:22Z"). A timestamp without a zone is read as UTC,
 * because the column is labelled "Date (UTC)". Anything else is rejected rather than guessed:
 * locale formats like 12/01/2026 are ambiguous.
 */
const ISO =
  /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(\.\d{1,9})?)?(Z|[+-]\d{2}:?\d{2})?$/;

export function parseTimestamp(raw: string | undefined): number | null {
  const v = clean(raw);
  if (!v) return null;
  const m = ISO.exec(v);
  if (!m) return null;
  const [, y, mo, d, h, mi, s = '00', frac = '', zone = 'Z'] = m;
  const ms = frac ? Math.round(Number(`0${frac}`) * 1000) : 0;
  const base = Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s), ms);
  // Date.UTC silently rolls invalid dates over (Feb 31 → Mar 3); reject those.
  const check = new Date(base);
  if (
    Number.isNaN(base) ||
    check.getUTCMonth() !== Number(mo) - 1 ||
    check.getUTCDate() !== Number(d) ||
    Number(h) > 23 ||
    Number(mi) > 59 ||
    Number(s) > 59
  ) {
    return null;
  }
  let t = base;
  if (zone !== 'Z') {
    const sign = zone[0] === '-' ? -1 : 1;
    const digits = zone.slice(1).replace(':', '');
    t -= sign * (Number(digits.slice(0, 2)) * 60 + Number(digits.slice(2))) * 60_000;
  }
  return t;
}

export function parseBool(raw: string | undefined): boolean | null {
  const v = clean(raw)?.toLowerCase();
  if (v === 'true' || v === 'yes' || v === '1') return true;
  if (v === 'false' || v === 'no' || v === '0') return false;
  return null;
}

export function parseIntCell(raw: string | undefined): number | null {
  const v = clean(raw);
  if (!v || !/^-?\d{1,15}$/.test(v)) return null;
  return Number(v);
}

/** "5607" as exported; "AS5607" tolerated. ASNs are 32-bit unsigned. */
export function parseAsn(raw: string | undefined): number | null {
  const v = clean(raw)?.replace(/^AS/i, '');
  if (!v || !/^\d{1,10}$/.test(v)) return null;
  const n = Number(v);
  return n > 0 && n <= 4294967295 ? n : null;
}

/** Lowercased GUID, or null if the cell is not GUID-shaped. */
export function parseGuid(raw: string | undefined): string | null {
  const v = clean(raw)
    ?.toLowerCase()
    .replace(/^\{|\}$/g, '');
  return v && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v) ? v : null;
}

/** Enum-like text. The export writes "none"/"None" for unused values; that becomes null. */
export function parseEnum(raw: string | undefined): string | null {
  const v = clean(raw);
  return v && v.toLowerCase() !== 'none' ? v : null;
}

const IPV4 = /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;

/** Canonical text form of an IPv4 or IPv6 address, or null if it isn't one. */
export function parseIp(raw: string | undefined): string | null {
  let v = clean(raw);
  if (!v) return null;
  v = v
    .replace(/^\[|\]$/g, '')
    .replace(/%.*$/, '')
    .toLowerCase();
  if (IPV4.test(v)) return v;
  return expandIpv6(v) ? compressIpv6(v) : null;
}

/** Eight 16-bit groups of an IPv6 address (handles :: and an embedded IPv4 tail), or null. */
export function expandIpv6(v: string): number[] | null {
  if (!/^[0-9a-f:.]+$/.test(v) || !v.includes(':')) return null;
  let tail: number[] = [];
  let head = v;
  const v4 = /(\d+\.\d+\.\d+\.\d+)$/.exec(v);
  if (v4) {
    if (!IPV4.test(v4[1]!)) return null;
    const o = v4[1]!.split('.').map(Number);
    tail = [(o[0]! << 8) | o[1]!, (o[2]! << 8) | o[3]!];
    head = v.slice(0, -v4[1]!.length);
    if (head.endsWith(':') && !head.endsWith('::')) head = head.slice(0, -1);
  }
  const parts = head.split('::');
  if (parts.length > 2) return null;
  const toGroups = (s: string) => (s === '' ? [] : s.split(':'));
  const left = toGroups(parts[0]!);
  const right = parts.length === 2 ? toGroups(parts[1]!) : [];
  if ([...left, ...right].some((g) => !/^[0-9a-f]{1,4}$/.test(g))) return null;
  const known = left.length + right.length + tail.length;
  if (parts.length === 1 ? known !== 8 : known > 7) return null;
  const zeros = new Array<number>(8 - known).fill(0);
  return [
    ...left.map((g) => parseInt(g, 16)),
    ...zeros,
    ...right.map((g) => parseInt(g, 16)),
    ...tail,
  ];
}

function compressIpv6(v: string): string {
  const groups = expandIpv6(v)!;
  // RFC 5952: compress the longest run of two or more zero groups.
  let best = -1;
  let bestLen = 1;
  for (let i = 0; i < 8;) {
    if (groups[i] !== 0) {
      i++;
      continue;
    }
    let j = i;
    while (j < 8 && groups[j] === 0) j++;
    if (j - i > bestLen) {
      best = i;
      bestLen = j - i;
    }
    i = j;
  }
  const hex = groups.map((g) => g.toString(16));
  if (best < 0) return hex.join(':');
  return `${hex.slice(0, best).join(':')}::${hex.slice(best + bestLen).join(':')}`;
}

export type SignInStatus = 'success' | 'failure' | 'interrupted' | 'unknown';

export function parseStatus(raw: string | undefined): SignInStatus {
  const v = clean(raw)?.toLowerCase();
  if (v === 'success') return 'success';
  if (v === 'failure') return 'failure';
  if (v === 'interrupted') return 'interrupted';
  return 'unknown';
}

export interface ParsedLocation {
  city: string | null;
  region: string | null;
  /** ISO 3166-1 alpha-2, uppercase. */
  country: string | null;
}

/** "London, Greater London, GB" → city, region, country. */
export function parseLocation(raw: string | null): ParsedLocation | null {
  if (!raw) return null;
  const parts = raw
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  if (!parts.length) return null;
  const last = parts[parts.length - 1]!;
  const country = /^[a-z]{2}$/i.test(last) ? last.toUpperCase() : null;
  const rest = country ? parts.slice(0, -1) : parts;
  return {
    city: rest[0] ?? null,
    region: rest.length > 1 ? rest.slice(1).join(', ') : null,
    country,
  };
}
