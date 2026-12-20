/**
 * Test helper: analyse the synthetic fixtures end to end (with the allowlist) and assign each
 * finding to the scenario it belongs to, using the scenario IPs and session IDs in manifest.json.
 */
import { readFileSync } from 'node:fs';
import { correlate, SessionAggregator } from '../correlate/index.ts';
import { Allowlist } from '../enrich/allowlist.ts';
import { Enricher, loadCatalogs } from '../enrich/enricher.ts';
import { loadFiles, type InputFile } from '../pipeline.ts';
import { evaluateRules, type Finding } from './index.ts';

export interface Scenario {
  title: string;
  users: string[];
  ips: string[];
  sessions: string[];
  notes: string;
}

export const manifest = JSON.parse(readFileSync('fixtures/synthetic/manifest.json', 'utf8')) as {
  scenarios: Record<string, Scenario>;
};

const file = (name: string, slot: InputFile['slot']): InputFile => ({
  name,
  slot,
  data: new Blob([readFileSync(`fixtures/synthetic/${name}`)]),
});

export async function analyseFixtures(
  opts: { allowlist?: boolean; nonInteractive?: boolean } = {},
) {
  const allowlist =
    opts.allowlist === false
      ? null
      : Allowlist.parse(readFileSync('fixtures/synthetic/allowlist.txt', 'utf8'));
  const enricher = new Enricher(await loadCatalogs(), allowlist);
  const aggregator = new SessionAggregator(enricher);
  const files = [
    file('interactive.csv', 'interactive'),
    file('interactive-authdetails.csv', 'interactive'),
  ];
  if (opts.nonInteractive !== false) {
    files.push(
      file('noninteractive.csv', 'noninteractive'),
      file('noninteractive-authdetails.csv', 'noninteractive'),
    );
  }
  const load = await loadFiles(files, { edition: 'full', nonInteractiveSink: aggregator });
  const correlation = correlate(load, aggregator, enricher);
  const result = evaluateRules(load, correlation, enricher);
  return { load, correlation, result, enricher };
}

/** Scenario a finding belongs to: the first scenario sharing an IP or session ID, else baseline. */
export function scenarioOf(f: Finding): string {
  for (const [name, s] of Object.entries(manifest.scenarios)) {
    if (name === 'baseline') continue;
    if (
      f.pivot.ips.some((ip) => s.ips.includes(ip)) ||
      f.pivot.sessionIds.some((id) => s.sessions.includes(id))
    )
      return name;
  }
  return 'baseline';
}

export function byScenario(findings: readonly Finding[]): Record<string, Finding[]> {
  const out: Record<string, Finding[]> = Object.fromEntries(
    Object.keys(manifest.scenarios).map((k) => [k, []]),
  );
  for (const f of findings) out[scenarioOf(f)]!.push(f);
  return out;
}
