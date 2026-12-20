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
  // Provisional until the IP datasets land in phase 5; then set from the first real build.
  full: 8 * 1024 * 1024,
};
const IP_DATASET_MARKERS = ['SILIP4v1', 'SILIP6v1', 'SILRNGv1'];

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
  if (edition === 'lite') {
    const html = readFileSync(path, 'latin1');
    for (const marker of IP_DATASET_MARKERS) {
      // Markers are stored base64-encoded inside the bundle, so check both forms.
      const b64 = Buffer.from(marker).toString('base64').replace(/=+$/, '');
      if (html.includes(marker) || html.includes(b64)) {
        console.error(`✗ lite contains IP dataset marker ${marker}`);
        failed = true;
      }
    }
  }
}
process.exit(failed ? 1 : 0);
