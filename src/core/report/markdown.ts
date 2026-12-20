/**
 * Markdown report of one analysis: what was loaded, findings by severity, and each finding with
 * its score breakdown, evidence, KQL and references. Values from the export are escaped so a
 * crafted user agent or name can't inject links, HTML or table breaks into the report.
 */
import { LIMITS_NOTICE } from './notice.ts';
import type { DisabledRule, Finding } from '../rules/types.ts';
import { SEVERITIES, SEVERITY_BASE, type Severity } from '../rules/scoring.ts';
import { kqlFor } from './kql.ts';

export interface ReportInput {
  generatedAt: number;
  tool: { version: string; edition: string; commit: string; tag: string | null };
  first: number | null;
  last: number | null;
  interactiveRows: number;
  nonInteractiveRows: number;
  users: number;
  files: { name: string; rows: number }[];
  findings: readonly Finding[];
  counts: Record<Severity, number>;
  disabled: readonly DisabledRule[];
  /** Findings were redacted (pseudonyms) before being passed in. */
  redacted: boolean;
}

const SEVERITY_LABEL: Record<Severity, string> = {
  high: 'High',
  medium: 'Medium',
  low: 'Low',
  info: 'Info',
};

/** Escapes Markdown and HTML metacharacters in text that came from the export. */
export function md(s: string): string {
  return s
    .replace(/[\\`*_[\]<>|#]/g, (c) => `\\${c}`)
    .replace(/\r?\n/g, ' ')
    .replace(/^([+-]|\d+\.)\s/, '\\$1 ');
}

const utc = (t: number | null) =>
  t === null
    ? 'unknown'
    : new Date(t)
        .toISOString()
        .replace('T', ' ')
        .replace(/:\d\d\.\d{3}Z$/, ' UTC');

function findingSection(f: Finding, n: number, redacted: boolean): string {
  const out: string[] = [];
  out.push(`### ${n}. ${SEVERITY_LABEL[f.severity]} ${f.score}: ${f.ruleId} ${md(f.title)}`);
  out.push('');
  const who = f.user ?? (f.users.length ? `${f.users.length} users` : 'unknown user');
  out.push(
    `**User:** ${md(who)} · **When:** ${utc(f.first)}${f.last !== f.first ? ` to ${utc(f.last)}` : ''} · **Confidence:** ${f.confidence}`,
  );
  out.push('');
  out.push(md(f.summary));
  out.push('');
  out.push(md(f.explanation));
  if (f.confidenceNote) out.push('', `*Confidence note:* ${md(f.confidenceNote)}`);
  out.push('', '**Why this score**', '');
  out.push('| | Points |', '|---|---:|');
  out.push(`| Base (${f.baseSeverity}) | ${SEVERITY_BASE[f.baseSeverity]} |`);
  for (const m of f.modifiers)
    out.push(`| ${md(m.label)} | ${m.weight > 0 ? '+' : '−'}${Math.abs(m.weight)} |`);
  out.push(`| **Score (0–100)** | **${f.score}** |`);
  if (f.evidence.length) {
    out.push('', '**Evidence**', '', '| | |', '|---|---|');
    for (const e of f.evidence) out.push(`| ${md(e.label)} | ${md(e.value)} |`);
  }
  if (f.falsePositives.length) {
    out.push('', '**Could also be**', '');
    for (const fp of f.falsePositives) out.push(`- ${md(fp)}`);
  }
  out.push('', '**KQL (Microsoft Sentinel)**', '', '```kql');
  out.push(
    kqlFor(f.pivot, 'sentinel', { title: `${f.ruleId} ${f.title}`, redacted }).replace(
      /```/g,
      "'''",
    ),
  );
  out.push('```');
  if (f.references.length) {
    out.push('', '**References**', '');
    // Reference URLs come from the bundled rule files, not from the export.
    for (const r of f.references) out.push(`- [${md(r.title)}](${r.url})`);
  }
  return out.join('\n');
}

export function markdownReport(input: ReportInput): string {
  const t = input.tool;
  const out: string[] = ['# SignInLens report', ''];
  out.push(
    `Generated ${utc(input.generatedAt)} by SignInLens ${md(t.tag ?? t.version)} (${t.edition} edition, commit ${t.commit.slice(0, 12)}), offline in the browser.`,
  );
  if (input.redacted) {
    out.push(
      '',
      '> **Redacted.** Users, IP addresses, devices, tenants and session IDs are replaced with pseudonyms (user-01, ip-07…). The same pseudonym means the same value throughout this report.',
    );
  }
  out.push('', '## What was analysed', '');
  out.push(`- Time covered: ${utc(input.first)} to ${utc(input.last)}`);
  out.push(`- Interactive sign-ins: ${input.interactiveRows.toLocaleString('en-GB')}`);
  out.push(
    `- Background (non-interactive) token requests: ${input.nonInteractiveRows.toLocaleString('en-GB')}`,
  );
  out.push(`- Users: ${input.users.toLocaleString('en-GB')}`);
  if (!input.redacted && input.files.length) {
    out.push(
      `- Files: ${input.files.map((f) => `${md(f.name)} (${f.rows.toLocaleString('en-GB')} rows)`).join(', ')}`,
    );
  }

  out.push('', '## Findings', '', '| Severity | Findings |', '|---|---:|');
  for (const s of [...SEVERITIES].reverse())
    out.push(`| ${SEVERITY_LABEL[s]} | ${input.counts[s]} |`);

  const ranked = input.findings.filter((f) => f.severity !== 'info');
  const info = input.findings.filter((f) => f.severity === 'info');
  if (!input.findings.length) {
    out.push('', 'Nothing stood out in the loaded data under the rules that could run.');
  }
  let n = 0;
  for (const f of ranked) out.push('', findingSection(f, ++n, input.redacted));
  if (info.length) {
    out.push('', '## Informational', '', '| Rule | User | When | Summary |', '|---|---|---|---|');
    for (const f of info) {
      out.push(
        `| ${f.ruleId} | ${md(f.user ?? `${f.users.length} users`)} | ${utc(f.first)} | ${md(f.summary)} |`,
      );
    }
  }

  if (input.disabled.length) {
    out.push('', '## Rules that could not run', '');
    for (const d of input.disabled) out.push(`- **${d.ruleId} ${md(d.title)}:** ${md(d.reason)}`);
  }

  out.push(
    '',
    '## What the export can’t show',
    '',
    '- Which Conditional Access policy applied: the export has the overall result only.',
    '- Anything outside the loaded time range, or from logs that weren’t loaded.',
    '- Whether the person behind a sign-in was the account owner. Findings describe patterns that are *consistent with* an attack, not proof of one.',
    '',
    '---',
    '',
    LIMITS_NOTICE,
    '',
    'Not affiliated with or endorsed by Microsoft.',
    '',
  );
  return out.join('\n');
}
