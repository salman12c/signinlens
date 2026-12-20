import { describe, expect, it } from 'vitest';
import { RangePack } from './rangepack.ts';

describe('RangePack', () => {
  const pack = RangePack.parse(
    [
      '# signinlens-range-pack v1 2026-12-20',
      '198.51.100.0/24\tvpn-provider\tMullvad',
      '198.51.100.64/26\tcloud\tAWS eu-west-2',
      '10.0.0.0/7\thosting\tWide range',
      '2001:db8:500::/48\tprivacy-relay\tApple iCloud Private Relay',
      'garbage line',
      '192.0.2.0/24\tnot-a-category\tx',
    ].join('\n'),
  );
  it('reads the header date and reports bad lines', () => {
    expect(pack.date).toBe('2026-12-20');
    expect(pack.count).toBe(4);
    expect(pack.rejected.map((r) => r.line)).toEqual([6, 7]);
  });
  it('returns every matching range', () => {
    expect(pack.match('198.51.100.70').map((m) => m.label)).toEqual(['Mullvad', 'AWS eu-west-2']);
    expect(pack.match('198.51.100.5').map((m) => m.label)).toEqual(['Mullvad']);
    expect(pack.match('11.200.0.1').map((m) => m.label)).toEqual(['Wide range']);
    expect(pack.match('2001:db8:500:1::1')[0]).toMatchObject({ category: 'privacy-relay' });
    expect(pack.match('203.0.113.1')).toEqual([]);
  });
});
