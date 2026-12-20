/**
 * Rules entry point: rule metadata (rules/*.yaml, bundled at build time), the code rule
 * implementations, and evaluateRules().
 */
import ruleFiles from 'virtual:sil-rules';
import type { Correlation } from '../correlate/index.ts';
import type { Enricher } from '../enrich/enricher.ts';
import type { LoadResult } from '../pipeline.ts';
import { SIGNIN_FIELDS } from '../schema/fields.ts';
import { RuleContext } from './context.ts';
import { runRules, type CodeRule } from './engine.ts';
import { MODIFIER_IDS, SEVERITIES } from './scoring.ts';
import type { RuleMeta, RuleResult } from './types.ts';
import { bruteForce, mfaFatigue, passwordSpray } from './code/sequence-rules.ts';
import { errorCodes, firstSeen, impossibleTravel, networkClass } from './code/signin-rules.ts';
import { longLivedSession, sessionHop, sessionTooling, tokenReplay } from './code/session-rules.ts';

export const CODE_RULES: ReadonlyMap<string, CodeRule> = new Map(
  [
    errorCodes,
    networkClass,
    impossibleTravel,
    passwordSpray,
    mfaFatigue,
    bruteForce,
    firstSeen,
    tokenReplay,
    sessionHop,
    longLivedSession,
    sessionTooling,
  ].map((r) => [r.id, r]),
);

/** Problems with one rule file's metadata (empty when valid). */
export function validateRuleMeta(raw: unknown): string[] {
  const errors: string[] = [];
  const m = raw as Partial<RuleMeta>;
  const id = typeof m.id === 'string' ? m.id : '(no id)';
  const err = (msg: string) => errors.push(`${id}: ${msg}`);
  if (!/^SIL-\d{3}$/.test(id)) err('id must look like SIL-000');
  for (const k of ['title', 'description'] as const)
    if (typeof m[k] !== 'string' || !m[k]) err(`${k} is required`);
  if (m.kind !== 'declarative' && m.kind !== 'code') err('kind must be declarative or code');
  if (!SEVERITIES.includes(m.severity as never))
    err(`severity must be one of ${SEVERITIES.join(', ')}`);
  if (!['high', 'medium', 'low'].includes(m.confidence as string))
    err('confidence must be high, medium or low');
  for (const f of [...(m.requires ?? []), ...(m.requiresAny ?? [])])
    if (!(f in SIGNIN_FIELDS)) err(`unknown column "${f}"`);
  for (const f of m.modifiers ?? []) if (!MODIFIER_IDS.includes(f)) err(`unknown modifier "${f}"`);
  if (typeof m.needsNonInteractive !== 'boolean') err('needsNonInteractive must be true or false');
  if (!Array.isArray(m.falsePositives) || !m.falsePositives.length)
    err('falsePositives must list at least one');
  if (!Array.isArray(m.references) || !m.references.length)
    err('references must list at least one');
  for (const r of m.references ?? [])
    if (!/^https:\/\//.test(r.url)) err(`reference URL must be https: ${r.url}`);
  if (m.kind === 'declarative') {
    if (!m.match) err('declarative rules need match');
    if (!m.summary || !m.explain) err('declarative rules need summary and explain templates');
  } else if (m.kind === 'code' && !CODE_RULES.has(id)) err('no code implementation registered');
  const text = JSON.stringify(m);
  if (/\bcompromised?\b|\bmalicious\b/i.test(text))
    err('use "consistent with…" language, never "compromised" or "malicious"');
  return errors;
}

function loadMetas(): RuleMeta[] {
  const errors = ruleFiles.flatMap(validateRuleMeta);
  if (errors.length) throw new Error(`Invalid rule metadata:\n${errors.join('\n')}`);
  return (ruleFiles as RuleMeta[]).map((m) => ({
    ...m,
    requires: m.requires ?? [],
    modifiers: m.modifiers ?? [],
  }));
}

export const RULES: readonly RuleMeta[] = loadMetas();

export function evaluateRules(
  load: Pick<LoadResult, 'interactive' | 'authDetails' | 'coverage'>,
  correlation: Correlation,
  enricher: Enricher,
): RuleResult {
  return runRules(new RuleContext(load, correlation, enricher), RULES, CODE_RULES);
}

export type * from './types.ts';
export { MODIFIERS, SEVERITY_BANDS, SEVERITY_BASE, type Severity } from './scoring.ts';
