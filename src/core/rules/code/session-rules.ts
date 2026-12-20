/**
 * Code rules over sessions, using the non-interactive export: SIL-016 (token replay indicator),
 * SIL-017 (session seen from several networks), SIL-018 (session continued from a new network
 * long after sign-in), SIL-019 (tooling or unusual app inside a session).
 */
import type {
  InteractiveSession,
  NetworkSlice,
  NonInteractiveSummary,
} from '../../correlate/types.ts';
import { fmtDuration, fmtRange, fmtTime, list, plural } from '../../explain/format.ts';
import type { RuleContext } from '../context.ts';
import type { CodeRule, FindingDraft } from '../engine.ts';
import type { ModifierId } from '../scoring.ts';
import { sliceFactSet, sliceNetwork, slicePlace, union } from './helpers.ts';

export const SESSION_RULES = {
  /** SIL-017: two networks count as one hop when their activity is this close. */
  HOP_WINDOW_MS: 60 * 60_000,
  /** SIL-018: non-interactive activity starting this long after the last interactive sign-in. */
  CONTINUITY_AFTER_MS: 60 * 60_000,
};

interface Joined {
  summary: NonInteractiveSummary;
  session: InteractiveSession;
}

function joined(ctx: RuleContext): Joined[] {
  const out: Joined[] = [];
  for (const s of ctx.c.nonInteractive) {
    if (s.interactiveSession === null) continue;
    out.push({ summary: s, session: ctx.c.sessions[s.interactiveSession]! });
  }
  return out;
}

const divergent = (s: NetworkSlice) => !!s.divergence && (s.divergence.asn || s.divergence.country);

/** "BT (residential broadband) in London, GB" for the session's interactive sign-ins. */
function interactiveWhere(ctx: RuleContext, session: InteractiveSession): string {
  const i0 = session.records[0]!;
  const labels = [
    ...new Set(session.records.map((i) => ctx.netFacts(ctx.enrichment[i]!.network).label)),
  ];
  return `${list(labels)} in ${ctx.place(i0)}`;
}

function sliceLine(ctx: RuleContext, s: NetworkSlice): string {
  return `${plural(s.count, 'request')} from ${ctx.sliceFacts(s).label} in ${slicePlace(s)} (IP ${s.ip ?? '?'}), ${fmtRange(s.first, s.last)}`;
}

function joinConfidence(
  ctx: RuleContext,
  j: Joined,
  slices: NetworkSlice[],
): Pick<FindingDraft, 'confidence' | 'confidenceNote'> {
  if (j.summary.join === 'token') {
    return {
      confidence: 'medium',
      confidenceNote:
        'Matched to the interactive sign-in by token identifier, because the rows carry no session ID.',
    };
  }
  if (slices.some((s) => s.asnSource === 'ip-lookup')) {
    return {
      confidence: 'medium',
      confidenceNote:
        'At least one network was identified from the IP address because the export had no ASN.',
    };
  }
  return {};
}

function sliceEvidence(ctx: RuleContext, j: Joined, slices: NetworkSlice[]) {
  return [
    { label: 'Session ID', value: j.summary.sessionId ?? `(token ${j.summary.key.slice(2)})` },
    {
      label: 'Interactive sign-in',
      value: `${fmtTime(j.session.first)}, ${interactiveWhere(ctx, j.session)}`,
    },
    ...slices.map((s) => ({
      label: 'Different network',
      value:
        `${ctx.sliceFacts(s).label}, ${slicePlace(s)}, IP ${s.ip ?? '?'}: ${s.count} requests, ${fmtRange(s.first, s.last)}` +
        (s.mfaByClaim ? `, MFA by claim on ${s.mfaByClaim}` : '') +
        (s.unmanaged ? `, ${s.unmanaged} from an unmanaged device` : ''),
    })),
  ];
}

