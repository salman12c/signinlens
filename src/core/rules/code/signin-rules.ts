/**
 * Code rules over interactive sign-ins: SIL-001 (error codes), SIL-007 (network class),
 * SIL-008 (impossible travel), SIL-013 (first seen for the user).
 */
import { haversineKm } from '../../enrich/geo.ts';
import {
  fmtClock,
  fmtDuration,
  fmtRange,
  fmtTime,
  km,
  list,
  plural,
} from '../../explain/format.ts';
import type { RuleContext } from '../context.ts';
import { MIN_HISTORY } from '../context.ts';
import type { CodeRule, FindingDraft } from '../engine.ts';
import type { ModifierId } from '../scoring.ts';
import { recordNetwork, timeBounds, union } from './helpers.ts';

/** SIL-001: one finding per error code and IP, explained from Microsoft's reference. */
export const errorCodes: CodeRule = {
  id: 'SIL-001',
  run(ctx, _meta, emit) {
    const groups = new Map<string, number[]>();
    ctx.records.forEach((r, i) => {
      if (r.status === 'success' || r.errorCode === null || r.errorCode === 0) return;
      const key = `${r.errorCode}|${r.ip ?? ''}`;
      const g = groups.get(key);
      if (g) g.push(i);
      else groups.set(key, [i]);
    });
    for (const [key, idx] of groups) {
      const r0 = ctx.records[idx[0]!]!;
      const info = ctx.enrichment[idx[0]!]!.error;
      const code = r0.errorCode!;
      const users = [...new Set(idx.map((i) => ctx.user(i)))];
      const { first, last } = timeBounds(idx.map((i) => ctx.records[i]!.timestamp));
      const net = ctx.netFacts(ctx.enrichment[idx[0]!]!.network);
      const who = users.length === 1 ? users[0]! : plural(users.length, 'user');
      const meaning = info?.plain ?? info?.microsoft ?? null;
      const count = idx.length === 1 ? 'once' : plural(idx.length, 'time');
      const times =
        idx.length === 1 ? `at ${fmtTime(first)}` : `${count}, ${fmtRange(first, last)}`;
      const parts: string[] = [];
      if (info?.microsoft) parts.push(`Microsoft's reference says: "${info.microsoft}"`);
      if (info?.plain && info.plain !== info.microsoft) parts.push(`In plain terms: ${info.plain}`);
      if (!info?.documented) {
        parts.push(
          `Code ${code} isn't in Microsoft's public error reference, so SignInLens can't explain it.` +
            (r0.failureReason
              ? ` The export's own failure reason reads: "${r0.failureReason}".`
              : ''),
        );
      }
      if (info?.expected)
        parts.push(
          'This code is a routine interruption in normal sign-ins, not a failure on its own.',
        );
      if (info?.next) parts.push(`Next step: ${info.next}`);
      emit({
        key,
        user: users.length === 1 ? users[0]! : null,
        users,
        records: idx,
        facts: new Set(),
        summary: `Error ${code}${meaning ? `: ${meaning.replace(/\.$/, '')}` : " (not in Microsoft's public reference)"}. Seen ${count} for ${who} from ${net.label}.`,
        explanation: `Sign-ins by ${who} from ${net.label} returned error ${code} ${times}. ${parts.join(' ')}`,
        evidence: [
          { label: 'Error code', value: String(code) + (info?.name ? ` (${info.name})` : '') },
          { label: 'Failure reason in the export', value: r0.failureReason ?? '(blank)' },
          { label: 'Occurrences', value: `${idx.length} for ${who}` },
          { label: 'Network', value: `${net.label}, IP ${r0.ip ?? 'unknown'}` },
        ],
        first,
        last,
        network: recordNetwork(ctx, idx[0]!),
        ...(info?.documented
          ? {}
          : {
              confidence: 'low' as const,
              confidenceNote: "The code is not in Microsoft's public error reference.",
            }),
      });
    }
  },
};

