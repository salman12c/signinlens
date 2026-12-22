import { beforeAll, describe, expect, it } from 'vitest';
import { Redactor } from '../redact/redactor.ts';
import { RuleContext } from '../rules/context.ts';
import { analyseFixtures, manifest } from '../rules/fixture-analysis.ts';
import { travelFor } from './travel.ts';

describe('travel map data', () => {
  let ctx: RuleContext;
  let redactor: Redactor;
  beforeAll(async () => {
    const a = await analyseFixtures();
    ctx = new RuleContext(a.load, a.correlation, a.enricher);
    redactor = Redactor.fromDataset(a.load.interactive, a.correlation);
  });
  const of = (scenario: string, r: Redactor | null = null) =>
    travelFor(ctx, manifest.scenarios[scenario]!.users[0]!, r);

  it('places the trip in time order, one stop per change of place', () => {
    const t = of('impossibleTravel');
    expect(t.stops.length).toBeGreaterThanOrEqual(2);
    for (let i = 1; i < t.stops.length; i++) {
      expect(t.stops[i]!.time).toBeGreaterThanOrEqual(t.stops[i - 1]!.time);
      expect(t.locations[t.stops[i]!.location]!.place).not.toBe(
        t.locations[t.stops[i - 1]!.location]!.place,
      );
    }
  });

  it('counts every sign-in once and shows VPN networks as a ring', () => {
    const t = of('tokenReplay');
    const placed = t.locations.reduce((n, l) => n + l.interactive + l.nonInteractive, 0);
    expect(placed + t.unplaced).toBe(t.signIns);
    const ams = t.locations.find((l) => l.country === 'NL')!;
    expect(ams.shape).toBe('ring');
    expect(ams.nonInteractive).toBeGreaterThan(0);
    expect(ams.networks[0]).toMatchObject({ asn: 9009 });
    expect(t.locations.find((l) => l.country === 'GB')!.shape).toBe('fixed');
  });

  it('gives pseudonyms instead of addresses when redacted, and nothing else changes', () => {
    const plain = of('tokenReplay');
    const hidden = of('tokenReplay', redactor);
    expect(hidden.locations.flatMap((l) => l.ips).every((ip) => /^ip-\d+$/.test(ip))).toBe(true);
    const strip = (t: typeof plain) => t.locations.map((l) => ({ ...l, ips: l.ips.length }));
    expect(strip(hidden)).toEqual(strip(plain));
    expect(hidden.stops).toEqual(plain.stops);
  });

  it('has no locations for someone with no sign-ins', () => {
    expect(travelFor(ctx, 'nobody@x.example', null)).toMatchObject({ locations: [], stops: [] });
  });
});