/** SIL-016 */
export const tokenReplay: CodeRule = {
  id: 'SIL-016',
  run(ctx, _meta, emit) {
    for (const j of joined(ctx)) {
      const slices = j.summary.slices.filter(divergent);
      if (!slices.length) continue;
      const sliceIdx = slices.map((s) => j.summary.slices.indexOf(s));
      const facts = union(slices.map((s) => sliceFactSet(ctx, j.summary, s)));
      const user = j.summary.user;
      const claim = slices.reduce((n, s) => n + s.mfaByClaim, 0);
      const unmanaged = slices.reduce((n, s) => n + s.unmanaged, 0);
      const total = slices.reduce((n, s) => n + s.count, 0);
      const lastUse = Math.max(...slices.map((s) => s.last ?? -Infinity));
      const newCountry = facts.has('newCountry');
      emit({
        key: `${j.summary.key}`,
        user,
        records: j.session.records,
        nonInteractive: [{ summary: j.summary.index, slices: sliceIdx }],
        facts,
        context: `A session that carries on from a different network${slices.some((s) => s.divergence?.country) ? ' and country' : ''} is consistent with token replay: someone else using the tokens this sign-in produced.`,
        summary: `${user}: session signed in on ${ctx.netFacts(ctx.enrichment[j.session.records[0]!]!.network).label}, then used from ${list(slices.map((s) => ctx.sliceFacts(s).label))}.`,
        explanation:
          `${user} signed in interactively at ${fmtTime(j.session.first)} from ${interactiveWhere(ctx, j.session)}. ` +
          `The same session then made ${slices.map((s) => sliceLine(ctx, s)).join('; ')}. ` +
          `That is a different network${slices.some((s) => s.divergence?.country) ? ' and country' : ''}` +
          (newCountry
            ? ', in a country this user has not signed in from before in the loaded data'
            : '') +
          '. ' +
          (claim
            ? `MFA for ${claim === total ? 'all of those requests' : `${claim} of those requests`} was satisfied by a claim already in the token, not performed again. `
            : '') +
          (unmanaged
            ? `${unmanaged === total ? 'None of them' : `${total - unmanaged} of them`} came from a managed or compliant device. `
            : '') +
          "This is consistent with a token copied from the user's device and replayed elsewhere. It is also what a laptop moving onto a VPN looks like, so ask the user first. " +
          "If it was not them, revoke the user's sessions and refresh tokens and review activity from the other network.",
        evidence: sliceEvidence(ctx, j, slices),
        first: j.session.first,
        last: lastUse === -Infinity ? null : lastUse,
        network: sliceNetwork(ctx, slices[0]!),
        ...joinConfidence(ctx, j, slices),
      });
    }
  },
};

interface Activity {
  asn: number | null;
  country: string | null;
  label: string;
  from: number;
  to: number;
  facts: Set<ModifierId>;
}

