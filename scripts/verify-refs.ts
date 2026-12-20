#!/usr/bin/env tsx
/**
 * Check that every reference URL in rules/*.yaml still resolves (HTTP 200, no redirect to a
 * different page). Run weekly by the data-refresh workflow and before releases.
 */
import { loadRuleFiles } from '../vite/datasets-plugin.ts';

const refs = new Map<string, string[]>();
for (const { data } of loadRuleFiles()) {
  const r = data as { id: string; references?: { url: string }[] };
  for (const { url } of r.references ?? []) refs.set(url, [...(refs.get(url) ?? []), r.id]);
}
let failed = 0;
for (const [url, ids] of refs) {
  try {
    const res = await fetch(url, {
      redirect: 'follow',
      headers: { 'user-agent': 'signinlens-ref-check' },
    });
    const moved = res.url.replace(/\/$/, '') !== url.replace(/\/$/, '');
    if (res.status !== 200 || moved) {
      failed++;
      console.error(
        `✗ ${url} → ${res.status}${moved ? ` (now ${res.url})` : ''} [${ids.join(', ')}]`,
      );
    } else console.log(`✓ ${url}`);
  } catch (err) {
    failed++;
    console.error(`✗ ${url} → ${String(err)} [${ids.join(', ')}]`);
  }
}
console.log(`${refs.size - failed} of ${refs.size} reference URLs OK`);
process.exit(failed ? 1 : 0);
