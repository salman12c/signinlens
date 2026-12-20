import { describe, expect, it } from 'vitest';
import { lastRecordEnd, readHeaderRow, streamCsv } from './csv-stream.ts';

async function collect(blob: Blob, batchChars = 16) {
  const rows: string[][] = [];
  let header: string[] = [];
  const progress: number[] = [];
  const result = await streamCsv(
    blob,
    {
      onHeader: (h) => {
        header = h;
      },
      onRows: (r) => rows.push(...r),
      onProgress: (done, total) => progress.push(done / total),
    },
    { batchChars },
  );
  return { header, rows, result, progress };
}

describe('lastRecordEnd', () => {
  it('ignores newlines inside quotes', () => {
    expect(lastRecordEnd('a,b\n"x\ny",z')).toBe(4);
    expect(lastRecordEnd('a,"b\n')).toBe(0);
  });
});

describe('streamCsv', () => {
  it('strips the BOM, keeps quoted newlines and commas, handles CRLF', async () => {
    const csv = '\uFEFFA,B\r\n1,"two, with comma"\r\n3,"multi\r\nline"\r\n';
    const { header, rows } = await collect(new Blob([csv]), 4);
    expect(header).toEqual(['A', 'B']);
    expect(rows).toEqual([
      ['1', 'two, with comma'],
      ['3', 'multi\r\nline'],
    ]);
  });

  it('never splits a multi-byte character across chunks', async () => {
    const names = ['Zoë', 'Łukasz', '中村', 'José'];
    const csv = `Name\n${names
      .map((n) => `${n}\n`)
      .join('')
      .repeat(200)}`;
    const bytes = new TextEncoder().encode(csv);
    // Feed the bytes one at a time so every character boundary is exercised.
    const parts = Array.from(bytes, (b) => new Uint8Array([b]));
    const { rows } = await collect(new Blob(parts), 7);
    expect(rows).toHaveLength(800);
    expect(rows.slice(0, 4).map((r) => r[0])).toEqual(names);
    expect(rows.flat().some((v) => v.includes('\uFFFD'))).toBe(false);
  });

  it('reports progress up to 100%', async () => {
    const csv = `A\n${'x\n'.repeat(1000)}`;
    const { progress, rows } = await collect(new Blob([csv]), 100);
    expect(rows).toHaveLength(1000);
    expect(progress.at(-1)).toBe(1);
  });

  it('stops when cancelled', async () => {
    const controller = new AbortController();
    const csv = `A\n${'row\n'.repeat(50_000)}`;
    let seen = 0;
    const result = await streamCsv(
      new Blob([csv]),
      {
        onHeader: () => true,
        onRows: (r) => {
          seen += r.length;
          if (seen > 1000) controller.abort();
        },
      },
      { signal: controller.signal, batchChars: 1000 },
    );
    expect(result.aborted).toBe(true);
    expect(result.rows).toBeLessThan(50_000);
  });

  it('gives up on an unterminated quote instead of buffering the whole file', async () => {
    const csv = `A\n"${'x'.repeat(5000)}`;
    const result = await streamCsv(
      new Blob([csv]),
      { onHeader: () => true, onRows: () => {} },
      {
        batchChars: 100,
        maxRecordChars: 1000,
      },
    );
    expect(result.fatal).toMatch(/unclosed quote/);
  });

  it('readHeaderRow reads only the first line', async () => {
    expect(
      await readHeaderRow(new Blob(['\uFEFFDate (UTC),Status\n2026-01-01T00:00:00Z,Success\n'])),
    ).toEqual(['Date (UTC)', 'Status']);
  });
});
