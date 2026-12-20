#!/usr/bin/env node
/**
 * Guard against committing real sign-in data.
 *
 *   node scripts/check-fixtures.mjs           check every tracked file (CI)
 *   node scripts/check-fixtures.mjs --staged  check staged files (pre-commit hook)
 *
 * Rules:
 *  - Spreadsheet/archive files (.csv .tsv .xlsx .xls .zip .gz .7z) may only exist in fixtures/.
 *  - fixtures/ may only contain:
 *      headers/*.csv          exactly one line (header only, no data rows)
 *      shapes/*.csv           header + at most one row of fabricated "shape" values
 *      synthetic/*.csv        must match a SHA-256 in synthetic/manifest.json, which only
 *                             scripts/generate-fixtures.ts writes (CI also regenerates and diffs)
 *      synthetic/*.txt          same rule as synthetic CSVs (the demo allowlist)
 *      synthetic/manifest.json, golden/*.json and golden/*.md (generated test snapshots), README.md, .gitkeep
 * Hooks can be skipped with --no-verify, so CI runs this too.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, existsSync } from 'node:fs';

const staged = process.argv.includes('--staged');
const git = (args, opts = {}) => execFileSync('git', args, { maxBuffer: 1 << 30, ...opts });

const files = (
  staged
    ? git(['diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z'])
    : git(['ls-files', '-z'])
)
  .toString('utf8')
  .split('\0')
  .filter(Boolean);

const read = (path) => (staged ? git(['show', `:${path}`]) : readFileSync(path));

const DATA_EXT = /\.(csv|tsv|xlsx|xls|zip|gz|7z)$/i;
const errors = [];

function recordCount(buf) {
  // Count CSV records, honouring quoted fields that span lines.
  const text = buf.toString('utf8').replace(/^\uFEFF/, '');
  let records = 0;
  let inQuotes = false;
  let sawContent = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') inQuotes = !inQuotes;
    else if (c === '\n' && !inQuotes) {
      if (sawContent) records++;
      sawContent = false;
      continue;
    } else if (c !== '\r') sawContent = true;
  }
  if (sawContent) records++;
  return records;
}

function syntheticManifest() {
  const path = 'fixtures/synthetic/manifest.json';
  try {
    const raw =
      staged && files.includes(path) ? read(path) : existsSync(path) ? readFileSync(path) : null;
    if (!raw) return null;
    return JSON.parse(raw.toString('utf8'));
  } catch {
    errors.push(`${path}: not valid JSON`);
    return null;
  }
}

let manifest;
for (const file of files) {
  const inFixtures = file.startsWith('fixtures/');
  if (!inFixtures) {
    if (DATA_EXT.test(file)) {
      errors.push(
        `${file}: data files are only allowed under fixtures/ (never commit real exports)`,
      );
    }
    continue;
  }
  const rest = file.slice('fixtures/'.length);
  if (/^headers\/[^/]+\.csv$/.test(rest)) {
    const n = recordCount(read(file));
    if (n !== 1) errors.push(`${file}: header files must contain exactly one line, found ${n}`);
  } else if (/^shapes\/[^/]+\.csv$/.test(rest)) {
    const n = recordCount(read(file));
    if (n > 2)
      errors.push(
        `${file}: shape files may hold the header plus one fabricated row, found ${n} records`,
      );
  } else if (/^synthetic\/[^/]+\.(csv|txt)$/.test(rest)) {
    manifest ??= syntheticManifest() ?? { files: {} };
    const hash = createHash('sha256').update(read(file)).digest('hex');
    const name = rest.slice('synthetic/'.length);
    if (manifest.files?.[name] !== hash) {
      errors.push(
        `${file}: not produced by scripts/generate-fixtures.ts (hash missing from manifest)`,
      );
    }
  } else if (
    !/^synthetic\/manifest\.json$/.test(rest) &&
    !/^golden\/[^/]+\.(json|md)$/.test(rest) &&
    !/^(README\.md|[^/]+\/\.gitkeep|\.gitkeep)$/.test(rest)
  ) {
    errors.push(`${file}: not an allowed fixture path (see scripts/check-fixtures.mjs)`);
  }
}

if (errors.length) {
  console.error('Fixture guard failed. Real sign-in data must never be committed.\n');
  for (const e of errors) console.error(`  ✗ ${e}`);
  process.exit(1);
}
console.log(`Fixture guard: ${files.length} ${staged ? 'staged' : 'tracked'} file(s) OK`);
