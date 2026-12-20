/**
 * Redaction: pseudonyms are stable and ordered, free-text matching is precise, and nothing that
 * identifies a user, address, device or tenant survives in any redacted output of the synthetic
 * dataset (findings, narratives, Markdown report, CSV, KQL).
 */
import { describe, expect, it } from 'vitest';
import { Redactor } from './redactor.ts';
import { analyseFixtures } from '../rules/fixture-analysis.ts';
import { RuleContext } from '../rules/context.ts';
import { Narrator } from '../explain/narrative.ts';
import { markdownReport } from '../report/markdown.ts';
import { findingsCsv } from '../report/csv.ts';
import { kqlFor } from '../report/kql.ts';
import { rec } from '../correlate/test-records.ts';

describe('Redactor', () => {
  it('assigns pseudonyms in order of first appearance and keeps them stable', () => {
    const r = Redactor.fromDataset([
      rec({ upn: 'b@x.example', ip: '198.51.100.9' }),
      rec({ upn: 'a@x.example', ip: '198.51.100.9' }),
      rec({ upn: 'B@X.example', ip: '2001:db8::1' }),
    ]);
    expect(r.user('b@x.example')).toBe('user-01');
    expect(r.user('a@x.example')).toBe('user-02');
    expect(r.user('b@X.EXAMPLE')).toBe('user-01');
    expect(r.ip('198.51.100.9')).toBe('ip-01');
    expect(r.ip('2001:db8::1')).toBe('ip-02');
    expect(r.counts().user).toBe(2);
  });

  it('gives a user one pseudonym across UPN, object ID and display name', () => {
    const r = Redactor.fromDataset([
      rec({
        upn: 'sam@x.example',
        userId: '11111111-2222-3333-4444-555555555555',
        displayName: 'Sam Lee',
      }),
    ]);
    expect(r.text('11111111-2222-3333-4444-555555555555 is sam@x.example')).toBe(
      'user-01 is user-01',
    );
    expect(r.value('displayName', 'Sam Lee')).toBe('user-01');
    expect(r.value('appName', 'Azure CLI')).toBe('Azure CLI');
  });

  it('redacts addresses in text but not versions, times or error codes', () => {
    const r = new Redactor();
    const s =
      'From 203.0.113.7 and 2001:db8:10::5 at 07:40:12 UTC, Chrome/120.0.0.0, error 50126, v1.2.3.4.5, fe80::1.';
    const out = r.text(s);
    expect(out).toContain('From ip-01 and ip-02 at 07:40:12 UTC');
    expect(out).toContain('Chrome/120.0.0.0');
    expect(out).toContain('error 50126');
    expect(out).toContain('v1.2.3.4.5');
    expect(out).toContain('ip-03.');
    expect(r.text('999.1.1.1 is not an address')).toBe('999.1.1.1 is not an address');
  });
});

describe('redacted outputs of the synthetic dataset', async () => {
  const { load, correlation, result, enricher } = await analyseFixtures();
  const redactor = Redactor.fromDataset(load.interactive, correlation);
  const ctx = new RuleContext(load, correlation, enricher);
  const narrator = new Narrator(ctx, result, (i) => redactor.user(ctx.user(i))!);

  const findings = result.findings.map((f) => redactor.finding(f));
  const narratives = load.interactive.map((_, i) => {
    const n = narrator.narrate(i);
    return [n.headline, redactor.text(n.text), ...n.notInExport].join('\n');
  });
  const report = markdownReport({
    generatedAt: Date.UTC(2026, 11, 20),
    tool: { version: '0.0.0', edition: 'full', commit: 'test', tag: null },
    first: null,
    last: null,
    interactiveRows: load.interactive.length,
    nonInteractiveRows: 0,
    users: 0,
    files: [{ name: 'InteractiveSignIns_demo-corp.csv', rows: 1 }],
    findings,
    counts: result.counts,
    disabled: result.disabled,
    redacted: true,
  });
  const csv = findingsCsv(findings);
  const kql = findings
    .map((f) => kqlFor(f.pivot, 'defender', { title: f.title, redacted: true }))
    .join('\n');
  const all = [JSON.stringify(findings), ...narratives, report, csv, kql].join('\n');

  // Every identifier in the dataset.
  const secrets = new Set<string>();
  for (const r of load.interactive) {
    for (const v of [
      r.upn,
      r.userId,
      r.ip,
      r.deviceId,
      r.homeTenantId,
      r.sessionId,
      r.correlationId,
      r.displayName,
    ]) {
      if (v) secrets.add(v);
    }
    const first = r.displayName?.split(/\s+/)[0];
    if (first && first.length > 2) secrets.add(first);
  }
  for (const s of correlation.nonInteractive) {
    secrets.add(s.user);
    for (const slice of s.slices) if (slice.ip) secrets.add(slice.ip);
  }

  it('leaves no user, IP, device, tenant, session or name in any output', () => {
    const leaks = [...secrets].filter((v) => {
      const esc = v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return new RegExp(`(?<![\\w.:-])${esc}(?![\\w:-]|\\.\\d)`, 'i').test(all);
    });
    expect(leaks).toEqual([]);
    expect(secrets.size).toBeGreaterThan(50);
  });

  it('uses the same pseudonym for a user in findings and narratives', () => {
    const spray = findings.find((f) => f.ruleId === 'SIL-009')!;
    expect(spray.context).toMatch(/against user-\d\d, succeeded/);
    expect(
      narratives.some((n) => n.startsWith(`${spray.context!.match(/user-\d\d/)![0]} · `)),
    ).toBe(true);
  });

  it('marks the report as redacted and drops file names', () => {
    expect(report).toContain('**Redacted.**');
    expect(report).not.toContain('demo-corp.csv');
    expect(kql).toContain('// Redacted: replace');
    expect(kql).toMatch(/"<user-\d\d>"/);
  });
});
