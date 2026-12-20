/** Integration: real bundled datasets (data/build, via the Vite plugin) on the synthetic fixtures. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadFiles } from '../pipeline.ts';
import { Allowlist } from './allowlist.ts';
import { Enricher, loadCatalogs, datasetManifest } from './enricher.ts';

describe('Enricher with bundled datasets', async () => {
  const catalogs = await loadCatalogs();
  const allowlist = Allowlist.parse(readFileSync('fixtures/synthetic/allowlist.txt', 'utf8'));
  const enricher = new Enricher(catalogs, allowlist);
  const { interactive } = await loadFiles(
    [
      {
        name: 'InteractiveSignIns.csv',
        slot: 'interactive',
        data: new Blob([readFileSync('fixtures/synthetic/interactive.csv')]),
      },
    ],
    { edition: 'full' },
  );
  const byUpn = (upn: string) =>
    interactive.filter((r) => r.upn === upn).map((r) => ({ r, e: enricher.enrich(r) }));

  it('loads every dataset for this edition', () => {
    expect(catalogs.gazetteer.size).toBeGreaterThan(20_000);
    expect(catalogs.errors.size).toBeGreaterThan(300);
    expect(datasetManifest.datasets.map((d) => d.id).sort()).toEqual(
      ['asn-names', 'asn-x4bnet', 'error-codes', 'geo', 'ipasn', 'tor-exits'].sort(),
    );
  });

  it('classifies networks from the ASN column', () => {
    const spray = byUpn('j.smith@demo-corp.example').find((x) => x.r.asn === 60068)!;
    expect(spray.e.network).toMatchObject({
      asnSource: 'csv',
      name: 'Datacamp (CDN77)',
      classification: { class: 'vpn-provider', source: 'curated' },
    });
    const sarah = byUpn('sarah.mitchell@demo-corp.example')[0]!;
    expect(sarah.e.network.classification?.class).toBe('isp-residential');
    const daniel = byUpn('daniel.okafor@demo-corp.example')[0]!;
    expect(daniel.e.network.classification?.class).toBe('privacy-relay');
  });

  it('applies the allowlist to Zscaler egress', () => {
    const ben = byUpn('ben.ward@demo-corp.example')[0]!;
    expect(ben.e.network.classification?.class).toBe('ztna-secure-web-gateway');
    expect(ben.e.network.allowlisted).toEqual({ entry: 'AS62044', kind: 'asn' });
  });

  it('locates cities for travel maths', () => {
    const hannah = byUpn('hannah.clarke@demo-corp.example').map((x) => x.e.coords);
    expect(hannah.some((c) => c?.label === 'Singapore, SG' && c.precision === 'city')).toBe(true);
    expect(hannah.some((c) => c?.label === 'London, GB' && c.precision === 'city')).toBe(true);
  });

  it('names apps, spots tooling user agents and explains errors', () => {
    const spray = interactive.find((r) => r.errorCode === 50126)!;
    const e = enricher.enrich(spray);
    expect(e.app).toMatchObject({ name: 'Azure CLI', sensitive: true });
    expect(e.tooling).toMatchObject({ label: 'Python requests' });
    expect(e.error).toMatchObject({
      name: 'InvalidUserNameOrPassword',
      plain: 'Wrong username or password.',
      documented: true,
    });
    const legacy = interactive.find((r) => r.userAgent === 'BAV2ROPC')!;
    expect(enricher.enrich(legacy).tooling?.kind).toBe('legacy-auth');
    expect(catalogs.errors.explain(70044)).toMatchObject({ documented: false, plain: null });
  });

  it('full edition: falls back to IP lookup when the ASN column is blank', () => {
    // 1.1.1.1 is Cloudflare's public resolver: a well-known, stable assignment.
    const n = enricher.network('1.1.1.1', null);
    expect(n).toMatchObject({
      asn: 13335,
      asnSource: 'ip-lookup',
      classification: { class: 'ztna-secure-web-gateway' },
    });
    // Documentation ranges are not routed.
    expect(enricher.network('192.0.2.1', null).asn).toBeNull();
    expect(catalogs.ip!.names.get(9009)).toMatch(/M247/);
  });
});