/** SIL-017 */
export const sessionHop: CodeRule = {
  id: 'SIL-017',
  run(ctx, _meta, emit) {
    const bySession = new Map<number, Joined[]>();
    for (const j of joined(ctx)) {
      const list_ = bySession.get(j.session.index);
      if (list_) list_.push(j);
      else bySession.set(j.session.index, [j]);
    }
    for (const [, js] of bySession) {
      const session = js[0]!.session;
      const acts: Activity[] = [];
      for (const i of session.records) {
        const r = ctx.records[i]!;
        if (r.timestamp === null) continue;
        const net = ctx.enrichment[i]!.network;
        acts.push({
          asn: net.asn,
          country: r.geo?.country ?? null,
          label: ctx.netFacts(net).label,
          from: r.timestamp,
          to: r.timestamp,
          facts: ctx.recordFacts(i),
        });
      }
      for (const j of js) {
        for (const s of j.summary.slices) {
          if (s.first === null || s.last === null) continue;
          acts.push({
            asn: s.asn,
            country: s.country,
            label: ctx.sliceFacts(s).label,
            from: s.first,
            to: s.last,
            facts: sliceFactSet(ctx, j.summary, s),
          });
        }
      }
      const id = (a: Activity) => `${a.asn ?? '?'}|${a.country ?? '?'}`;
      const ids = [...new Set(acts.map(id))];
      if (ids.length < 2) continue;
      let hop: [Activity, Activity] | null = null;
      for (let x = 0; x < acts.length && !hop; x++) {
        for (let y = x + 1; y < acts.length; y++) {
          const a = acts[x]!;
          const b = acts[y]!;
          if (id(a) === id(b)) continue;
          if (a.asn === b.asn && a.country === b.country) continue;
          const gap = Math.max(0, Math.max(a.from, b.from) - Math.min(a.to, b.to));
          if (gap <= SESSION_RULES.HOP_WINDOW_MS) {
            hop = a.from <= b.from ? [a, b] : [b, a];
            break;
          }
        }
      }
      if (!hop) continue;
      const [a, b] = hop;
      const facts = new Set<ModifierId>();
      for (const f of b.facts)
        if (['hostingNetwork', 'torExit', 'newCountry'].includes(f)) facts.add(f);
      if (a.facts.has('mobileNetwork') || b.facts.has('mobileNetwork')) facts.add('mobileNetwork');
      for (const f of ['ztnaEgress', 'privacyRelay', 'allowlisted'] as const)
        if (b.facts.has(f)) facts.add(f);
      const networks = [...new Set(acts.map((x) => x.label))];
      const countries = [...new Set(acts.map((x) => x.country).filter((c): c is string => !!c))];
      emit({
        key: session.key,
        user: session.user,
        records: session.records,
        nonInteractive: js.map((j) => ({
          summary: j.summary.index,
          slices: j.summary.slices.map((_, k) => k),
        })),
        facts,
        summary: `${session.user}: one session active from ${plural(ids.length, 'network')} (${list(networks, 3)}).`,
        explanation:
          `Session ${session.sessionId ?? session.key} for ${session.user} was active from ${list(networks)} across ${list(countries) || 'unknown countries'}. ` +
          `Activity from ${a.label} (${a.country ?? '?'}) ran ${fmtRange(a.from, a.to)}, and from ${b.label} (${b.country ?? '?'}) ${fmtRange(b.from, b.to)}: ` +
          `${b.from <= a.to ? 'the two overlap' : `only ${fmtDuration(b.from - a.to)} apart`}. ` +
          'A session moving between networks this quickly is consistent with the token being used in two places at once, and also with Wi-Fi to mobile roaming or a VPN being switched on. Compare the devices and user agents on each side.',
        evidence: [
          { label: 'Session ID', value: session.sessionId ?? session.key },
          { label: 'Networks', value: list(networks, 6) },
          { label: 'Countries', value: list(countries) || '(unknown)' },
          {
            label: 'Closest switch',
            value: `${a.label} → ${b.label}, ${b.from <= a.to ? 'overlapping' : fmtDuration(b.from - a.to)}`,
          },
        ],
        first: Math.min(...acts.map((x) => x.from)),
        last: Math.max(...acts.map((x) => x.to)),
        network: { ip: null, asn: b.asn, name: b.label, class: null, country: b.country },
      });
    }
  },
};

/** SIL-018 */
export const longLivedSession: CodeRule = {
  id: 'SIL-018',
  run(ctx, _meta, emit) {
    for (const j of joined(ctx)) {
      const lastInteractive = j.session.last;
      if (lastInteractive === null) continue;
      const slices = j.summary.slices.filter(
        (s) =>
          divergent(s) &&
          s.first !== null &&
          s.first - lastInteractive > SESSION_RULES.CONTINUITY_AFTER_MS,
      );
      if (!slices.length) continue;
      const facts = union(slices.map((s) => sliceFactSet(ctx, j.summary, s)));
      const user = j.summary.user;
      const start = Math.min(...slices.map((s) => s.first!));
      const end = Math.max(...slices.map((s) => s.last ?? s.first!));
      emit({
        key: j.summary.key,
        user,
        records: j.session.records,
        nonInteractive: [
          { summary: j.summary.index, slices: slices.map((s) => j.summary.slices.indexOf(s)) },
        ],
        facts,
        summary: `${user}: session kept going from ${list(slices.map((s) => ctx.sliceFacts(s).label))} ${fmtDuration(start - lastInteractive)} after the last interactive sign-in.`,
        explanation:
          `The last interactive sign-in in this session was at ${fmtTime(lastInteractive)} from ${interactiveWhere(ctx, j.session)}. ` +
          `${fmtDuration(start - lastInteractive)} later, non-interactive activity started from ${list(slices.map((s) => `${ctx.sliceFacts(s).label} in ${slicePlace(s)}`))}, ` +
          `a network the interactive sign-ins never used, and continued until ${fmtTime(end)}. ` +
          'Refresh tokens keep a session alive without the user, so activity that starts later from somewhere new is consistent with a token used away from the original device. A laptop resumed on another network looks similar; check the device details.',
        evidence: sliceEvidence(ctx, j, slices),
        first: lastInteractive,
        last: end,
        network: sliceNetwork(ctx, slices[0]!),
        ...joinConfidence(ctx, j, slices),
      });
    }
  },
};

