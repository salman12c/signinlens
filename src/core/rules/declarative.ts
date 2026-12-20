/**
 * Declarative rules: field conditions over one interactive sign-in plus derived facts, grouped
 * into findings. Kept deliberately small so community rules are easy to read and review.
 *
 *   match:   { all: [...] } | { any: [...] } | { not: ... } |
 *            { field, equals | in | matches | present | differsFrom }
 *   groupBy: fact names; one finding per distinct combination
 *   summary / explain: templates with {placeholders} (see templateVars)
 */
import { SIGNIN_FIELDS, type SigninField } from '../schema/fields.ts';
import { fmtDuration, fmtRange, fmtTime, list, plural } from '../explain/format.ts';
import type { RuleContext } from './context.ts';
import type { Condition, EvidenceField, RuleMeta } from './types.ts';
import type { FindingDraft } from './engine.ts';
import { tokenProtectionMeaning } from './token-protection.ts';

export type Facts = Record<string, unknown>;

const regexCache = new Map<string, RegExp>();
const re = (p: string) => {
  let r = regexCache.get(p);
  if (!r) regexCache.set(p, (r = new RegExp(p, 'i')));
  return r;
};
const norm = (v: unknown) => (typeof v === 'string' ? v.trim().toLowerCase() : v);
const present = (v: unknown) => v !== null && v !== undefined && v !== '';

export function evaluate(cond: Condition, facts: Facts): boolean {
  if ('all' in cond) return cond.all.every((c) => evaluate(c, facts));
  if ('any' in cond) return cond.any.some((c) => evaluate(c, facts));
  if ('not' in cond) return !evaluate(cond.not, facts);
  const v = facts[cond.field];
  if (cond.present !== undefined && present(v) !== cond.present) return false;
  if ('equals' in cond && norm(v ?? null) !== norm(cond.equals)) return false;
  if (cond.in && !cond.in.some((x) => norm(x) === norm(v))) return false;
  if (cond.matches !== undefined && !(present(v) && re(cond.matches).test(String(v)))) return false;
  if (cond.differsFrom !== undefined) {
    const other = facts[cond.differsFrom];
    if (!present(v) || !present(other) || norm(v) === norm(other)) return false;
  }
  return true;
}

/** One interactive sign-in as a flat fact object: canonical fields plus derived facts. */
export function factsFor(ctx: RuleContext, i: number): Facts {
  const r = ctx.records[i]!;
  const e = ctx.enrichment[i]!;
  const net = ctx.netFacts(e.network);
  const mfa = ctx.mfa(i);
  return {
    ...r,
    user: ctx.user(i),
    app: ctx.appName(i),
    resource: e.resource?.name ?? r.resourceName ?? r.resourceId,
    appSensitive: !!(e.app?.sensitive || e.resource?.sensitive),
    sensitiveName: e.app?.sensitive ? e.app.name : e.resource?.sensitive ? e.resource.name : null,
    networkClass: net.className,
    network: net.label,
    toolingLabel: e.tooling?.label ?? null,
    toolingKind: e.tooling?.kind ?? null,
    unmanaged: r.managed !== true && r.compliant !== true,
    mfaByClaim: mfa.byClaim,
    mfaPerformed: mfa.performed,
    place: ctx.place(i),
    country: r.geo?.country ?? null,
    tokenProtectionMeaning: tokenProtectionMeaning(r.tokenProtectionSessionStatusCode),
  };
}

function fill(template: string, vars: Record<string, string>): string {
  return template
    .replace(/\{(\w+)\}/g, (_, k: string) => vars[k] ?? `{${k}}`)
    .replace(/\s+/g, ' ')
    .trim();
}

function distinct(values: unknown[]): string[] {
  return [...new Set(values.filter(present).map(String))];
}

export function runDeclarative(
  ctx: RuleContext,
  meta: RuleMeta,
  facts: Facts[],
  emit: (d: FindingDraft) => void,
) {
  const groups = new Map<string, number[]>();
  facts.forEach((f, i) => {
    if (!evaluate(meta.match!, f)) return;
    const key = (meta.groupBy ?? ['user']).map((k) => String(f[k] ?? '')).join('\u0001');
    const g = groups.get(key);
    if (g) g.push(i);
    else groups.set(key, [i]);
  });

  for (const [key, idx] of groups) {
    const f0 = facts[idx[0]!]!;
    const recs = idx.map((i) => ctx.records[i]!);
    const times = recs.map((r) => r.timestamp).filter((t): t is number => t !== null);
    const first = times.length ? Math.min(...times) : null;
    const last = times.length ? Math.max(...times) : null;
    const successes = recs.filter((r) => r.status === 'success').length;
    const failures = recs.filter((r) => r.status === 'failure').length;
    const interrupted = recs.length - successes - failures;
    const outcome = [
      successes && plural(successes, 'success', 'successes'),
      failures && plural(failures, 'failure'),
      interrupted && `${interrupted} interrupted or unknown`,
    ].filter(Boolean) as string[];
    const vars: Record<string, string> = {};
    for (const [k, v] of Object.entries(f0))
      if (present(v) && typeof v !== 'object') vars[k] = String(v);
    Object.assign(vars, {
      count: String(recs.length),
      signIns: plural(recs.length, 'sign-in'),
      outcome: list(outcome),
      apps: list(distinct(idx.map((i) => facts[i]!.app))),
      networks: list(distinct(idx.map((i) => facts[i]!.network))),
      places: list(distinct(idx.map((i) => facts[i]!.place))),
      when:
        first === last
          ? `at ${fmtTime(first)}`
          : `from ${fmtRange(first, last)} (${fmtDuration((last ?? 0) - (first ?? 0))})`,
    });

    const factsUnion = new Set(idx.flatMap((i) => [...ctx.recordFacts(i)]));
    const evidence: EvidenceField[] = [
      { label: 'Sign-ins', value: `${recs.length} (${vars.outcome})` },
      { label: 'Time', value: fmtRange(first, last) },
      { label: 'Network', value: vars.networks! },
      ...(meta.evidenceFields ?? []).map((field) => ({
        label: SIGNIN_FIELDS[field as SigninField]?.label ?? field,
        value: list(distinct(idx.map((i) => facts[i]![field])), 3) || '(blank)',
      })),
    ];
    emit({
      key,
      user: String(f0.user),
      records: idx,
      facts: factsUnion,
      summary: fill(meta.summary ?? meta.title, vars),
      explanation: fill(meta.explain ?? '', vars),
      ...(meta.context ? { context: fill(meta.context, vars) } : {}),
      evidence,
      first,
      last,
    });
  }
}
