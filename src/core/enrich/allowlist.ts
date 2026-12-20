/**
 * The organisation's known egress (corporate VPN, Zscaler tenant IPs and so on), loaded by
 * the user and held in memory only. Matching sign-ins are downgraded, not hidden.
 *
 * Format: one entry per line, or comma/semicolon separated (so a one-column CSV works):
 *   AS62044 / 62044      an ASN
 *   192.0.2.0/24         a CIDR (IPv4 or IPv6)
 *   192.0.2.7            a single IP
 * "#" starts a comment. Anything else is reported back as unreadable.
 */
import { cidrContains, parseCidr, type Cidr } from './addr.ts';

export interface AllowlistMatch {
  entry: string;
  kind: 'asn' | 'cidr';
}

export class Allowlist {
  readonly asns = new Set<number>();
  readonly cidrs: Cidr[] = [];
  readonly rejected: { line: number; text: string }[] = [];

  static parse(text: string): Allowlist {
    const list = new Allowlist();
    text.split(/\r?\n/).forEach((raw, i) => {
      const line = raw.replace(/#.*$/, '').trim();
      if (!line) return;
      for (const token of line
        .split(/[,;\t]/)
        .map((t) => t.trim().replace(/^"|"$/g, ''))
        .filter(Boolean)) {
        const asn = /^(?:AS)?(\d{1,10})$/i.exec(token);
        if (asn && !token.includes('.')) {
          const n = Number(asn[1]);
          if (n > 0 && n <= 4294967295) {
            list.asns.add(n);
            continue;
          }
        }
        const cidr = parseCidr(token);
        if (cidr) list.cidrs.push(cidr);
        else list.rejected.push({ line: i + 1, text: token.slice(0, 80) });
      }
    });
    return list;
  }

  get size(): number {
    return this.asns.size + this.cidrs.length;
  }

  match(ip: string | null, asn: number | null): AllowlistMatch | null {
    if (asn !== null && this.asns.has(asn)) return { entry: `AS${asn}`, kind: 'asn' };
    if (ip) {
      const hit = this.cidrs.find((c) => cidrContains(c, ip));
      if (hit) return { entry: hit.text, kind: 'cidr' };
    }
    return null;
  }
}
