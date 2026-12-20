import { describe, expect, it } from 'vitest';
import {
  MAX_CELL_LENGTH,
  clean,
  parseAsn,
  parseBool,
  parseEnum,
  parseGuid,
  parseIp,
  parseLocation,
  parseStatus,
  parseTimestamp,
} from './values.ts';

describe('parseTimestamp', () => {
  it('reads the exported ISO format', () => {
    expect(parseTimestamp('2026-12-20T01:45:22Z')).toBe(Date.UTC(2026, 11, 20, 1, 45, 22));
  });
  it('treats a zone-less timestamp as UTC and honours offsets', () => {
    expect(parseTimestamp('2026-12-20 01:45:22')).toBe(Date.UTC(2026, 11, 20, 1, 45, 22));
    expect(parseTimestamp('2026-12-20T02:45:22+01:00')).toBe(Date.UTC(2026, 11, 20, 1, 45, 22));
    expect(parseTimestamp('2026-12-20T01:45:22.250Z')).toBe(Date.UTC(2026, 11, 20, 1, 45, 22, 250));
  });
  it('rejects ambiguous or invalid dates instead of guessing', () => {
    expect(parseTimestamp('12/01/2026 10:00')).toBeNull();
    expect(parseTimestamp('2026-02-31T00:00:00Z')).toBeNull();
    expect(parseTimestamp('2026-12-20T25:00:00Z')).toBeNull();
    expect(parseTimestamp('')).toBeNull();
    expect(parseTimestamp(undefined)).toBeNull();
  });
});

describe('scalar parsers', () => {
  it('booleans', () => {
    expect(parseBool('true')).toBe(true);
    expect(parseBool('FALSE')).toBe(false);
    expect(parseBool('Yes')).toBe(true);
    expect(parseBool('maybe')).toBeNull();
    expect(parseBool('')).toBeNull();
  });
  it('ASNs', () => {
    expect(parseAsn('5607')).toBe(5607);
    expect(parseAsn('AS2856')).toBe(2856);
    expect(parseAsn('0')).toBeNull();
    expect(parseAsn('4294967296')).toBeNull();
    expect(parseAsn('abc')).toBeNull();
  });
  it('GUIDs are lowercased and validated', () => {
    expect(parseGuid('C44B4083-3BB0-49C1-B47D-974E53CBDF3C')).toBe(
      'c44b4083-3bb0-49c1-b47d-974e53cbdf3c',
    );
    expect(parseGuid('{c44b4083-3bb0-49c1-b47d-974e53cbdf3c}')).toBe(
      'c44b4083-3bb0-49c1-b47d-974e53cbdf3c',
    );
    expect(parseGuid('not-a-guid')).toBeNull();
  });
  it('enum "none" becomes null', () => {
    expect(parseEnum('none')).toBeNull();
    expect(parseEnum('None')).toBeNull();
    expect(parseEnum('deviceCodeFlow')).toBe('deviceCodeFlow');
  });
  it('status', () => {
    expect(parseStatus('Success')).toBe('success');
    expect(parseStatus('Interrupted')).toBe('interrupted');
    expect(parseStatus('Failure')).toBe('failure');
    expect(parseStatus('weird')).toBe('unknown');
  });
  it('truncates absurdly long cells', () => {
    expect(clean('x'.repeat(MAX_CELL_LENGTH + 10))!.length).toBe(MAX_CELL_LENGTH + 1);
  });
});

describe('parseIp', () => {
  it('accepts IPv4 and canonicalises IPv6 (RFC 5952)', () => {
    expect(parseIp(' 192.0.2.10 ')).toBe('192.0.2.10');
    expect(parseIp('2001:DB8:0:0:0:0:0:1')).toBe('2001:db8::1');
    expect(parseIp('2001:db8:1:2:0:0:0:10')).toBe('2001:db8:1:2::10');
    expect(parseIp('[2001:db8::1]')).toBe('2001:db8::1');
    expect(parseIp('fe80::1%eth0')).toBe('fe80::1');
    expect(parseIp('::ffff:192.0.2.1')).toBe('::ffff:c000:201');
  });
  it('rejects junk', () => {
    expect(parseIp('256.1.1.1')).toBeNull();
    expect(parseIp('1:2:3:4:5:6:7:8:9')).toBeNull();
    expect(parseIp('2001:db8::1::2')).toBeNull();
    expect(parseIp('=HYPERLINK("x")')).toBeNull();
  });
});

describe('parseLocation', () => {
  it('splits the exported "City, Region, CC" form', () => {
    expect(parseLocation('London, Greater London, GB')).toEqual({
      city: 'London',
      region: 'Greater London',
      country: 'GB',
    });
    expect(parseLocation('Singapore, SG')).toEqual({
      city: 'Singapore',
      region: null,
      country: 'SG',
    });
    expect(parseLocation('GB')).toEqual({ city: null, region: null, country: 'GB' });
    expect(parseLocation(null)).toBeNull();
  });
});
