/**
 * Exports: CSV formula-injection guard and quoting, Markdown escaping, KQL escaping and shape,
 * and a reviewable redacted sample report in fixtures/golden/report.md (`pnpm golden`).
 */
import { describe, expect, it } from 'vitest';
import { csvCell, findingsCsv, toCsv } from './csv.ts';
import { markdownReport, md } from './markdown.ts';
import { kqlFor, kqlString } from './kql.ts';
import type { Pivot } from '../rules/types.ts';
import { analyseFixtures } from '../rules/fixture-analysis.ts';
import { Redactor } from '../redact/redactor.ts';

describe('CSV', () => {
  it('neutralises cells that a spreadsheet would run as formulas', () => {
    for (const evil of ['=HYPERLINK("http://x")', '+1+1', '-2+3', '@SUM(A1)', '\tcmd', '\r=1']) {
      expect(csvCell(evil).replace(/^"/, '')).toMatch(/^'/);
    }
    expect(csvCell('normal text')).toBe('normal text');
    expect(csvCell(-5)).toBe('-5');
  });

  it('quotes commas, quotes and newlines', () => {
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('two\nlines')).toBe('"two\nlines"');
    expect(csvCell('=a,b')).toBe(`"'=a,b"`);
    expect(toCsv(['h'], [['x']])).toBe('\uFEFFh\r\nx\r\n');
  });
});

describe('Markdown', () => {
  it('escapes link, HTML and table syntax from the export', () => {
    expect(md('[click](javascript:alert(1)) <img src=x> a|b')).toBe(
      '\\[click\\](javascript:alert(1)) \\<img src=x\\> a\\|b',
    );
    expect(md('line\nbreak')).toBe('line break');
  });
});

describe('KQL', () => {
  const pivot: Pivot = {
    users: ["o'brien@x.example", 'a"b@x.example'],
    ips: ['203.0.113.7'],
    sessionIds: ['s-1'],
    correlationIds: [],
    tokenIds: [],
    requestIds: [],
    from: Date.UTC(2026, 10, 4, 2, 32),
    to: Date.UTC(2026, 10, 4, 3, 12),
    nonInteractive: true,
  };

  it('escapes string literals', () => {
    expect(kqlString('a"b\\c')).toBe('"a\\"b\\\\c"');
  });

  it('builds a Sentinel query over both sign-in tables', () => {
    const q = kqlFor(pivot, 'sentinel', { title: 'SIL-009 Password spray', redacted: false });
    expect(q).toContain('union withsource=Table SigninLogs, AADNonInteractiveUserSignInLogs');
    expect(q).toContain('let start = datetime(2026-11-04T01:32:00Z);');
    expect(q).toContain('let end = datetime(2026-11-04T04:12:00Z);');
    expect(q).toContain('let users = dynamic(["o\'brien@x.example", "a\\"b@x.example"]);');
    expect(q).toContain('UserPrincipalName in~ (users)');
    expect(q).toContain('IPAddress in (ips)');
    expect(q).not.toContain('correlations');
  });

  it('builds a Defender advanced hunting query', () => {
    const q = kqlFor(pivot, 'defender', { title: 'x', redacted: false });
    expect(q).toContain('EntraIdSignInEvents');
    expect(q).toContain('| where Timestamp between (start .. end)');
    expect(q).toContain('AccountUpn in~ (users)');
  });

  it('puts placeholders in angle brackets when redacted', () => {
    const q = kqlFor({ ...pivot, users: ['user-01'], ips: ['ip-02'] }, 'sentinel', {
      title: 'x',
      redacted: true,
    });
    expect(q).toContain('dynamic(["<user-01>"])');
    expect(q).toContain('// Redacted: replace');
  });
});

describe('sample report', async () => {
  const { load, correlation, result } = await analyseFixtures();
  const redactor = Redactor.fromDataset(load.interactive, correlation);
  const findings = result.findings.map((f) => redactor.finding(f));

  it('matches the reviewable golden report (redacted)', async () => {
    const report = markdownReport({
      generatedAt: Date.UTC(2026, 11, 20),
      tool: { version: '0.0.0', edition: 'full', commit: '0000000000000000', tag: null },
      first: load.interactive[0]!.timestamp,
      last: load.interactive.at(-1)!.timestamp,
      interactiveRows: load.interactive.length,
      nonInteractiveRows: correlation.nonInteractive.reduce((n, s) => n + s.count, 0),
      users: correlation.stats.users,
      files: [],
      findings,
      counts: result.counts,
      disabled: result.disabled,
      redacted: true,
    });
    await expect(report).toMatchFileSnapshot('../../../fixtures/golden/report.md');
  });

  it('writes one CSV row per finding', () => {
    const csv = findingsCsv(findings);
    expect(csv.trimEnd().split('\r\n')).toHaveLength(findings.length + 1);
  });
});
