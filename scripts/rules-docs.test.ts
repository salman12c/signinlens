import { readFileSync } from 'node:fs';
import { format } from 'prettier';
import { expect, it } from 'vitest';
import { renderRulesDoc } from './rules-docs.ts';

it('docs/rules.md is up to date (run pnpm rules:docs)', async () => {
  const expected = await format(renderRulesDoc(), {
    parser: 'markdown',
    ...JSON.parse(readFileSync('.prettierrc.json', 'utf8')),
  });
  expect(readFileSync('docs/rules.md', 'utf8')).toBe(expected);
});