/** SIL-007: interactive sign-ins from hosting, VPN, cloud, Tor, ZTNA or relay networks. */
export const networkClass: CodeRule = {
  id: 'SIL-007',
  run(ctx, _meta, emit) {
    const groups = new Map<string, number[]>();
    ctx.records.forEach((r, i) => {
      const f = ctx.netFacts(ctx.enrichment[i]!.network);
      if (!(f.hosting || f.tor || f.ztna || f.relay)) return;
      const key = `${ctx.user(i)}|${r.ip ?? ''}|${ctx.enrichment[i]!.network.asn ?? ''}`;
      const g = groups.get(key);
      if (g) g.push(i);
      else groups.set(key, [i]);
    });
    for (const [key, idx] of groups) {
      // Failed attempts alone are covered by SIL-009 / SIL-011; report networks that got in.
      if (!idx.some((i) => ctx.records[i]!.status === 'success')) continue;
      const i0 = idx[0]!;
      const r0 = ctx.records[i0]!;
      const net = ctx.enrichment[i0]!.network;
      const f = ctx.netFacts(net);
      const user = ctx.user(i0);
      const { first, last } = timeBounds(idx.map((i) => ctx.records[i]!.timestamp));
      const ok = idx.filter((i) => ctx.records[i]!.status === 'success').length;
      const facts = union(idx.map((i) => ctx.recordFacts(i)));
      const notes: string[] = [];
      let confidence: FindingDraft['confidence'];
      let confidenceNote: string | undefined;
      if (net.tor) {
        notes.push(
          `The address was on the Tor exit list dated ${net.tor.asOf}; exit lists change daily, so a gap between that date and the sign-in lowers confidence.`,
        );
        const days = Math.abs((first ?? 0) - Date.parse(net.tor.asOf)) / 86_400_000;
        if (days > 7) {
          confidence = 'medium';
          confidenceNote = `The Tor list is ${Math.round(days)} days away from the sign-in date.`;
        }
      }
      if (net.asnSource === 'ip-lookup') {
        confidence = 'medium';
        confidenceNote =
          'The network was identified from the IP address with the bundled IPtoASN data because the export had no ASN.';
      }
      if (f.ztna)
        notes.push(
          'This is a corporate secure web gateway: the address belongs to the gateway, not to where the person sits.',
        );
      if (f.relay)
        notes.push(
          'This is a privacy relay: the address belongs to the relay operator and is shared by many people.',
        );
      if (net.allowlisted)
        notes.push(`It matches your allowlist entry "${net.allowlisted.entry}".`);
      const what = f.tor
        ? 'a Tor exit'
        : f.ztna
          ? 'a secure web gateway'
          : f.relay
            ? 'a privacy relay'
            : 'infrastructure people do not normally sit on';
      emit({
        key,
        user,
        records: idx,
        facts,
        summary: `${user} signed in from ${f.label}, ${ctx.place(i0)}.`,
        explanation:
          `${user} made ${plural(idx.length, 'interactive sign-in')} (${ok} successful) ${first === last ? 'at' : 'from'} ${fmtRange(first, last)} from ${f.label} at IP ${r0.ip ?? 'unknown'}, which is ${what}. ` +
          (f.hosting || f.tor
            ? 'This is consistent with a VPN or proxy service, and also with someone using the account from rented infrastructure. Ask whether the user uses a VPN. '
            : '') +
          notes.join(' '),
        evidence: [
          { label: 'Network', value: `${f.label}, AS${net.asn ?? '?'}` },
          { label: 'IP address', value: r0.ip ?? '(blank)' },
          { label: 'Location in the export', value: ctx.place(i0) },
          { label: 'Sign-ins', value: `${idx.length} (${ok} successful)` },
          ...(net.ranges.length
            ? [{ label: 'Range pack', value: list(net.ranges.map((m) => m.label)) }]
            : []),
        ],
        first,
        last,
        network: recordNetwork(ctx, i0),
        ...(confidence ? { confidence, confidenceNote: confidenceNote! } : {}),
      });
    }
  },
};

/** Geolocation uncertainty radius per end of a travel pair. */
const RADIUS_KM = { city: 50, country: 1000 } as const;
export const TRAVEL = { MIN_KM: 500, MAX_KMH: 900 };

/** SIL-008: consecutive successful interactive sign-ins too far apart for the time between. */
export const impossibleTravel: CodeRule = {
  id: 'SIL-008',
  run(ctx, _meta, emit) {
    const eligible = (i: number) => {
      const r = ctx.records[i]!;
      const e = ctx.enrichment[i]!;
      if (r.status !== 'success' || r.timestamp === null || !e.coords) return false;
      const f = ctx.netFacts(e.network);
      return !(f.mobile || f.ztna || f.relay || f.allowlisted);
    };
    for (const user of ctx.users()) {
      let prev: number | null = null;
      for (const i of ctx.timeline(user)) {
        if (!eligible(i)) continue;
        if (prev !== null) check(ctx, prev, i, emit);
        prev = i;
      }
    }
  },
};

