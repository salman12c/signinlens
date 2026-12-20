/**
 * Per-user baselines within the loaded dataset, from successful interactive sign-ins: which
 * countries, networks, devices, operating systems and apps are normal for each person, when each
 * was first seen, and at what hours (UTC) they usually sign in. Rules use "first seen" to spot
 * something new for a user who already has history (SIL-013).
 */
import type { Enrichment } from '../enrich/enricher.ts';
import type { SignInRecord } from '../parse/record.ts';
import { userKey } from './sessions.ts';
import type { UserBaseline, ValueStat } from './types.ts';

function note(map: Record<string, ValueStat>, key: string | number | null | undefined, t: number) {
  if (key === null || key === undefined || key === '') return;
  const k = String(key);
  const v = map[k];
  if (v) {
    v.count++;
    if (t < v.first) v.first = t;
  } else map[k] = { count: 1, first: t };
}

export function buildBaselines(
  records: readonly SignInRecord[],
  enrichment: readonly Enrichment[],
): Map<string, UserBaseline> {
  const out = new Map<string, UserBaseline>();
  records.forEach((r, i) => {
    const user = userKey(r);
    let b = out.get(user);
    if (!b) {
      b = {
        user,
        displayName: r.displayName,
        signIns: 0,
        successes: 0,
        first: null,
        last: null,
        countries: {},
        asns: {},
        deviceIds: {},
        os: {},
        apps: {},
        networkClasses: {},
        hoursUtc: new Array<number>(24).fill(0),
      };
      out.set(user, b);
    }
    b.signIns++;
    if (r.status !== 'success' || r.timestamp === null) return;
    const t = r.timestamp;
    const e = enrichment[i]!;
    b.successes++;
    if (b.first === null || t < b.first) b.first = t;
    if (b.last === null || t > b.last) b.last = t;
    note(b.countries, r.geo?.country, t);
    note(b.asns, e.network.asn, t);
    note(b.deviceIds, r.deviceId, t);
    note(b.os, r.os, t);
    note(b.apps, e.app?.name ?? r.appName, t);
    const cls = e.network.classification?.class ?? 'unclassified';
    b.networkClasses[cls] = (b.networkClasses[cls] ?? 0) + 1;
    b.hoursUtc[new Date(t).getUTCHours()]!++;
  });
  return out;
}
