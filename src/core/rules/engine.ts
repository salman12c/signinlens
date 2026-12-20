/**
 * Rule engine: gates each rule on the columns it needs, runs it, scores what it finds (see
 * scoring.ts) and returns findings ranked by severity.
 */
import { cyrb53 } from '../parse/hash.ts';
import { userKey } from '../correlate/sessions.ts';
import type { EvidenceRow } from '../correlate/types.ts';
import { SIGNIN_FIELDS } from '../schema/fields.ts';
import type { RuleContext } from './context.ts';
import { factsFor, runDeclarative, type Facts } from './declarative.ts';
import { score, SEVERITIES, type ModifierId, type Severity } from './scoring.ts';
import type {
  Confidence,
  DisabledRule,
  EvidenceField,
  Finding,
  Pivot,
  RuleMeta,
  RuleResult,
} from './types.ts';

/** What a rule hands to the engine; the engine adds metadata, scoring, IDs and pivots. */
export interface FindingDraft {
  /** Unique within the rule; becomes part of the finding ID. */
  key: string;
  user: string | null;
  users?: string[];
  records: number[];
  nonInteractive?: { summary: number; slices: number[] }[];
  facts: ReadonlySet<ModifierId>;
  summary: string;
  explanation: string;
  /** Sentence for the narrative cards of the sign-ins in `records`. */
  context?: string;
  evidence: EvidenceField[];
  first: number | null;
  last: number | null;
  confidence?: Confidence;
  confidenceNote?: string;
  network?: Finding['network'];
  /** Overrides the rule's base severity (e.g. a weaker variant of the pattern). */
  baseSeverity?: Severity;
}

export interface CodeRule {
  id: string;
  run(ctx: RuleContext, meta: RuleMeta, emit: (draft: FindingDraft) => void): void;
}

const CAP = 50;
function pushCapped(set: Set<string>, v: string | null | undefined) {
  if (v && set.size < CAP) set.add(v);
}

function buildPivot(ctx: RuleContext, d: FindingDraft): Pivot {
  const users = new Set<string>();
  const ips = new Set<string>();
  const sessionIds = new Set<string>();
  const correlationIds = new Set<string>();
  const tokenIds = new Set<string>();
  const requestIds = new Set<string>();
  for (const u of d.users ?? (d.user ? [d.user] : [])) pushCapped(users, u);
  for (const i of d.records) {
    const r = ctx.records[i]!;
    pushCapped(users, userKey(r));
    pushCapped(ips, r.ip);
    pushCapped(sessionIds, r.sessionId);
    pushCapped(correlationIds, r.correlationId);
    pushCapped(tokenIds, r.uniqueTokenId);
    pushCapped(requestIds, r.requestId);
  }
  const rows: EvidenceRow[] = [];
  for (const ni of d.nonInteractive ?? []) {
    const s = ctx.c.nonInteractive[ni.summary]!;
    pushCapped(users, s.user);
    pushCapped(sessionIds, s.sessionId);
    for (const k of ni.slices) {
      const slice = s.slices[k]!;
      pushCapped(ips, slice.ip);
      rows.push(...slice.evidence);
    }
  }
  for (const r of rows) {
    pushCapped(tokenIds, r.uniqueTokenId);
    pushCapped(requestIds, r.requestId);
  }
  return {
    users: [...users],
    ips: [...ips],
    sessionIds: [...sessionIds],
    correlationIds: [...correlationIds],
    tokenIds: [...tokenIds],
    requestIds: [...requestIds],
    from: d.first,
    to: d.last,
    nonInteractive: (d.nonInteractive?.length ?? 0) > 0,
  };
}

function disabledReason(ctx: RuleContext, meta: RuleMeta): string | null {
  const present = new Set(ctx.coverage.present);
  const missing = meta.requires.filter((f) => !present.has(f));
  if (missing.length) {
    return `The export is missing ${missing.map((f) => `"${SIGNIN_FIELDS[f].label}"`).join(', ')}.`;
  }
  if (meta.requiresAny?.length && !meta.requiresAny.some((f) => present.has(f))) {
    return `The export has none of ${meta.requiresAny.map((f) => `"${SIGNIN_FIELDS[f].label}"`).join(', ')}.`;
  }
  if (meta.needsNonInteractive && !ctx.coverage.hasNonInteractive) {
    return 'Needs the non-interactive sign-ins export (slot 2).';
  }
  return null;
}

export function runRules(
  ctx: RuleContext,
  metas: readonly RuleMeta[],
  codeRules: ReadonlyMap<string, CodeRule>,
): RuleResult {
  const findings: Finding[] = [];
  const disabled: DisabledRule[] = [];
  let facts: Facts[] | null = null;

  for (const meta of metas) {
    const reason = disabledReason(ctx, meta);
    if (reason) {
      disabled.push({ ruleId: meta.id, title: meta.title, reason });
      continue;
    }
    const emit = (d: FindingDraft) => {
      const base = d.baseSeverity ?? meta.severity;
      const scored = score(base, d.facts, meta.modifiers);
      const users = d.users ?? (d.user ? [d.user] : []);
      findings.push({
        id: `${meta.id}:${cyrb53(d.key).toString(36)}`,
        ruleId: meta.id,
        title: meta.title,
        severity: scored.severity,
        score: scored.score,
        baseSeverity: base,
        modifiers: scored.modifiers,
        confidence: d.confidence ?? meta.confidence,
        confidenceNote: d.confidenceNote ?? null,
        user: d.user,
        users,
        first: d.first,
        last: d.last,
        summary: d.summary,
        explanation: d.explanation,
        context: d.context ?? null,
        evidence: d.evidence,
        records: d.records,
        nonInteractive: d.nonInteractive ?? [],
        network: d.network ?? null,
        falsePositives: meta.falsePositives,
        references: meta.references,
        pivot: buildPivot(ctx, d),
      });
    };
    if (meta.kind === 'declarative') {
      facts ??= ctx.records.map((_, i) => factsFor(ctx, i));
      runDeclarative(ctx, meta, facts, emit);
    } else {
      const rule = codeRules.get(meta.id);
      if (!rule) throw new Error(`rules: no implementation for code rule ${meta.id}`);
      rule.run(ctx, meta, emit);
    }
  }

  const rank = (s: Severity) => SEVERITIES.indexOf(s);
  findings.sort(
    (a, b) =>
      rank(b.severity) - rank(a.severity) ||
      b.score - a.score ||
      (a.first ?? 0) - (b.first ?? 0) ||
      a.ruleId.localeCompare(b.ruleId) ||
      a.id.localeCompare(b.id),
  );
  const counts = { info: 0, low: 0, medium: 0, high: 0 } as Record<Severity, number>;
  for (const f of findings) counts[f.severity]++;
  return { findings, disabled, counts };
}
