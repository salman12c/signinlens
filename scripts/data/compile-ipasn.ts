/**
 * IP → ASN from IPtoASN (iptoasn.com, ip2asn-combined.tsv.gz), public domain under PDDL v1.0.
 * Chosen over DB-IP Lite (CC BY 4.0) because PDDL needs no in-app attribution and the file
 * covers IPv4 and IPv6 together. MaxMind GeoLite2 is not used: its EULA requires a paid
 * licence to redistribute.
 *
 * Binary layout (little-endian), gzipped:
 *   "SILIPv1\0"            8-byte magic
 *   u32 n4, u32 n6
 *   n4 × u32               IPv4 range starts, delta-encoded
 *   n4 × u32               ASN for each range (0 = not routed)
 *   n6 × u32, n6 × u32     IPv6 range starts (top 64 bits as hi, lo words), delta-encoded as 64-bit
 *   n6 × u32               ASN for each range
 * Each range runs until the next start. IPv6 uses only the top 64 bits: nothing longer than a
 * /48 is globally routed, so the answer is the same and no BigInt is needed at runtime.
 */
import { download, gunzipSync, gzip, today, type DatasetMeta } from './lib.ts';

const URL = 'https://iptoasn.com/data/ip2asn-combined.tsv.gz';
export const IPASN_MAGIC = 'SILIPv1\0';

function v4ToInt(ip: string): number {
  const p = ip.split('.').map(Number);
  return ((p[0]! << 24) >>> 0) + (p[1]! << 16) + (p[2]! << 8) + p[3]!;
}

function v6Hi64(ip: string): bigint {
  const [head = '', tail = ''] = ip.split('::');
  const h = head ? head.split(':') : [];
  const t = tail ? tail.split(':') : [];
  const groups = ip.includes('::') ? [...h, ...Array(8 - h.length - t.length).fill('0'), ...t] : h;
  return groups.slice(0, 4).reduce((acc, g) => (acc << 16n) | BigInt(parseInt(g || '0', 16)), 0n);
}

interface Range<T> {
  start: T;
  end: T;
  asn: number;
}

/** Sort, clip overlaps, merge same-ASN neighbours and make gaps explicit (ASN 0). */
function normalise<T extends number | bigint>(
  ranges: Range<T>[],
  one: T,
  zero: T,
): { starts: T[]; asns: number[] } {
  ranges.sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
  const starts: T[] = [];
  const asns: number[] = [];
  let lastEnd: T | null = null;
  const add = (start: T, asn: number) => {
    if (asns.length && asns[asns.length - 1] === asn) return; // merge
    starts.push(start);
    asns.push(asn);
  };
  for (const r of ranges) {
    let start = r.start;
    if (lastEnd !== null && start <= lastEnd) start = ((lastEnd as bigint) + (one as bigint)) as T;
    if (start > r.end) continue;
    if (lastEnd === null) {
      if (start > zero) add(zero, 0);
    } else if (start > (lastEnd as bigint) + (one as bigint)) {
      add(((lastEnd as bigint) + (one as bigint)) as T, 0);
    }
    add(start, r.asn);
    lastEnd = r.end;
  }
  if (lastEnd !== null) add(((lastEnd as bigint) + (one as bigint)) as T, 0);
  return { starts, asns };
}

/** Encode an ip2asn TSV into the binary layout above (ungzipped) plus the AS name table. */
export function encodeIpAsn(tsv: string): {
  raw: Buffer;
  names: [number, string][];
  n4: number;
  n6: number;
} {
  const r4: Range<number>[] = [];
  const r6: Range<bigint>[] = [];
  const names = new Map<number, string>();
  for (const line of tsv.split('\n')) {
    const [start, end, asnText, , desc] = line.split('\t');
    if (!start || !end || asnText === undefined) continue;
    const asn = Number(asnText);
    if (asn > 0 && desc && !names.has(asn)) names.set(asn, desc.trim());
    if (start.includes(':')) r6.push({ start: v6Hi64(start), end: v6Hi64(end), asn });
    else r4.push({ start: v4ToInt(start), end: v4ToInt(end), asn });
  }
  // IPv4 arithmetic stays exact in doubles; reuse the bigint-safe normaliser via casts.
  const v4 = normalise(
    r4 as unknown as Range<bigint>[],
    1 as unknown as bigint,
    0 as unknown as bigint,
  ) as unknown as {
    starts: number[];
    asns: number[];
  };
  const v6 = normalise(r6, 1n, 0n);
  // The final "gap" entry after 255.255.255.255 overflows u32; drop it.
  if (v4.starts.at(-1)! > 0xffffffff) {
    v4.starts.pop();
    v4.asns.pop();
  }
  const MAX64 = (1n << 64n) - 1n;
  if (v6.starts.at(-1)! > MAX64) {
    v6.starts.pop();
    v6.asns.pop();
  }

  const n4 = v4.starts.length;
  const n6 = v6.starts.length;
  const buf = Buffer.alloc(8 + 8 + n4 * 8 + n6 * 12);
  let o = buf.write(IPASN_MAGIC, 0, 'latin1');
  o = buf.writeUInt32LE(n4, o);
  o = buf.writeUInt32LE(n6, o);
  let prev = 0;
  for (const s of v4.starts) {
    o = buf.writeUInt32LE(s - prev, o);
    prev = s;
  }
  for (const a of v4.asns) o = buf.writeUInt32LE(a, o);
  let prev6 = 0n;
  const deltas = v6.starts.map((s) => {
    const d = s - prev6;
    prev6 = s;
    return d;
  });
  for (const d of deltas) o = buf.writeUInt32LE(Number(d >> 32n), o);
  for (const d of deltas) o = buf.writeUInt32LE(Number(d & 0xffffffffn), o);
  for (const a of v6.asns) o = buf.writeUInt32LE(a, o);

  return { raw: buf, names: [...names.entries()].sort(([a], [b]) => a - b), n4, n6 };
}

export async function compileIpAsn() {
  const tsv = gunzipSync(await download(URL, 'ip2asn-combined.tsv.gz')).toString('utf8');
  const { raw: buf, names: sortedNames, n4, n6 } = encodeIpAsn(tsv);
  const common = {
    source: URL,
    licence: 'PDDL 1.0 (public domain)',
    licenceUrl: 'https://opendatacommons.org/licenses/pddl/1.0/',
    attribution:
      'IP to ASN data from iptoasn.com, Public Domain Dedication and License (PDDL) 1.0.',
    retrieved: today(),
    editions: ['full'] as const,
  };
  return {
    ipasn: {
      meta: {
        ...common,
        editions: ['full'],
        id: 'ipasn',
        title: 'IPtoASN IP-to-ASN ranges',
        counts: { ipv4Ranges: n4, ipv6Ranges: n6 },
      } as Omit<DatasetMeta, 'file' | 'sha256' | 'bytes'>,
      blob: gzip(buf),
    },
    names: {
      meta: {
        ...common,
        editions: ['full'],
        id: 'asn-names',
        title: 'IPtoASN AS names',
        counts: { asns: sortedNames.length },
      } as Omit<DatasetMeta, 'file' | 'sha256' | 'bytes'>,
      blob: gzip(sortedNames.map(([a, n]) => `${a}\t${n}`).join('\n')),
    },
  };
}
