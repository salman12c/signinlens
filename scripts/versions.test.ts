import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import type { RuleMeta } from '../src/core/rules/types.ts';
import { loadRuleFiles } from '../vite/datasets-plugin.ts';
import { findMentions } from './versions.ts';

it('every version written in this repository is the one in package.json (pnpm versions)', () => {
  const { version } = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string };
  const found = findMentions('.', version).filter((m) => m.kind === 'version');
  expect(found.filter((m) => !m.ok)).toEqual([]);
  // The places people copy commands from must be among them, or this checks nothing.
  for (const file of ['package.json', 'README.md', 'SECURITY.md', 'docs/self-host.md'])
    expect(found.map((m) => m.file)).toContain(file);
});

it('hashes are only written by generators', () => {
  const files = new Set(
    findMentions('.', '0.0.0')
      .filter((m) => m.kind === 'hash')
      .map((m) => m.file),
  );
  for (const f of files)
    expect([
      'DATA_SOURCES.md',
      'data/datasets.lock.json',
      'fixtures/synthetic/manifest.json',
    ]).toContain(f);
});

it('every rule file cites at least one https source for docs/rules.md', () => {
  for (const { data } of loadRuleFiles()) {
    const r = data as RuleMeta;
    expect(r.references?.length, r.id).toBeGreaterThan(0);
    for (const ref of r.references ?? []) expect(ref.url).toMatch(/^https:\/\//);
  }
});