function check(ctx: RuleContext, a: number, b: number, emit: (d: FindingDraft) => void) {
  const ra = ctx.records[a]!;
  const rb = ctx.records[b]!;
  const ca = ctx.enrichment[a]!.coords!;
  const cb = ctx.enrichment[b]!.coords!;
  const distance = haversineKm(ca, cb);
  const uncertainty = RADIUS_KM[ca.precision] + RADIUS_KM[cb.precision];
  const minDistance = distance - uncertainty;
  if (minDistance <= TRAVEL.MIN_KM) return;
  const ms = Math.max(rb.timestamp! - ra.timestamp!, 60_000);
  const speed = minDistance / (ms / 3_600_000);
  if (speed <= TRAVEL.MAX_KMH) return;
  const user = ctx.user(b);
  const facts = ctx.recordFacts(b);
  const precise = ca.precision === 'city' && cb.precision === 'city';
  const fa = ctx.netFacts(ctx.enrichment[a]!.network);
  const fb = ctx.netFacts(ctx.enrichment[b]!.network);
  emit({
    key: `${ra.id}|${rb.id}`,
    user,
    records: [a, b],
    facts,
    context: `Sign-ins from ${ca.label} and ${cb.label} ${fmtDuration(ms)} apart are ${km(distance)} away from each other, faster than any flight, which is consistent with two people using the account or a VPN switched on in between.`,
    summary: `${user} signed in from ${ca.label}, then from ${cb.label} ${fmtDuration(ms)} later (${km(distance)}).`,
    explanation:
      `${user} signed in successfully from ${ca.label} on ${fa.label} at ${fmtTime(ra.timestamp)}, then from ${cb.label} on ${fb.label} at ${fmtClock(rb.timestamp)}: ` +
      `${km(distance)} apart in ${fmtDuration(ms)}. Allowing ${ca.precision === cb.precision ? `±${RADIUS_KM[ca.precision]} km at each end` : `±${RADIUS_KM[ca.precision]} km and ±${RADIUS_KM[cb.precision]} km`} for ${precise ? 'city' : 'city- or country'}-level geolocation, ` +
      `they are still at least ${km(minDistance)} apart, which needs about ${km(speed)}/h; airliners cruise at about 900 km/h. ` +
      'This is consistent with two different people using the account, or with a VPN or proxy switched on between the sign-ins. Check which device and app each sign-in used.',
    evidence: [
      {
        label: 'First sign-in',
        value: `${fmtTime(ra.timestamp)}, ${ca.label}, ${fa.label}, IP ${ra.ip ?? '?'}`,
      },
      {
        label: 'Second sign-in',
        value: `${fmtTime(rb.timestamp)}, ${cb.label}, ${fb.label}, IP ${rb.ip ?? '?'}`,
      },
      {
        label: 'Distance',
        value: `${km(distance)} (at least ${km(minDistance)} allowing for geolocation)`,
      },
      { label: 'Time between', value: fmtDuration(ms) },
      { label: 'Implied speed', value: `${km(speed)}/h` },
    ],
    first: ra.timestamp,
    last: rb.timestamp,
    network: recordNetwork(ctx, b),
    confidence: precise ? 'high' : 'medium',
    ...(precise
      ? {}
      : {
          confidenceNote:
            'At least one location resolved only to a country, so the distance is approximate.',
        }),
  });
}

/** SIL-013: a country, ASN, device or OS the user hasn't used before in the loaded data. */
export const firstSeen: CodeRule = {
  id: 'SIL-013',
  run(ctx, _meta, emit) {
    for (const user of ctx.users()) {
      const base = ctx.c.baselines.get(user);
      if (!base) continue;
      for (const i of ctx.timeline(user)) {
        const r = ctx.records[i]!;
        if (r.status !== 'success' || r.timestamp === null) continue;
        if (ctx.historyBefore(user, r.timestamp) < MIN_HISTORY) continue;
        const t = r.timestamp;
        const e = ctx.enrichment[i]!;
        const isFirst = (stat: { first: number } | undefined) => !!stat && stat.first === t;
        const country = r.geo?.country;
        const novel: string[] = [];
        if (country && isFirst(base.countries[country])) novel.push(`country ${country}`);
        if (e.network.asn !== null && isFirst(base.asns[String(e.network.asn)]))
          novel.push(`network ${ctx.netFacts(e.network).label}`);
        if (r.deviceId && isFirst(base.deviceIds[r.deviceId])) novel.push(`device ${r.deviceId}`);
        if (r.os && isFirst(base.os[r.os])) novel.push(`operating system ${r.os}`);
        if (!novel.length) continue;
        const facts: Set<ModifierId> = ctx.recordFacts(i);
        emit({
          key: `${user}|${r.id}`,
          user,
          records: [i],
          facts,
          context: `It is the first sign-in from ${list(novel)} for this user in the loaded data.`,
          summary: `${user}: first sign-in from ${list(novel)} in the loaded data.`,
          explanation:
            `At ${fmtTime(t)} ${user} signed in to ${ctx.appName(i)} from ${ctx.place(i)}. New for this user: ${list(novel, 6)}. None of these appear in their ${plural(ctx.historyBefore(user, t), 'earlier successful sign-in')} in the loaded data. ` +
            'New is not the same as wrong: travel, a new laptop or a broadband change all look like this. The baseline only covers the files you loaded.',
          evidence: [
            { label: 'New', value: list(novel, 6) },
            {
              label: 'Earlier successful sign-ins in the data',
              value: String(ctx.historyBefore(user, t)),
            },
            {
              label: 'Usual countries',
              value: list(Object.keys(base.countries).filter((c) => c !== country)) || '(none)',
            },
          ],
          first: t,
          last: t,
          network: recordNetwork(ctx, i),
        });
      }
    }
  },
};
