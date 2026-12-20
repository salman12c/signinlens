#!/usr/bin/env tsx
/**
 * Markdown summary of what changed between the locked datasets and a fresh data/build, for the
 * weekly data-refresh PR: count changes for every dataset, and exact added/removed entries for
 * the list-shaped ones (X4BNet ASNs, Tor exits).
 */
import { readFileSync } from 'node:fs';
import { BUILD_DIR, download, gunzipSync, type DatasetMeta } from './lib.ts';

const lock = JSON.parse(readFileSync('data/datasets.lock.json', 'utf8')) as {
  repo: string;
  release: string;
  datasets: DatasetMeta[];
};
const fresh = (
  JSON.parse(readFileSync(`${BUILD_DIR}/manifest.json`, 'utf8')) as { datasets: DatasetMeta[] }
).datasets;
const old = new Map(lock.datasets.map((d) => [d.id, d]));

async function oldBlob(d: DatasetMeta): Promise<string> {
  const buf = await download(
    `https://github.com/${lock.repo}/releases/download/${lock.release}/${d.file}`,
  );
  return gunzipSync(buf).toString('utf8');
}
const setDiff = (a: Iterable<string | number>, b: Iterable<string | number>) => {
  const A = new Set(a);
  const B = new Set(b);
  return {
    added: [...B].filter((x) => !A.has(x)).length,
    removed: [...A].filter((x) => !B.has(x)).length,
  };
};

const rows: string[] = ['| Dataset | Before | After | Change |', '| --- | --- | --- | --- |'];
for (const d of fresh) {
  const o = old.get(d.id);
  const fmt = (c?: Record<string, number>) =>
    c
      ? Object.entries(c)
          .map(([k, v]) => `${k} ${v}`)
          .join(', ')
      : '(new)';
  let change = o?.sha256 === d.sha256 ? 'unchanged' : 'updated';
  if (o && o.sha256 !== d.sha256 && (d.id === 'asn-x4bnet' || d.id === 'tor-exits')) {
    const before = JSON.parse(await oldBlob(o));
    const after = JSON.parse(gunzipSync(readFileSync(`${BUILD_DIR}/${d.file}`)).toString('utf8'));
    if (d.id === 'tor-exits') {
      const s = setDiff(before.ips, after.ips);
      change = `+${s.added} / −${s.removed} exits`;
    } else {
      const v = setDiff(before.vpn, after.vpn);
      const dc = setDiff(before.datacenter, after.datacenter);
      change = `VPN +${v.added}/−${v.removed}, datacenter +${dc.added}/−${dc.removed}`;
    }
  }
  rows.push(`| ${d.id} | ${fmt(o?.counts)} | ${fmt(d.counts)} | ${change} |`);
}
console.log(rows.join('\n'));
