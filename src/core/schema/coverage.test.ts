import { describe, expect, it } from 'vitest';
import { analyseFile, buildCoverage } from './coverage.ts';
import { normaliseHeader } from './columns.ts';
import { readHeaders } from './test-helpers.ts';

const H = (name: string) => readHeaders(`fixtures/headers/${name}.csv`);
const without = (headers: string[], ...names: string[]) =>
  headers.filter((h) => !names.map(normaliseHeader).includes(normaliseHeader(h)));

describe('coverage report', () => {
  it('full export: everything available, nothing missing', () => {
    const report = buildCoverage(
      [analyseFile('InteractiveSignIns_2026-12-19.csv', H('interactive'), 'interactive')],
      'lite',
    );
    expect(report.missing).toEqual([]);
    expect(report.unrecognised).toEqual([]);
    expect(report.capabilities.every((c) => c.status === 'available')).toBe(true);
    expect(report.hasNonInteractive).toBe(false);
  });

  it('missing ASN column: full falls back to IP lookup, lite disables', () => {
    const headers = without(H('interactive'), 'Autonomous system number');
    const files = [analyseFile('a.csv', headers, 'interactive')];
    const full = buildCoverage(files, 'full').capabilities.find(
      (c) => c.id === 'asn-classification',
    )!;
    const lite = buildCoverage(files, 'lite').capabilities.find(
      (c) => c.id === 'asn-classification',
    )!;
    expect(full).toMatchObject({ status: 'degraded' });
    expect(full.reason).toBe(
      'No ASN column found: VPN/hosting classification falls back to IP lookup.',
    );
    expect(lite).toMatchObject({ status: 'disabled' });
    expect(lite.reason).toMatch(/is disabled/);
  });

  it('requiresAny: token linking survives losing one of its two columns', () => {
    const one = buildCoverage(
      [analyseFile('a.csv', without(H('interactive'), 'Session ID'), 'interactive')],
      'full',
    );
    expect(one.capabilities.find((c) => c.id === 'token-linking')!.status).toBe('available');
    expect(one.capabilities.find((c) => c.id === 'sessions')!.status).toBe('degraded');
    const none = buildCoverage(
      [
        analyseFile(
          'a.csv',
          without(H('interactive'), 'Session ID', 'Unique token identifier'),
          'interactive',
        ),
      ],
      'full',
    );
    expect(none.capabilities.find((c) => c.id === 'token-linking')!.status).toBe('degraded');
  });

  it('warns when the file name suggests the other slot', () => {
    const r = analyseFile(
      'NonInteractiveSignIns_2026-12-19.csv',
      H('noninteractive'),
      'interactive',
    );
    expect(r.issues.map((i) => i.code)).toEqual(['slot-mismatch']);
  });

  it('rejects service principal exports with a clear message', () => {
    const r = analyseFile(
      'ApplicationSignIns_2026-12-19.csv',
      H('serviceprincipal'),
      'interactive',
    );
    expect(r.kind).toBe('servicePrincipal');
    expect(r.issues[0]).toMatchObject({ level: 'error', code: 'service-principal' });
  });

  it('accepts AuthDetails companions in either slot', () => {
    const files = [
      analyseFile('InteractiveSignIns_x.csv', H('interactive'), 'interactive'),
      analyseFile(
        'NonInteractiveSignIns_AuthDetails_x.csv',
        H('noninteractive-authdetails'),
        'noninteractive',
      ),
      analyseFile('NonInteractiveSignIns_x.csv', H('noninteractive'), 'noninteractive'),
    ];
    const report = buildCoverage(files, 'full');
    expect(report.hasAuthDetails).toBe(true);
    expect(report.hasNonInteractive).toBe(true);
    expect(files.flatMap((f) => f.issues)).toEqual([]);
  });

  it('handles empty and unknown files without throwing', () => {
    expect(analyseFile('blank.csv', [], 'interactive').issues[0]!.code).toBe('empty');
    expect(analyseFile('people.csv', ['name', 'email'], 'interactive').issues[0]!.code).toBe(
      'unknown-format',
    );
  });
});
