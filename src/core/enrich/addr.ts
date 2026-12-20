/**
 * Numeric IP helpers shared by the allowlist (both editions) and the IP datasets (full).
 * IPv4 → one u32. IPv6 → eight 16-bit groups, or its top 64 bits as two u32 words.
 */
import { expandIpv6 } from '../parse/values.ts';

const IPV4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;

export function ipv4ToInt(ip: string): number | null {
  const m = IPV4.exec(ip);
  if (!m) return null;
  const o = m.slice(1).map(Number);
  if (o.some((x) => x > 255)) return null;
  return ((o[0]! << 24) >>> 0) + (o[1]! << 16) + (o[2]! << 8) + o[3]!;
}

export function ipv6Groups(ip: string): number[] | null {
  return ip.includes(':') ? expandIpv6(ip.toLowerCase()) : null;
}

/** Top 64 bits of an IPv6 address as [hi, lo] unsigned 32-bit words. */
export function ipv6Hi64(ip: string): [number, number] | null {
  const g = ipv6Groups(ip);
  if (!g) return null;
  return [((g[0]! << 16) | g[1]!) >>> 0, ((g[2]! << 16) | g[3]!) >>> 0];
}

export type Cidr =
  | { family: 4; base: number; mask: number; text: string }
  | { family: 6; groups: number[]; prefix: number; text: string };

export function parseCidr(text: string): Cidr | null {
  const t = text.trim().toLowerCase();
  const [addr = '', bitsText] = t.split('/');
  if (addr.includes('.') && !addr.includes(':')) {
    const base = ipv4ToInt(addr);
    const bits = bitsText === undefined ? 32 : Number(bitsText);
    if (base === null || !Number.isInteger(bits) || bits < 0 || bits > 32) return null;
    const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0;
    return { family: 4, base: (base & mask) >>> 0, mask, text: t };
  }
  const groups = ipv6Groups(addr);
  const prefix = bitsText === undefined ? 128 : Number(bitsText);
  if (!groups || !Number.isInteger(prefix) || prefix < 0 || prefix > 128) return null;
  return { family: 6, groups, prefix, text: t };
}

export function cidrContains(cidr: Cidr, ip: string): boolean {
  if (cidr.family === 4) {
    const n = ipv4ToInt(ip);
    return n !== null && (n & cidr.mask) >>> 0 === cidr.base;
  }
  const g = ipv6Groups(ip);
  if (!g) return false;
  let bits = cidr.prefix;
  for (let i = 0; i < 8 && bits > 0; i++, bits -= 16) {
    const take = Math.min(16, bits);
    const mask = take === 16 ? 0xffff : (0xffff << (16 - take)) & 0xffff;
    if ((g[i]! & mask) !== (cidr.groups[i]! & mask)) return false;
  }
  return true;
}
