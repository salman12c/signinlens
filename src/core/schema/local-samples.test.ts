/**
 * Optional check against real exports kept OUTSIDE the repo. Skipped unless SIL_SAMPLES_DIR
 * points at a folder of portal downloads. Real files must never be copied into fixtures/.
 */
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { analyseFile } from './coverage.ts';
import { signinKindFromFileName } from './columns.ts';
import { readHeaders } from './test-helpers.ts';

const dir = process.env.SIL_SAMPLES_DIR;

describe.skipIf(!dir)('local real exports (SIL_SAMPLES_DIR)', () => {
  const files = dir ? readdirSync(dir).filter((f) => f.toLowerCase().endsWith('.csv')) : [];
  for (const file of files) {
    it(`${file} is classified and fully mapped`, () => {
      const slot = signinKindFromFileName(file) ?? 'interactive';
      const report = analyseFile(file, readHeaders(join(dir!, file)), slot);
      expect(report.kind).not.toBe('unknown');
      if (report.kind === 'signins' || report.kind === 'authDetails') {
        expect(report.mapping.unrecognised).toEqual([]);
        expect(report.issues.filter((i) => i.level === 'error')).toEqual([]);
      }
    });
  }
});
