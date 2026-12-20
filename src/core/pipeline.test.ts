import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadFiles, SummarySink, type InputFile } from './pipeline.ts';
import type { SignInRecord } from './parse/record.ts';
import { AUTH } from './parse/auth-flags.ts';

const file = (path: string, name: string, slot: InputFile['slot']): InputFile => ({
  name,
  slot,
  data: new Blob([readFileSync(path)]),
});

describe('loadFiles with the shape fixtures', () => {
  it('builds typed canonical records', async () => {
    const result = await loadFiles(
      [file('fixtures/shapes/interactive.csv', 'InteractiveSignIns_x.csv', 'interactive')],
      {
        edition: 'full',
      },
    );
    expect(result.cancelled).toBe(false);
    expect(result.interactive).toHaveLength(1);
    const r = result.interactive[0]!;
    expect(r).toMatchObject({
      slot: 'interactive',
      row: 1,
      timestamp: Date.UTC(2026, 0, 5, 9, 14, 22),
      status: 'success',
      errorCode: null,
      failureReason: null, // "Other." on success is dropped
      upn: 'alex@contoso-shape.example',
      ip: '2001:db8:1:2::10',
      asn: 2856,
      compliant: false,
      managed: false,
      authProtocol: null, // "none"
      appId: 'c44b4083-3bb0-49c1-b47d-974e53cbdf3c',
      conditionalAccessStatus: 'Not Applied',
      tokenProtectionSessionStatusCode: 1002,
      latencyMs: 118,
      geo: { city: 'London', region: 'Greater London', country: 'GB' },
    });
    expect(result.files[0]).toMatchObject({ loaded: true, rows: 1, duplicates: 0 });
    expect(result.files[0]!.problems).toEqual({ timestamp: 0, ip: 0, asn: 0, guid: 0 });
  });

  it('sends non-interactive rows to the sink, joins AuthDetails and drops duplicates across files', async () => {
    // AuthDetails is dropped last but processed before the sign-ins, so its flags reach the sink.
    const flags: number[] = [];
    const sink = new (class extends SummarySink {
      override add(r: SignInRecord, f = 0) {
        super.add(r);
        flags.push(f);
      }
    })();
    const result = await loadFiles(
      [
        file('fixtures/shapes/noninteractive.csv', 'NonInteractiveSignIns_a.csv', 'noninteractive'),
        file('fixtures/shapes/noninteractive.csv', 'NonInteractiveSignIns_b.csv', 'noninteractive'),
        file(
          'fixtures/shapes/authdetails.csv',
          'NonInteractiveSignIns_AuthDetails_a.csv',
          'noninteractive',
        ),
      ],
      { edition: 'lite', nonInteractiveSink: sink },
    );
    expect(sink.count).toBe(1);
    expect(result.files[1]).toMatchObject({ rows: 0, duplicates: 1 });
    expect(result.interactive).toEqual([]);
    // Non-interactive AuthDetails are kept only as flags ("Previously satisfied" here).
    expect(flags).toEqual([AUTH.PREVIOUSLY_SATISFIED]);
    expect(result.authDetails.size).toBe(0);
    expect(result.unmatchedNonInteractiveAuthDetails).toBe(0);
    expect(result.coverage.hasAuthDetails).toBe(true);
  });

  it('skips out-of-scope files and counts unreadable values', async () => {
    const shape = readFileSync('fixtures/shapes/interactive.csv', 'utf8');
    const broken = shape
      .replace('2026-01-05T09:14:22Z', '05/01/2026 09:14')
      .replace('2001:db8:1:2::10', 'not-an-ip');
    const result = await loadFiles(
      [
        { name: 'InteractiveSignIns_x.csv', slot: 'interactive', data: new Blob([broken]) },
        file('fixtures/headers/serviceprincipal.csv', 'ApplicationSignIns_x.csv', 'interactive'),
      ],
      { edition: 'full' },
    );
    expect(result.files[0]!.problems).toMatchObject({ timestamp: 1, ip: 1 });
    expect(result.interactive[0]!.timestamp).toBeNull();
    expect(result.files[1]).toMatchObject({ kind: 'servicePrincipal', loaded: false });
  });
});
