/**
 * Streams non-interactive sign-ins into bounded per-session summaries (see types.ts).
 *
 * Grouping key, in order: the row's Session ID; a token identifier that also appears on an
 * interactive sign-in; otherwise the user alone. Memory stays bounded however large the export:
 * per summary at most MAX_SLICES networks, per network a few evidence rows and capped app lists,
 * and at most MAX_SUMMARIES keyed summaries (later ones fold into the user's summary).
 */
import type { Enricher } from '../enrich/enricher.ts';
import type { RecordSink } from '../pipeline.ts';
import type { SignInRecord } from '../parse/record.ts';
import { AUTH } from '../parse/auth-flags.ts';
import { mfaState } from './mfa.ts';
import { userKey } from './sessions.ts';
import type { EvidenceRow, JoinKind, NetworkSlice, NonInteractiveSummary } from './types.ts';

export const LIMITS = {
  MAX_SUMMARIES: 250_000,
  MAX_SLICES: 64,
  MAX_DISTINCT_APPS: 25,
  MAX_DEVICE_IDS: 5,
  EVIDENCE_FIRST: 2,
};

interface Acc {
  summary: NonInteractiveSummary;
  slices: Map<string, NetworkSlice>;
  /** Most recent record per slice (converted to evidence once, in summaries()). */
  latest: Map<string, SignInRecord>;
}

function bump(map: Record<string, number>, key: string | null, cap: number) {
  if (!key) return;
  if (key in map) map[key]!++;
  else if (Object.keys(map).length < cap) map[key] = 1;
  else map['(other)'] = (map['(other)'] ?? 0) + 1;
}

function evidence(r: SignInRecord): EvidenceRow {
  return {
    timestamp: r.timestamp,
    requestId: r.requestId,
    ip: r.ip,
    asn: r.asn,
    location: r.location,
    appName: r.appName,
    resourceName: r.resourceName,
    userAgent: r.userAgent,
    status: r.status,
    errorCode: r.errorCode,
    mfaResult: r.mfaResult,
    deviceId: r.deviceId,
    compliant: r.compliant,
    managed: r.managed,
    uniqueTokenId: r.uniqueTokenId,
    fileIndex: r.fileIndex,
    row: r.row,
  };
}

export class SessionAggregator implements RecordSink {
  private readonly accs = new Map<string, Acc>();
  private interactiveTokens = new Set<string>();
  count = 0;
  users = new Set<string>();
  first: number | null = null;
  last: number | null = null;
  /** Rows folded into a user summary because MAX_SUMMARIES was reached. */
  overflowed = 0;
  // Exports repeat a handful of user agents and MFA texts across every row: match each once.
  private readonly toolingByUa = new Map<string, string | null>();
  private readonly claimByText = new Map<string, boolean>();

  private toolingLabel(ua: string | null): string | null {
    if (!ua) return null;
    let label = this.toolingByUa.get(ua);
    if (label === undefined) {
      label = this.enricher.tooling(ua)?.label ?? null;
      if (this.toolingByUa.size < 10_000) this.toolingByUa.set(ua, label);
    }
    return label;
  }

  private byClaim(mfaResult: string | null, authFlags: number): boolean {
    if (authFlags & AUTH.PREVIOUSLY_SATISFIED) return true;
    if (!mfaResult) return false;
    let claim = this.claimByText.get(mfaResult);
    if (claim === undefined) {
      claim = mfaState(mfaResult, 0).byClaim;
      if (this.claimByText.size < 1_000) this.claimByText.set(mfaResult, claim);
    }
    return claim;
  }

  constructor(private readonly enricher: Enricher) {}

  beforeNonInteractive(interactive: readonly SignInRecord[]): void {
    this.interactiveTokens = new Set(
      interactive.map((r) => r.uniqueTokenId).filter((t): t is string => !!t),
    );
  }

