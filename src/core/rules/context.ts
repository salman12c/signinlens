/**
 * Everything rules read: the loaded records, their enrichment, the correlation, baselines and
 * coverage, plus shared helpers (network facts, "new for this user", MFA state, names).
 */
import type { Correlation, NetworkSlice } from '../correlate/index.ts';
import { mfaState, type MfaState } from '../correlate/mfa.ts';
import { userKey } from '../correlate/sessions.ts';
import { ASN_CLASS_LABEL } from '../enrich/asn.ts';
import type { Enricher, Enrichment, NetworkInfo } from '../enrich/enricher.ts';
import type { LoadResult } from '../pipeline.ts';
import type { SignInRecord } from '../parse/record.ts';
import type { CoverageReport } from '../schema/coverage.ts';
import type { ModifierId } from './scoring.ts';

/** Successful sign-ins a user needs earlier in the data before anything counts as "new". */
export const MIN_HISTORY = 2;

export interface NetFacts {
  /** Hosting, VPN-provider or public-cloud network (ASN class or range pack). */
  hosting: boolean;
  tor: boolean;
  ztna: boolean;
  relay: boolean;
  mobile: boolean;
  allowlisted: boolean;
  /** Short description: "M247 (VPN provider)". */
  label: string;
  /** Network name alone, e.g. "M247" (or "AS9009"). */
  name: string;
  /** What kind of network, e.g. "VPN provider"; null when unclassified. */
  kind: string | null;
  /** Class name for display, e.g. "vpn-provider" or "tor-exit". */
  className: string | null;
}

export class RuleContext {
  readonly records: readonly SignInRecord[];
  readonly enrichment: readonly Enrichment[];
  private readonly successTimes = new Map<string, number[]>();
  private readonly timelines = new Map<string, number[]>();
  private readonly mfaCache: (MfaState | undefined)[] = [];

  constructor(
    readonly load: Pick<LoadResult, 'interactive' | 'authDetails' | 'coverage'>,
    readonly c: Correlation,
    readonly enricher: Enricher,
  ) {
    this.records = load.interactive;
    this.enrichment = c.enrichment;
    this.records.forEach((r, i) => {
      const u = userKey(r);
      const tl = this.timelines.get(u);
      if (tl) tl.push(i);
      else this.timelines.set(u, [i]);
      if (r.status === 'success' && r.timestamp !== null) {
        const s = this.successTimes.get(u);
        if (s) s.push(r.timestamp);
        else this.successTimes.set(u, [r.timestamp]);
      }
    });
  }

  get coverage(): CoverageReport {
    return this.load.coverage;
  }

  user(i: number): string {
    return userKey(this.records[i]!);
  }

  /** Interactive record indexes for a user, in time order. */
  timeline(user: string): readonly number[] {
    return this.timelines.get(user) ?? [];
  }

  users(): string[] {
    return [...this.timelines.keys()];
  }

  mfa(i: number): MfaState {
    return (this.mfaCache[i] ??= mfaState(this.records[i]!.mfaResult, this.c.authFlags[i] ?? 0));
  }

  /** Successful interactive sign-ins by this user strictly before `t`. */
  historyBefore(user: string, t: number): number {
    const times = this.successTimes.get(user);
    if (!times) return 0;
    let lo = 0;
    let hi = times.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (times[mid]! < t) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  /**
   * True when `country` first appears for this user at or after `t` (or never in successful
   * interactive sign-ins), and the user already had MIN_HISTORY successful sign-ins before `t`.
   */
  isNewCountry(user: string, country: string | null, t: number | null): boolean {
    if (!country || t === null) return false;
    if (this.historyBefore(user, t) < MIN_HISTORY) return false;
    const seen = this.c.baselines.get(user)?.countries[country];
    return !seen || seen.first >= t;
  }

  netFacts(net: NetworkInfo): NetFacts {
    const cls = net.classification?.class ?? null;
    const cats = new Set(net.ranges.map((r) => r.category));
    const tor = !!net.tor || cats.has('tor-exit');
    const hosting =
      cls === 'hosting' ||
      cls === 'vpn-provider' ||
      cls === 'cloud' ||
      cats.has('cloud') ||
      cats.has('hosting') ||
      cats.has('vpn-provider');
    const relay = cls === 'privacy-relay' || cats.has('privacy-relay');
    const className = tor ? 'tor-exit' : (cls ?? [...cats][0] ?? null);
    const kind = tor
      ? 'Tor exit'
      : cls
        ? ASN_CLASS_LABEL[cls]
        : cats.size
          ? [...cats][0]!.replace('-', ' ')
          : null;
    const name = net.name ?? (net.asn !== null ? `AS${net.asn}` : 'an unknown network');
    return {
      hosting,
      tor,
      ztna: cls === 'ztna-secure-web-gateway',
      relay,
      mobile: cls === 'mobile',
      allowlisted: !!net.allowlisted,
      // "M247 (VPN provider)", or "Datacamp (CDN77), VPN provider" when the name has brackets.
      label: kind ? (name.includes('(') ? `${name}, ${kind}` : `${name} (${kind})`) : name,
      name,
      kind,
      className,
    };
  }

  /** Network facts for a non-interactive slice (built from the slice's stored network fields). */
  sliceFacts(s: NetworkSlice): NetFacts {
    return this.netFacts(this.enricher.network(s.ip, s.asn));
  }

  /** Modifier facts common to most rules, for one interactive record. */
  recordFacts(i: number): Set<ModifierId> {
    const r = this.records[i]!;
    const e = this.enrichment[i]!;
    const f = this.netFacts(e.network);
    const out = new Set<ModifierId>();
    if (f.hosting) out.add('hostingNetwork');
    if (f.tor) out.add('torExit');
    if (f.ztna) out.add('ztnaEgress');
    if (f.relay) out.add('privacyRelay');
    if (f.mobile) out.add('mobileNetwork');
    if (f.allowlisted) out.add('allowlisted');
    if (r.managed !== true && r.compliant !== true) out.add('unmanagedDevice');
    if (e.app?.sensitive || e.resource?.sensitive) out.add('sensitiveApp');
    if (this.mfa(i).byClaim) out.add('mfaByClaim');
    if (this.isNewCountry(this.user(i), r.geo?.country ?? null, r.timestamp)) out.add('newCountry');
    return out;
  }

  appName(i: number): string {
    const r = this.records[i]!;
    const e = this.enrichment[i]!;
    return e.app?.name ?? r.appName ?? r.appId ?? 'an unknown app';
  }

  place(i: number): string {
    const g = this.records[i]!.geo;
    if (!g) return 'an unknown location';
    return [g.city, g.country].filter(Boolean).join(', ') || 'an unknown location';
  }
}
