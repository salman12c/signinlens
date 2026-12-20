#!/usr/bin/env tsx
/** Check that every app ID in data/curated/apps.yaml appears in its cited Microsoft source. */
import { readFileSync } from 'node:fs';
import { parse } from 'yaml';

const SOURCES: Record<string, string> = {
  'known-guids':
    'https://raw.githubusercontent.com/MicrosoftDocs/entra-docs/main/.docutune/dictionaries/known-guids.json',
  mfa: 'https://raw.githubusercontent.com/MicrosoftDocs/entra-docs/main/docs/identity/authentication/concept-mandatory-multifactor-authentication.md',
  'first-party':
    'https://raw.githubusercontent.com/MicrosoftDocs/SupportArticles-docs/main/support/entra/entra-id/governance/verify-first-party-apps-sign-in.md',
};
const apps = parse(readFileSync('data/curated/apps.yaml', 'utf8')) as {
  id: string;
  name: string;
  source: string;
}[];
const texts: Record<string, string> = {};
for (const [k, url] of Object.entries(SOURCES)) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  texts[k] = (await res.text()).toLowerCase();
}
let failures = 0;
const ids = new Set<string>();
for (const app of apps) {
  if (ids.has(app.id)) {
    console.error(`✗ duplicate ${app.id}`);
    failures++;
  }
  ids.add(app.id);
  const text = texts[app.source];
  const ok = !!text && text.includes(app.id.toLowerCase());
  console.log(`${ok ? '✓' : '✗'} ${app.id} ${app.name} (${app.source})`);
  if (!ok) failures++;
}
if (failures) {
  console.error(`\n${failures} app ID(s) failed verification`);
  process.exit(1);
}
console.log(`\nAll ${apps.length} app IDs found in their Microsoft sources.`);
