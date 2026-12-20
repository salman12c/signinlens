#!/usr/bin/env tsx
/**
 * Check every ASN in data/curated/asn-classes.yaml against RIPEstat's registry data. Fails if a
 * holder name no longer contains the entry's `expect` text, so a renumbered or re-assigned ASN
 * can't silently keep its class. Writes data/curated/asn-verification.json as the record.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { parse } from 'yaml';

interface Entry {
  asn: number;
  name: string;
  class: string;
  expect: string;
}

const entries = parse(readFileSync('data/curated/asn-classes.yaml', 'utf8')) as Entry[];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function holder(asn: number): Promise<string> {
  for (let attempt = 0; attempt < 6; attempt++) {
    const res = await fetch(
      `https://stat.ripe.net/data/as-overview/data.json?resource=AS${asn}&sourceapp=signinlens`,
    );
    if (res.ok) {
      const json = (await res.json()) as { data?: { holder?: string } };
      if (json.data?.holder) return json.data.holder;
    }
    await sleep(2000 * (attempt + 1));
  }
  throw new Error(`RIPEstat lookup failed for AS${asn}`);
}

const results: Record<string, { holder: string; ok: boolean }> = {};
let failures = 0;
const seen = new Set<number>();
for (const e of entries) {
  if (seen.has(e.asn)) {
    console.error(`✗ AS${e.asn} listed twice`);
    failures++;
    continue;
  }
  seen.add(e.asn);
  const h = await holder(e.asn);
  const ok = h.toLowerCase().includes(e.expect.toLowerCase());
  results[e.asn] = { holder: h, ok };
  console.log(`${ok ? '✓' : '✗'} AS${e.asn} ${e.class.padEnd(24)} ${h}`);
  if (!ok) failures++;
  await sleep(400);
}
writeFileSync(
  'data/curated/asn-verification.json',
  `${JSON.stringify({ source: 'RIPEstat as-overview', verified: new Date().toISOString().slice(0, 10), results }, null, 2)}\n`,
);
if (failures) {
  console.error(`\n${failures} ASN(s) failed verification`);
  process.exit(1);
}
console.log(`\nAll ${entries.length} ASNs verified.`);
