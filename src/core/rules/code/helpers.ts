/** Shared pieces for code rules: network descriptions, fact sets and evidence. */
import type { NetworkSlice, NonInteractiveSummary } from '../../correlate/types.ts';
import type { RuleContext } from '../context.ts';
import type { ModifierId } from '../scoring.ts';
import type { Finding } from '../types.ts';

export function recordNetwork(ctx: RuleContext, i: number): NonNullable<Finding['network']> {
  const r = ctx.records[i]!;
  const net = ctx.enrichment[i]!.network;
  return {
    ip: r.ip,
    asn: net.asn,
    name: net.name,
    class: ctx.netFacts(net).className,
    country: r.geo?.country ?? null,
  };
}

export function sliceNetwork(ctx: RuleContext, s: NetworkSlice): NonNullable<Finding['network']> {
  return {
    ip: s.ip,
    asn: s.asn,
    name: s.networkName,
    class: ctx.sliceFacts(s).className,
    country: s.country,
  };
}

/** "Amsterdam, NL" or "NL" or "an unknown location". */
export function slicePlace(s: Pick<NetworkSlice, 'city' | 'country'>): string {
  return [s.city, s.country].filter(Boolean).join(', ') || 'an unknown location';
}

/** Modifier facts for a non-interactive slice belonging to `summary`. */
export function sliceFactSet(
  ctx: RuleContext,
  summary: NonInteractiveSummary,
  s: NetworkSlice,
): Set<ModifierId> {
  const f = ctx.sliceFacts(s);
  const out = new Set<ModifierId>();
  if (f.hosting) out.add('hostingNetwork');
  if (f.tor) out.add('torExit');
  if (f.ztna) out.add('ztnaEgress');
  if (f.relay) out.add('privacyRelay');
  if (f.mobile) out.add('mobileNetwork');
  if (f.allowlisted) out.add('allowlisted');
  if (s.mfaByClaim > 0) out.add('mfaByClaim');
  if (s.unmanaged > 0) out.add('unmanagedDevice');
  if (ctx.isNewCountry(summary.user, s.country, s.first)) out.add('newCountry');
  return out;
}

export function union<T>(sets: Iterable<ReadonlySet<T>>): Set<T> {
  const out = new Set<T>();
  for (const s of sets) for (const v of s) out.add(v);
  return out;
}

export function timeBounds(times: Iterable<number | null>): {
  first: number | null;
  last: number | null;
} {
  let first: number | null = null;
  let last: number | null = null;
  for (const t of times) {
    if (t === null) continue;
    if (first === null || t < first) first = t;
    if (last === null || t > last) last = t;
  }
  return { first, last };
}

/** Split time-sorted indexes into runs where consecutive items are at most `gapMs` apart. */
export function clusters(
  idx: readonly number[],
  time: (i: number) => number | null,
  gapMs: number,
): number[][] {
  const out: number[][] = [];
  let cur: number[] = [];
  let prev: number | null = null;
  for (const i of idx) {
    const t = time(i);
    if (t === null) continue;
    if (prev !== null && t - prev > gapMs) {
      out.push(cur);
      cur = [];
    }
    cur.push(i);
    prev = t;
  }
  if (cur.length) out.push(cur);
  return out;
}
