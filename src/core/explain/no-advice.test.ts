/**
 * SignInLens describes what the logs show; it never tells the reader what to do. Every setup is
 * different, so remediation is the analyst's call. This test fails if any finding, narrative,
 * rule text, error note or report contains action wording such as "revoke", "ask the user" or
 * "check whether".
 */
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { analyseFixtures } from '../rules/fixture-analysis.ts';
import { RuleContext } from '../rules/context.ts';
import { Narrator } from './narrative.ts';

const ADVICE =
  /\b(revoke|rotate|reset (the|their|its|a) password|consider|recommend(s|ed)?|ask (the|whether|them|if)|confirm (with|who|whether|that|in)|check (which|whether|why|the|your|where|if|that)|review (the|what|activity|before|it|this)|treat (that|those|the|this|it)|look (at|for|into)|(worth|deserves) a look|no action|make sure|you should|should be (blocked|reset|revoked|documented)|block(ing)? it|disable (the|it|their)|investigate|compare (the|both|it)|load (your|the)|rule (these|those|this|that|it|them) out|better (moved|replaced)|try (again|to)|contact (your|the)|open a support|please|you must|needs? to be (changed|reset|blocked))\b/i;

const offenders = (texts: Iterable<[string, string | null | undefined]>) =>
  [...texts].filter(([, t]) => t && ADVICE.test(t)).map(([where, t]) => `${where}: ${t}`);

describe('findings describe, they do not advise', async () => {
  const { load, correlation, result, enricher } = await analyseFixtures();

  it('rule metadata', () => {
    const texts: [string, string][] = [];
    for (const f of readdirSync('rules').filter((n) => n.endsWith('.yaml'))) {
      const r = parse(readFileSync(`rules/${f}`, 'utf8')) as Record<string, unknown>;
      for (const k of ['title', 'description', 'summary', 'context', 'explain'])
        if (typeof r[k] === 'string') texts.push([`${f} ${k}`, r[k]]);
      for (const fp of (r.falsePositives as string[] | undefined) ?? [])
        texts.push([`${f} falsePositives`, fp]);
    }
    expect(texts.length).toBeGreaterThan(19);
    expect(offenders(texts)).toEqual([]);
  });

  it('error-code notes', () => {
    const ov = parse(readFileSync('data/curated/error-overrides.yaml', 'utf8')) as Record<
      string,
      { plain?: string; note?: string }
    >;
    const texts = Object.entries(ov).flatMap(([code, e]): [string, string | undefined][] => [
      [`${code} plain`, e.plain],
      [`${code} note`, e.note],
    ]);
    expect(offenders(texts)).toEqual([]);
  });

  it('every generated finding', () => {
    expect(result.findings.length).toBeGreaterThan(0);
    const texts = result.findings.flatMap((f): [string, string | null][] => [
      [`${f.ruleId} summary`, f.summary],
      [`${f.ruleId} explanation`, f.explanation],
      [`${f.ruleId} context`, f.context],
      [`${f.ruleId} confidenceNote`, f.confidenceNote],
      ...f.evidence.map((e): [string, string] => [
        `${f.ruleId} evidence ${e.label}`,
        String(e.value),
      ]),
    ]);
    expect(offenders(texts)).toEqual([]);
  });

  it('every sign-in narrative', () => {
    const narrator = new Narrator(new RuleContext(load, correlation, enricher), result);
    const texts: [string, string][] = [];
    for (let i = 0; i < load.interactive.length; i++) {
      const n = narrator.narrate(i);
      texts.push(
        [`narrative ${i}`, n.text],
        ...n.notInExport.map((t): [string, string] => [`narrative ${i} gap`, t]),
      );
    }
    expect(offenders(texts)).toEqual([]);
  });

  it('the markdown report', () => {
    const lines = readFileSync('fixtures/golden/report.md', 'utf8').split('\n');
    expect(offenders(lines.map((l, i): [string, string] => [`report.md:${i + 1}`, l]))).toEqual([]);
  });

  it('the pattern catches the wording it is meant to', () => {
    for (const bad of [
      "If it was not them, revoke the user's sessions.",
      'Ask the user whether they approved that prompt.',
      'Check whether this account still needs legacy access.',
      'Confirm with the user.',
      'Next step: look at what happened next.',
      'Rule these out first.',
      'Treat the password as known.',
      'Compare the devices on each side.',
      'Load your egress ranges into the allowlist.',
      'Please contact your admin.',
    ])
      expect(bad).toMatch(ADVICE);
  });
});
