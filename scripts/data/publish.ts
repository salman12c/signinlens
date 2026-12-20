#!/usr/bin/env tsx
/**
 * Publish data/build as a GitHub release "data-YYYY-MM-DD" (not marked latest, so app releases
 * stay "latest") and point data/datasets.lock.json at it. Needs the gh CLI with write access.
 * Used by the weekly data workflow; can also be run by hand.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { BUILD_DIR, today, type DatasetMeta } from './lib.ts';

const repo = process.env.GITHUB_REPOSITORY ?? 'salman12c/signinlens';
const { datasets } = JSON.parse(readFileSync(`${BUILD_DIR}/manifest.json`, 'utf8')) as {
  datasets: DatasetMeta[];
};
const gh = (args: string[]) =>
  execFileSync('gh', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim();

const existing = new Set(
  gh([
    'release',
    'list',
    '--repo',
    repo,
    '--limit',
    '200',
    '--json',
    'tagName',
    '--jq',
    '.[].tagName',
  ]).split('\n'),
);
let tag = `data-${today()}`;
for (let n = 2; existing.has(tag); n++) tag = `data-${today()}-${n}`;

const notes = [
  'Compiled datasets for SignInLens builds (build-time only; the app never fetches anything).',
  'Pinned by `data/datasets.lock.json`; `pnpm data:pull` verifies every SHA-256.',
  '',
  '| Dataset | Licence | Retrieved | Counts | SHA-256 |',
  '| --- | --- | --- | --- | --- |',
  ...datasets.map(
    (d) =>
      `| ${d.id} | ${d.licence} | ${d.retrieved} | ${Object.entries(d.counts)
        .map(([k, v]) => `${k}: ${v}`)
        .join(', ')} | \`${d.sha256.slice(0, 16)}…\` |`,
  ),
].join('\n');

gh([
  'release',
  'create',
  tag,
  '--repo',
  repo,
  '--title',
  `Datasets ${tag.slice(5)}`,
  '--notes',
  notes,
  '--latest=false',
  ...datasets.map((d) => `${BUILD_DIR}/${d.file}`),
]);
writeFileSync(
  'data/datasets.lock.json',
  `${JSON.stringify({ repo, release: tag, created: today(), datasets }, null, 2)}\n`,
);
console.log(`published ${tag} and updated data/datasets.lock.json`);
