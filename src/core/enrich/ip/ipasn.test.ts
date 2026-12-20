import { describe, expect, it } from 'vitest';
import { encodeIpAsn } from '../../../../scripts/data/compile-ipasn.ts';
import { IpAsnTable } from './ipasn.ts';

const TSV = [
  '0.0.0.0\t0.255.255.255\t0\tNone\tNot routed',
  '1.0.0.0\t1.0.0.255\t13335\tUS\tCLOUDFLARENET - Cloudflare, Inc.',
  '1.0.1.0\t1.0.3.255\t0\tNone\tNot routed',
  '1.0.4.0\t1.0.5.255\t38803\tAU\tGTELECOM',
  '1.0.6.0\t1.0.7.255\t38803\tAU\tGTELECOM', // adjacent, same ASN: merged
  '9.9.9.0\t9.9.9.255\t19281\tUS\tQUAD9', // gap before it becomes "not routed"
  '255.255.255.0\t255.255.255.255\t64512\tZZ\tTOP',
  '2001:db8::\t2001:db8:ffff:ffff:ffff:ffff:ffff:ffff\t64496\tZZ\tDOC',
  '2a06:5906::\t2a06:5906:ffff:ffff:ffff:ffff:ffff:ffff\t5607\tGB\tSKY',
  '2a06:5907::\t2a06:5907:0:ffff:ffff:ffff:ffff:ffff\t5607\tGB\tSKY',
  'ffff::\tffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff\t64513\tZZ\tTOP6',
].join('\n');

describe('IpAsnTable', () => {
  const { raw, names, n4 } = encodeIpAsn(TSV);
  const table = IpAsnTable.fromBytes(raw);
  it('looks up IPv4 ranges, gaps and the top of the space', () => {
    expect(table.lookup('1.0.0.7')).toBe(13335);
    expect(table.lookup('1.0.2.1')).toBeNull();
    expect(table.lookup('1.0.7.255')).toBe(38803);
    expect(table.lookup('5.5.5.5')).toBeNull();
    expect(table.lookup('9.9.9.9')).toBe(19281);
    expect(table.lookup('9.9.10.0')).toBeNull();
    expect(table.lookup('255.255.255.255')).toBe(64512);
    expect(table.lookup('0.0.0.1')).toBeNull();
  });
  it('merges adjacent ranges with the same ASN', () => {
    // starts: 0.0.0.0(0), 1.0.0.0, 1.0.1.0(0), 1.0.4.0, 1.0.8.0(gap), 9.9.9.0, 9.9.10.0(gap), 255.255.255.0
    expect(n4).toBe(8);
  });
  it('looks up IPv6 on the top 64 bits, including 64-bit carries', () => {
    expect(table.lookup('2001:db8:1:2::10')).toBe(64496);
    expect(table.lookup('2a06:5906:1425:2000:3813:694a:8ffe:57f7')).toBe(5607);
    expect(table.lookup('2a06:5907::1')).toBe(5607);
    expect(table.lookup('2a06:5907:1::1')).toBeNull();
    expect(table.lookup('2c0f::1')).toBeNull();
    expect(table.lookup('ffff:ffff::1')).toBe(64513);
  });
  it('keeps AS names', () => {
    expect(new Map(names).get(13335)).toBe('CLOUDFLARENET - Cloudflare, Inc.');
  });
  it('rejects bad input', () => {
    expect(table.lookup('not-an-ip')).toBeNull();
    expect(() => IpAsnTable.fromBytes(new Uint8Array(16))).toThrow(/magic/);
  });
});
