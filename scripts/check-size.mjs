#!/usr/bin/env node
/**
 * Size and content budget for the built single-file HTML.
 *  - lite must stay under its budget and must not contain any IP range dataset.
 *  - full has a budget too, so dataset growth is a conscious decision.
 * Every compiled IP dataset begins with a magic marker (see scripts/data/*), which is what
 * the lite check looks for.
 */
import { readFileSync, statSync, existsSync } from 'node:fs';

const BUDGETS = {
  lite: 1.5 * 1024 * 1024,
  // First real build with all datasets: 4.51 MB (2026-12-20). ~33% headroom for data growth.
  full: 6 * 1024 * 1024,
};
// Plain-text markers emitted next to each full-only dataset (vite/datasets-plugin.ts).
const IP_DATASET_MARKERS = [
  'SIL-DATASET-IPASN-v1',
  'SIL-DATASET-ASNNAMES-v1',
  'SIL-DATASET-TOR-v1',
];

const which = process.argv.slice(2);
const editions = which.length ? which : ['full', 'lite'];
let failed = false;

for (const edition of editions) {
  const path = `dist/${edition}/index.html`;
  if (!existsSync(path)) {
    console.error(`✗ ${path} missing; run pnpm build:${edition}`);
    failed = true;
    continue;
  }
  const size = statSync(path).size;
  const mb = (n) => (n / 1024 / 1024).toFixed(2) + ' MB';
  if (size > BUDGETS[edition]) {
    console.error(`✗ ${edition}: ${mb(size)} exceeds budget ${mb(BUDGETS[edition])}`);
    failed = true;
  } else {
    console.log(`✓ ${edition}: ${mb(size)} (budget ${mb(BUDGETS[edition])})`);
  }
  const html = readFileSync(path, 'latin1');
  for (const marker of IP_DATASET_MARKERS) {
    const present = html.includes(marker);
    if (edition === 'lite' && present) {
      console.error(`✗ lite contains IP dataset ${marker}`);
      failed = true;
    }
    // The full build must contain them, or this check proves nothing.
    if (edition === 'full' && !present) {
      console.error(`✗ full is missing IP dataset ${marker}`);
      failed = true;
    }
  }
  if (edition === 'lite') console.log('✓ lite contains no IP datasets');
}
process.exit(failed ? 1 : 0);
