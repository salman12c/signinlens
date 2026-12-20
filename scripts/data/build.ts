#!/usr/bin/env tsx
/**
 * Fetch every upstream dataset, compile it and write data/build/<id>.bin.gz plus
 * data/build/manifest.json. Build-time only: the app never fetches anything.
 *
 *   pnpm data:build              fetch everything fresh
 *   SIL_DATA_CACHE=1 pnpm data:build   reuse data/build/.cache downloads (development)
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { BUILD_DIR, sha256, type DatasetMeta } from './lib.ts';
import { compileErrors } from './compile-errors.ts';
import { compileGeo } from './compile-geo.ts';
import { compileIpAsn } from './compile-ipasn.ts';
import { compileTor } from './compile-tor.ts';
import { compileX4bnet } from './compile-x4bnet.ts';

type Compiled = { meta: Omit<DatasetMeta, 'file' | 'sha256' | 'bytes'>; blob: Buffer };

async function main() {
  mkdirSync(BUILD_DIR, { recursive: true });
  const results: Compiled[] = [];
  const step = async (label: string, fn: () => Promise<Compiled | Compiled[]>) => {
    process.stdout.write(`${label}… `);
    const out = await fn();
    const list = Array.isArray(out) ? out : [out];
    results.push(...list);
    console.log(
      list
        .map(
          (r) =>
            `${r.meta.id} ${JSON.stringify(r.meta.counts)} ${(r.blob.length / 1024).toFixed(0)} KB`,
        )
        .join('; '),
    );
  };
  await step('error codes', compileErrors);
  await step('X4BNet ASN lists', compileX4bnet);
  await step('GeoNames', compileGeo);
  await step('IPtoASN', async () => {
    const r = await compileIpAsn();
    return [r.ipasn, r.names];
  });
  await step('Tor exits', compileTor);

  const datasets: DatasetMeta[] = results.map(({ meta, blob }) => {
    const file = `${meta.id}.bin.gz`;
    writeFileSync(`${BUILD_DIR}/${file}`, blob);
    return { ...meta, file, sha256: sha256(blob), bytes: blob.length };
  });
  datasets.sort((a, b) => a.id.localeCompare(b.id));
  writeFileSync(`${BUILD_DIR}/manifest.json`, `${JSON.stringify({ datasets }, null, 2)}\n`);
  console.log(`wrote ${datasets.length} datasets to ${BUILD_DIR}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
