import { describe, expect, it } from 'vitest';
import { cidrContains, ipv4ToInt, ipv6Hi64, parseCidr } from './addr.ts';
import { Allowlist } from './allowlist.ts';

describe('addr', () => {
  it('converts addresses', () => {
    expect(ipv4ToInt('192.0.2.1')).toBe(0xc0000201);
    expect(ipv4ToInt('255.255.255.255')).toBe(0xffffffff);
    expect(ipv4ToInt('256.0.0.1')).toBeNull();
    expect(ipv6Hi64('2001:db8:1:2::10')).toEqual([0x20010db8, 0x00010002]);
  });
  it('matches CIDRs, including non-octet and IPv6 prefixes', () => {
    const c4 = parseCidr('192.0.2.192/27')!;
    expect(cidrContains(c4, '192.0.2.200')).toBe(true);
    expect(cidrContains(c4, '192.0.2.191')).toBe(false);
    expect(cidrContains(parseCidr('0.0.0.0/0')!, '8.8.8.8')).toBe(true);
    const c6 = parseCidr('2001:db8:100::/44')!;
    expect(cidrContains(c6, '2001:db8:10f::1')).toBe(true);
    expect(cidrContains(c6, '2001:db8:110::1')).toBe(false);
    expect(cidrContains(c6, '192.0.2.1')).toBe(false);
    expect(parseCidr('192.0.2.0/33')).toBeNull();
    expect(parseCidr('nonsense')).toBeNull();
  });
});

describe('allowlist', () => {
  const list = Allowlist.parse(
    '# Demo Corp egress\nAS62044\n13335, 192.0.2.192/27 ; 2001:db8:500::/48\n"198.51.100.7"\nnot an entry\n',
  );
  it('parses ASNs, CIDRs and single IPs, and reports bad lines', () => {
    expect([...list.asns]).toEqual([62044, 13335]);
    expect(list.cidrs.map((c) => c.text)).toEqual([
      '192.0.2.192/27',
      '2001:db8:500::/48',
      '198.51.100.7',
    ]);
    expect(list.rejected).toEqual([{ line: 5, text: 'not an entry' }]);
  });
  it('matches by ASN first, then by address', () => {
    expect(list.match('203.0.113.1', 62044)).toEqual({ entry: 'AS62044', kind: 'asn' });
    expect(list.match('192.0.2.200', 2856)).toEqual({ entry: '192.0.2.192/27', kind: 'cidr' });
    expect(list.match('2001:db8:500::9', null)).toEqual({
      entry: '2001:db8:500::/48',
      kind: 'cidr',
    });
    expect(list.match('203.0.113.1', 2856)).toBeNull();
  });
});
