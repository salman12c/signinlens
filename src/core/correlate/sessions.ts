/**
 * Group interactive sign-ins into sessions: by Session ID; failing that by Correlation ID;
 * failing that by the same user and IP with no more than 30 minutes between sign-ins.
 */
import type { Enrichment } from '../enrich/enricher.ts';
import type { SignInRecord } from '../parse/record.ts';
import type { InteractiveSession, SessionKeyKind } from './types.ts';
import { mfaState } from './mfa.ts';

export const SESSION_WINDOW_MS = 30 * 60_000;

export const userKey = (r: Pick<SignInRecord, 'upn' | 'userId'>): string =>
  r.upn ?? r.userId ?? '(unknown user)';

export function sessionKeyOf(r: SignInRecord): { key: string; kind: SessionKeyKind } | null {
  if (r.sessionId) return { key: `s:${r.sessionId}`, kind: 'session' };
  if (r.correlationId) return { key: `c:${r.correlationId}`, kind: 'correlation' };
  return null;
}

/**
 * @param records interactive records sorted by time
 * @param enrichment parallel to `records`
 * @param flags AuthDetails flags parallel to `records`
 * @returns sessions, and the session index of each record
 */
export function buildSessions(
  records: readonly SignInRecord[],
  enrichment: readonly Enrichment[],
  flags: readonly number[],
): { sessions: InteractiveSession[]; sessionOf: Int32Array } {
  const sessions: InteractiveSession[] = [];
  const byKey = new Map<string, number>();
  const sessionOf = new Int32Array(records.length).fill(-1);
  const windows = new Map<string, { last: number; n: number }>();
  let windowSeq = 0;
  const sets = new Map<
    number,
    {
      ips: Set<string>;
      asns: Set<number>;
      countries: Set<string>;
      apps: Set<string>;
      devices: Set<string>;
    }
  >();

  records.forEach((r, i) => {
    let k = sessionKeyOf(r);
    if (!k) {
      const wk = `${userKey(r)}|${r.ip ?? ''}`;
      const w = windows.get(wk);
      if (r.timestamp !== null && w && r.timestamp - w.last <= SESSION_WINDOW_MS) {
        w.last = r.timestamp;
      } else {
        windows.set(wk, { last: r.timestamp ?? Number.NEGATIVE_INFINITY, n: ++windowSeq });
      }
      k = { key: `w:${wk}|${windows.get(wk)!.n}`, kind: 'window' };
    }
    let index = byKey.get(k.key);
    if (index === undefined) {
      index = sessions.length;
      byKey.set(k.key, index);
      sessions.push({
        index,
        key: k.key,
        kind: k.kind,
        sessionId: r.sessionId,
        user: userKey(r),
        records: [],
        first: r.timestamp,
        last: r.timestamp,
        ips: [],
        asns: [],
        countries: [],
        apps: [],
        successes: 0,
        failures: 0,
        deviceIds: [],
        managedDevice: false,
        compliantDevice: false,
        mfaPerformed: false,
        mfaByClaim: false,
        mfaFailed: false,
      });
      sets.set(index, {
        ips: new Set(),
        asns: new Set(),
        countries: new Set(),
        apps: new Set(),
        devices: new Set(),
      });
    }
    const s = sessions[index]!;
    const set = sets.get(index)!;
    const e = enrichment[i]!;
    s.records.push(i);
    sessionOf[i] = index;
    if (r.timestamp !== null) {
      if (s.first === null || r.timestamp < s.first) s.first = r.timestamp;
      if (s.last === null || r.timestamp > s.last) s.last = r.timestamp;
    }
    if (r.ip) set.ips.add(r.ip);
    if (e.network.asn !== null) set.asns.add(e.network.asn);
    if (r.geo?.country) set.countries.add(r.geo.country);
    const app = e.app?.name ?? r.appName;
    if (app) set.apps.add(app);
    if (r.deviceId) set.devices.add(r.deviceId);
    if (r.status === 'success') s.successes++;
    else if (r.status === 'failure') s.failures++;
    if (r.managed) s.managedDevice = true;
    if (r.compliant) s.compliantDevice = true;
    const mfa = mfaState(r.mfaResult, flags[i] ?? 0);
    if (mfa.performed) s.mfaPerformed = true;
    if (mfa.byClaim) s.mfaByClaim = true;
    if (mfa.failed) s.mfaFailed = true;
  });

  for (const s of sessions) {
    const set = sets.get(s.index)!;
    s.ips = [...set.ips];
    s.asns = [...set.asns];
    s.countries = [...set.countries];
    s.apps = [...set.apps];
    s.deviceIds = [...set.devices];
  }
  return { sessions, sessionOf };
}
