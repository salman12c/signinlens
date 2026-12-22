/**
 * Where one person's sign-ins came from, for the travel map: locations with their networks, and
 * the order they were used in. Locations are what the IP address suggests, nothing more, and none
 * is singled out as the person's usual one.
 */
import type { Coords } from '../enrich/geo.ts';
import type { Redactor } from '../redact/redactor.ts';
import type { NetFacts, RuleContext } from '../rules/context.ts';

/** fixed: broadband, office or not known. ring: VPN, proxy, hosting and the like. */
export type LocationShape = 'fixed' | 'ring' | 'diamond';

export interface TravelLocation {
  id: number;
  /** "Amsterdam, NL", or the country alone. */
  place: string;
  country: string | null;
  lat: number;
  lon: number;
  /** The city isn't known, so the point is the middle of the country. */
  countryOnly: boolean;
  shape: LocationShape;
  /** Most used first. */
  networks: { name: string; asn: number | null; type: string | null }[];
  ips: string[];
  interactive: number;
  nonInteractive: number;
  failed: number;
  first: number | null;
  last: number | null;
}

export interface Travel {
  locations: TravelLocation[];
  /** The places in time order; a new stop starts when the place changes. */
  stops: { location: number; time: number }[];
  signIns: number;
  /** Sign-ins whose location the export doesn't give, or that can't be placed. */
  unplaced: number;
  first: number | null;
  last: number | null;
}

interface Event {
  city: string | null;
  country: string | null;
  coords: Coords | null;
  facts: NetFacts;
  asn: number | null;
  ip: string | null;
  first: number | null;
  last: number | null;
  interactive: number;
  nonInteractive: number;
  failed: number;
}

function shapeOf(f: NetFacts): LocationShape {
  if (f.hosting || f.tor || f.relay || f.ztna || f.className === 'microsoft') return 'ring';
  return f.mobile ? 'diamond' : 'fixed';
}

const min = (a: number | null, b: number | null) =>
  a === null ? b : b === null ? a : Math.min(a, b);
const max = (a: number | null, b: number | null) =>
  a === null ? b : b === null ? a : Math.max(a, b);

export function travelFor(ctx: RuleContext, user: string, redactor: Redactor | null): Travel {
  const events: Event[] = [];
  for (const i of ctx.timeline(user)) {
    const r = ctx.records[i]!;
    const e = ctx.enrichment[i]!;
    events.push({
      city: r.geo?.city ?? null,
      country: r.geo?.country ?? null,
      coords: e.coords,
      facts: ctx.netFacts(e.network),
      asn: e.network.asn,
      ip: r.ip,
      first: r.timestamp,
      last: r.timestamp,
      interactive: 1,
      nonInteractive: 0,
      failed: r.status === 'failure' ? 1 : 0,
    });
  }
  for (const s of ctx.c.nonInteractive) {
    if (s.user !== user) continue;
    for (const sl of s.slices) {
      events.push({
        city: sl.city,
        country: sl.country,
        coords: sl.coords,
        facts: ctx.sliceFacts(sl),
        asn: sl.asn,
        ip: sl.ip,
        first: sl.first,
        last: sl.last,
        interactive: 0,
        nonInteractive: sl.count,
        failed: sl.failures,
      });
    }
  }
  events.sort((a, b) => (a.first ?? Infinity) - (b.first ?? Infinity));

  const travel: Travel = {
    locations: [],
    stops: [],
    signIns: 0,
    unplaced: 0,
    first: null,
    last: null,
  };
  const byKey = new Map<string, TravelLocation>();
  const uses = new Map<object, number>();
  const ipUses = new Map<TravelLocation, Map<string, number>>();
  let at: string | null = null;
  for (const e of events) {
    const n = e.interactive + e.nonInteractive;
    travel.signIns += n;
    travel.first = min(travel.first, e.first);
    travel.last = max(travel.last, e.last);
    if (!e.coords) {
      travel.unplaced += n;
      continue;
    }
    const place = [e.city, e.country].filter(Boolean).join(', ') || e.coords.label;
    const shape = shapeOf(e.facts);
    const key = `${place}|${shape}`;
    let loc = byKey.get(key);
    if (!loc) {
      loc = {
        id: travel.locations.length,
        place,
        country: e.country,
        lat: e.coords.lat,
        lon: e.coords.lon,
        countryOnly: e.coords.precision === 'country',
        shape,
        networks: [],
        ips: [],
        interactive: 0,
        nonInteractive: 0,
        failed: 0,
        first: null,
        last: null,
      };
      byKey.set(key, loc);
      ipUses.set(loc, new Map());
      travel.locations.push(loc);
    }
    loc.interactive += e.interactive;
    loc.nonInteractive += e.nonInteractive;
    loc.failed += e.failed;
    loc.first = min(loc.first, e.first);
    loc.last = max(loc.last, e.last);
    let net = loc.networks.find((x) => x.asn === e.asn && x.name === e.facts.name);
    if (!net) {
      net = { name: e.facts.name, asn: e.asn, type: e.facts.kind };
      loc.networks.push(net);
    }
    uses.set(net, (uses.get(net) ?? 0) + n);
    if (e.ip) {
      const ips = ipUses.get(loc)!;
      ips.set(e.ip, (ips.get(e.ip) ?? 0) + n);
    }
    if (e.first !== null && place !== at) {
      travel.stops.push({ location: loc.id, time: e.first });
      at = place;
    }
  }
  for (const loc of travel.locations) {
    loc.networks.sort((a, b) => uses.get(b)! - uses.get(a)!);
    loc.ips = [...ipUses.get(loc)!]
      .sort((a, b) => b[1] - a[1])
      .map(([ip]) => (redactor ? redactor.ip(ip)! : ip));
  }
  return travel;
}