  add(r: SignInRecord, authFlags: number): void {
    this.count++;
    const user = userKey(r);
    this.users.add(user);
    if (r.timestamp !== null) {
      if (this.first === null || r.timestamp < this.first) this.first = r.timestamp;
      if (this.last === null || r.timestamp > this.last) this.last = r.timestamp;
    }

    let key: string;
    let join: JoinKind;
    if (r.sessionId) {
      key = `s:${r.sessionId}`;
      join = 'session';
    } else if (r.uniqueTokenId && this.interactiveTokens.has(r.uniqueTokenId)) {
      key = `t:${r.uniqueTokenId}`;
      join = 'token';
    } else {
      key = `u:${user}`;
      join = 'user';
    }
    let acc = this.accs.get(key);
    if (!acc && join !== 'user' && this.accs.size >= LIMITS.MAX_SUMMARIES) {
      this.overflowed++;
      key = `u:${user}`;
      join = 'user';
      acc = this.accs.get(key);
    }
    if (!acc) {
      acc = {
        summary: {
          index: -1,
          key,
          join,
          sessionId: join === 'session' ? r.sessionId : null,
          user,
          count: 0,
          first: null,
          last: null,
          slices: [],
          droppedSlices: 0,
          interactiveSession: null,
        },
        slices: new Map(),
        latest: new Map(),
      };
      this.accs.set(key, acc);
    }
    const s = acc.summary;
    s.count++;
    if (r.timestamp !== null) {
      if (s.first === null || r.timestamp < s.first) s.first = r.timestamp;
      if (s.last === null || r.timestamp > s.last) s.last = r.timestamp;
    }

    const net = this.enricher.network(r.ip, r.asn);
    const sliceKey = `${r.ip ?? ''}|${net.asn ?? ''}`;
    let slice = acc.slices.get(sliceKey);
    if (!slice) {
      if (acc.slices.size >= LIMITS.MAX_SLICES) {
        s.droppedSlices++;
        return;
      }
      slice = {
        ip: r.ip,
        asn: net.asn,
        asnSource: net.asnSource,
        networkName: net.name,
        networkClass: net.classification?.class ?? null,
        country: r.geo?.country ?? null,
        city: r.geo?.city ?? null,
        coords: this.enricher.locate(r.geo),
        tor: !!net.tor,
        allowlisted: net.allowlisted?.entry ?? null,
        ranges: net.ranges.map((m) => m.label),
        first: r.timestamp,
        last: r.timestamp,
        count: 0,
        successes: 0,
        failures: 0,
        apps: {},
        resources: {},
        tooling: {},
        sensitiveApps: {},
        mfaByClaim: 0,
        unmanaged: 0,
        deviceIds: [],
        evidence: [],
        divergence: null,
      };
      acc.slices.set(sliceKey, slice);
    }
    slice.count++;
    if (r.timestamp !== null) {
      if (slice.first === null || r.timestamp < slice.first) slice.first = r.timestamp;
      if (slice.last === null || r.timestamp > slice.last) slice.last = r.timestamp;
    }
    if (r.status === 'success') slice.successes++;
    else if (r.status === 'failure') slice.failures++;
    bump(slice.apps, r.appName, LIMITS.MAX_DISTINCT_APPS);
    bump(slice.resources, r.resourceName, LIMITS.MAX_DISTINCT_APPS);
    const appInfo = this.enricher.app(r.appId);
    if (appInfo?.sensitive) bump(slice.sensitiveApps, appInfo.name, LIMITS.MAX_DISTINCT_APPS);
    const tool = this.toolingLabel(r.userAgent);
    if (tool) bump(slice.tooling, tool, LIMITS.MAX_DISTINCT_APPS);
    if (this.byClaim(r.mfaResult, authFlags)) slice.mfaByClaim++;
    if (!r.deviceId && r.managed !== true && r.compliant !== true) slice.unmanaged++;
    if (
      r.deviceId &&
      !slice.deviceIds.includes(r.deviceId) &&
      slice.deviceIds.length < LIMITS.MAX_DEVICE_IDS
    ) {
      slice.deviceIds.push(r.deviceId);
    }
    // Evidence: the first rows seen from this network, plus the most recent one.
    if (slice.evidence.length < LIMITS.EVIDENCE_FIRST) slice.evidence.push(evidence(r));
    else {
      const latest = acc.latest.get(sliceKey);
      if (!latest || (r.timestamp ?? 0) >= (latest.timestamp ?? 0)) acc.latest.set(sliceKey, r);
    }
  }

  /** Finalise into plain summaries (call once, after loading). */
  summaries(): NonInteractiveSummary[] {
    const out: NonInteractiveSummary[] = [];
    for (const acc of this.accs.values()) {
      const s = acc.summary;
      s.slices = [...acc.slices.entries()].map(([k, slice]) => {
        const latest = acc.latest.get(k);
        if (latest) slice.evidence.push(evidence(latest));
        slice.evidence.sort((a, b) => (a.timestamp ?? 0) - (b.timestamp ?? 0));
        return slice;
      });
      s.slices.sort((a, b) => (a.first ?? 0) - (b.first ?? 0));
      s.index = out.length;
      out.push(s);
    }
    return out;
  }

  get summaryCount(): number {
    return this.accs.size;
  }
}
