#!/usr/bin/env tsx
/**
 * Download the datasets pinned in data/datasets.lock.json from their GitHub release and verify
 * every SHA-256. Builds use this, so a tag always pins both code and data. Files already present
 * with the right hash are kept (works offline after the first pull).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { BUILD_DIR, download, sha256, type DatasetMeta } from './lib.ts';

export interface DataLock {
  repo: string;
  release: string;
  created: string;
  datasets: DatasetMeta[];
}

const lock = JSON.parse(readFileSync('data/datasets.lock.json', 'utf8')) as DataLock;
mkdirSync(BUILD_DIR, { recursive: true });
for (const d of lock.datasets) {
  const path = `${BUILD_DIR}/${d.file}`;
  if (existsSync(path) && sha256(readFileSync(path)) === d.sha256) {
    console.log(`✓ ${d.file} (cached)`);
    continue;
  }
  const buf = await download(
    `https://github.com/${lock.repo}/releases/download/${lock.release}/${d.file}`,
  );
  const actual = sha256(buf);
  if (actual !== d.sha256) {
    console.error(`✗ ${d.file}: sha256 ${actual} does not match the lock (${d.sha256})`);
    process.exit(1);
  }
  writeFileSync(path, buf);
  console.log(`✓ ${d.file} ${(buf.length / 1024).toFixed(0)} KB`);
}
writeFileSync(
  `${BUILD_DIR}/manifest.json`,
  `${JSON.stringify({ datasets: lock.datasets }, null, 2)}\n`,
);
console.log(`datasets from release ${lock.release} ready in ${BUILD_DIR}`);
