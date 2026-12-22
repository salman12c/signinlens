import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { checkFile, columnsFound } from './check-file.ts';

const header = (name: string) => new Blob([readFileSync(`fixtures/headers/${name}.csv`)]);

describe('quick file check', () => {
  it('recognises each export and which kind its name says it is', async () => {
    const cases = [
      ['InteractiveSignIns_2026-12-19.csv', 'interactive', 'signins', 'interactive'],
      ['NonInteractiveSignIns_2026-12-19.csv', 'noninteractive', 'signins', 'noninteractive'],
      [
        'InteractiveSignIns_AuthDetails.csv',
        'interactive-authdetails',
        'authDetails',
        'interactive',
      ],
      [
        'NonInteractiveSignIns_AuthDetails.csv',
        'noninteractive-authdetails',
        'authDetails',
        'noninteractive',
      ],
    ] as const;
    for (const [name, file, kind, slot] of cases)
      expect(await checkFile(name, header(file), 'full')).toEqual({
        ok: true,
        kind,
        slot,
        named: true,
      });
  });

  it('says when the name of a renamed file gives no hint', async () => {
    expect(await checkFile('monday.csv', header('noninteractive'), 'full')).toEqual({
      ok: true,
      kind: 'signins',
      slot: 'interactive',
      named: false,
    });
  });

  it.each(['serviceprincipal', 'managedidentity'])('refuses %s exports', async (name) => {
    const r = await checkFile('x.csv', header(name), 'full');
    expect(r).toMatchObject({ ok: false });
    expect(!r.ok && r.reason).toContain('service principal or managed identity');
    expect(!r.ok && r.columns.length).toBeGreaterThan(5);
  });

  it('refuses other files and reports the columns it found', async () => {
    const other = await checkFile('people.csv', new Blob(['Name,Age\nSam,40\n']), 'full');
    expect(other).toEqual({ ok: false, reason: null, columns: ['Name', 'Age'] });
    const xlsx = new Blob([new Uint8Array([0x50, 0x4b, 3, 4, 0, 255, 10, 7])]);
    expect(await checkFile('book.xlsx', xlsx, 'full')).toMatchObject({
      ok: false,
      reason: "It isn't a CSV file.",
      columns: [],
    });
    expect(await checkFile('empty.csv', new Blob([]), 'full')).toMatchObject({
      reason: 'It has no header row.',
    });
    const broken = { slice: () => ({ arrayBuffer: () => Promise.reject(new Error('gone')) }) };
    expect(await checkFile('folder', broken as unknown as Blob, 'full')).toMatchObject({
      reason: "The file couldn't be read.",
    });
  });

  it('takes a range pack in the full edition only', async () => {
    const pack = new Blob(['# signinlens-range-pack v1 2026-12-01\n198.51.100.0/24\tcloud\tX\n']);
    expect(await checkFile('pack.txt', pack, 'full')).toMatchObject({
      ok: true,
      kind: 'rangePack',
    });
    expect(await checkFile('pack.txt', pack, 'lite')).toMatchObject({ ok: false });
  });

  it('shortens long column lists', () => {
    expect(columnsFound(['A', 'B'])).toBe('Columns found: A, B.');
    expect(columnsFound(['A', 'B', 'C'], 2)).toBe('Columns found: A, B and 1 more.');
    expect(columnsFound(['x'.repeat(90)])).toHaveLength('Columns found: .'.length + 40);
  });

  it('reads only the start of the file, whatever its size', async () => {
    const head = readFileSync('fixtures/headers/interactive.csv');
    const reads: number[] = [];
    const huge = {
      size: 5e9,
      slice: (from: number, to: number) => {
        reads.push(to - from);
        return new Blob([head]);
      },
      stream: () => {
        throw new Error('the whole file must not be read');
      },
    };
    expect((await checkFile('a.csv', huge as unknown as Blob, 'full')).ok).toBe(true);
    expect(reads).toEqual([256 * 1024]);
  });
});
