/**
 * Full edition only. A "range pack" the user builds on their own machine with
 * `pnpm range-pack` (from AWS, Google Cloud, Azure, Apple iCloud Private Relay and Mullvad
 * public lists, which carry no redistribution licence and so aren't bundled) and loads into the
 * app. Held in memory only.
 *
 * Format: one range per line, tab-separated:  <cidr>\t<category>\t<label>
 * categories: cloud | privacy-relay | vpn-provider | tor-exit | hosting
 * A header comment "# signinlens-range-pack v1 <ISO date>" gives the pack's date.
 */
import { cidrContains, ipv4ToInt, ipv6Groups, parseCidr, type Cidr } from '../addr.ts';

export const RANGE_CATEGORIES = [
  'cloud',
  'privacy-relay',
  'vpn-provider',
  'tor-exit',
  'hosting',
] as const;
export type RangeCategory = (typeof RANGE_CATEGORIES)[number];

export interface RangeMatch {
  category: RangeCategory;
  label: string;
  cidr: string;
}

interface Entry {
  cidr: Cidr;
  category: RangeCategory;
  label: string;
}

/**
 * Lookups scan only ranges that could contain the address: IPv4 entries are bucketed by /16
 * and IPv6 by /32; ranges wider than a /8 (v4) or /24 (v6) go in a short list checked always.
 * Apple's Private Relay list alone has tens of thousands of prefixes, so this matters.
 */
export class RangePack {
  private readonly buckets = new Map<string, Entry[]>();
  private readonly wide: Entry[] = [];
  readonly rejected: { line: number; text: string }[] = [];
  date: string | null = null;
  count = 0;

  static parse(text: string): RangePack {
    const pack = new RangePack();
    text.split(/\r?\n/).forEach((raw, i) => {
      const header = /^#\s*signinlens-range-pack v1\s+(\S+)/.exec(raw);
      if (header) pack.date = header[1]!;
      const line = raw.replace(/#.*$/, '').trim();
      if (!line) return;
      const [cidrText = '', category = '', ...label] = line.split('\t');
      const cidr = parseCidr(cidrText);
      if (!cidr || !RANGE_CATEGORIES.includes(category as RangeCategory)) {
        pack.rejected.push({ line: i + 1, text: line.slice(0, 80) });
        return;
      }
      pack.add({
        cidr,
        category: category as RangeCategory,
        label: label.join('\t').trim() || category,
      });
    });
    return pack;
  }

  private push(key: string, e: Entry) {
    const list = this.buckets.get(key);
    if (list) list.push(e);
    else this.buckets.set(key, [e]);
  }

  private add(e: Entry) {
    this.count++;
    if (e.cidr.family === 4) {
      const prefix = Math.clz32(~e.cidr.mask);
      if (prefix < 8) return void this.wide.push(e);
      const top = e.cidr.base >>> 16;
      const span = prefix >= 16 ? 1 : 2 ** (16 - prefix);
      for (let k = 0; k < span; k++) this.push(`4:${top + k}`, e);
    } else {
      const { groups, prefix } = e.cidr;
      if (prefix < 24) return void this.wide.push(e);
      const top = groups[0]! * 65536 + groups[1]!;
      const span = prefix >= 32 ? 1 : 2 ** (32 - prefix);
      for (let k = 0; k < span; k++) this.push(`6:${top + k}`, e);
    }
  }

  private keyFor(ip: string): string | null {
    if (ip.includes(':')) {
      const g = ipv6Groups(ip);
      return g ? `6:${g[0]! * 65536 + g[1]!}` : null;
    }
    const n = ipv4ToInt(ip);
    return n === null ? null : `4:${n >>> 16}`;
  }

  match(ip: string | null): RangeMatch[] {
    if (!ip) return [];
    const key = this.keyFor(ip);
    const candidates = [...(key ? (this.buckets.get(key) ?? []) : []), ...this.wide];
    const seen = new Set<string>();
    const out: RangeMatch[] = [];
    for (const e of candidates) {
      if (!cidrContains(e.cidr, ip)) continue;
      const id = `${e.category}|${e.label}`;
      if (seen.has(id)) continue;
      seen.add(id);
      out.push({ category: e.category, label: e.label, cidr: e.cidr.text });
    }
    return out;
  }
}