/** SIL-019 */
export const sessionTooling: CodeRule = {
  id: 'SIL-019',
  run(ctx, _meta, emit) {
    for (const j of joined(ctx)) {
      const base = ctx.c.baselines.get(j.summary.user);
      const usedInteractively = new Set(Object.keys(base?.apps ?? {}));
      const hits: { slice: NetworkSlice; tools: string[]; apps: string[] }[] = [];
      for (const s of j.summary.slices) {
        const tools = Object.keys(s.tooling);
        const apps = Object.keys(s.sensitiveApps).filter((a) => !usedInteractively.has(a));
        if (tools.length || apps.length) hits.push({ slice: s, tools, apps });
      }
      if (!hits.length) continue;
      const user = j.summary.user;
      const facts = union(hits.map((h) => sliceFactSet(ctx, j.summary, h.slice)));
      const tools = [...new Set(hits.flatMap((h) => h.tools))];
      const apps = [...new Set(hits.flatMap((h) => h.apps))];
      const toolRows = hits.reduce(
        (n, h) => n + h.tools.reduce((m, t) => m + (h.slice.tooling[t] ?? 0), 0),
        0,
      );
      const what = [
        tools.length && `the user agent of ${list(tools)}`,
        apps.length &&
          `${list(apps)}, which ${user} never signed in to interactively in the loaded data`,
      ].filter(Boolean);
      emit({
        key: j.summary.key,
        user,
        records: j.session.records,
        nonInteractive: [
          { summary: j.summary.index, slices: hits.map((h) => j.summary.slices.indexOf(h.slice)) },
        ],
        facts,
        context: `Later in the session, its tokens were used with ${list(what as string[])}, which is consistent with someone using them from their own tooling.`,
        summary: `${user}: session tokens used with ${list(what as string[])}.`,
        explanation:
          `${user} signed in interactively at ${fmtTime(j.session.first)} from ${interactiveWhere(ctx, j.session)}. ` +
          `Inside that session, non-interactive requests used ${list(what as string[])}` +
          (toolRows ? ` (${plural(toolRows, 'request')} with a script or tool user agent)` : '') +
          `, from ${list(hits.map((h) => ctx.sliceFacts(h.slice).label))}. ` +
          "People don't usually refresh tokens from scripts, so this is consistent with someone using the session's tokens from their own tooling. Administrators who script with their own account look similar; confirm with the user.",
        evidence: [
          {
            label: 'Session ID',
            value: j.summary.sessionId ?? `(token ${j.summary.key.slice(2)})`,
          },
          ...(tools.length ? [{ label: 'Tooling user agents', value: list(tools) }] : []),
          ...(apps.length
            ? [{ label: 'Administrative apps used only non-interactively', value: list(apps) }]
            : []),
          ...hits.map((h) => ({
            label: 'From',
            value: `${ctx.sliceFacts(h.slice).label}, ${slicePlace(h.slice)}, IP ${h.slice.ip ?? '?'}`,
          })),
        ],
        first: Math.min(...hits.map((h) => h.slice.first ?? Infinity)),
        last: Math.max(...hits.map((h) => h.slice.last ?? -Infinity)),
        network: sliceNetwork(ctx, hits[0]!.slice),
        ...joinConfidence(
          ctx,
          j,
          hits.map((h) => h.slice),
        ),
      });
    }
  },
};
