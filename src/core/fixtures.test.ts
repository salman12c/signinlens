/**
 * The synthetic fixtures load cleanly through the real pipeline and contain no real-world
 * identifiers: only documentation IP ranges and .example domains.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadFiles, SummarySink, type InputFile } from './pipeline.ts';
import type { SignInRecord } from './parse/record.ts';
import { expandIpv6 } from './parse/values.ts';

const manifest = JSON.parse(readFileSync('fixtures/synthetic/manifest.json', 'utf8'));
const file = (name: string, slot: InputFile['slot']): InputFile => ({
  name,
  slot,
  data: new Blob([readFileSync(`fixtures/synthetic/${name}`)]),
});

class KeepAll extends SummarySink {
  rows: SignInRecord[] = [];
  override add(r: SignInRecord) {
    super.add(r);
    this.rows.push(r);
  }
}

function isDocumentationIp(ip: string): boolean {
  if (/^(192\.0\.2|198\.51\.100|203\.0\.113)\.\d+$/.test(ip)) return true;
  const g = expandIpv6(ip);
  return !!g && g[0] === 0x2001 && g[1] === 0x0db8;
}

describe('synthetic fixtures', async () => {
  const sink = new KeepAll();
  const result = await loadFiles(
    [
      file('interactive.csv', 'interactive'),
      file('interactive-authdetails.csv', 'interactive'),
      file('noninteractive.csv', 'noninteractive'),
      file('noninteractive-authdetails.csv', 'noninteractive'),
    ],
    { edition: 'full', nonInteractiveSink: sink },
  );
  const all = [...result.interactive, ...sink.rows];

  it('load completely with no unreadable values, duplicates or warnings', () => {
    expect(result.files.every((f) => f.loaded)).toBe(true);
    expect(result.interactive).toHaveLength(manifest.counts.interactive);
    expect(sink.count).toBe(manifest.counts.noninteractive);
    for (const f of result.files) {
      expect(f.duplicates).toBe(0);
      expect(f.quoteErrors).toBe(0);
      expect(f.problems).toEqual({ timestamp: 0, ip: 0, asn: 0, guid: 0 });
    }
    expect(result.coverage.files.flatMap((f) => f.issues)).toEqual([]);
    expect(result.coverage.capabilities.every((c) => c.status === 'available')).toBe(true);
  });

  it('use only documentation IP ranges and .example domains', () => {
    for (const r of all) {
      expect(isDocumentationIp(r.ip!), r.ip!).toBe(true);
      expect(r.upn!.endsWith('.example')).toBe(true);
    }
  });

  it('join every AuthDetails step to a sign-in', () => {
    const requestIds = new Set(all.map((r) => r.requestId));
    for (const id of result.authDetails.keys()) expect(requestIds.has(id)).toBe(true);
  });

  it('contain each planted scenario', () => {
    const byUser = (upn: string) => all.filter((r) => r.upn === upn);
    // Token replay: one session seen from BT and from M247.
    const replaySession = manifest.scenarios.tokenReplay.sessions[0];
    const asns = new Set(all.filter((r) => r.sessionId === replaySession).map((r) => r.asn));
    expect(asns).toEqual(new Set([2856, 9009]));
    // Password spray: 214 failures with 50126 from one IP across 60 users, then one success.
    const spray = result.interactive.filter((r) => r.ip === '203.0.113.50');
    expect(spray.filter((r) => r.errorCode === 50126)).toHaveLength(214);
    expect(new Set(spray.map((r) => r.upn)).size).toBe(60);
    expect(spray.filter((r) => r.status === 'success').map((r) => r.upn)).toEqual([
      'j.smith@demo-corp.example',
    ]);
    // MFA fatigue: 8 x 500121 then success.
    const olivia = byUser('olivia.hart@demo-corp.example').filter((r) => r.asn === 16276);
    expect(olivia.map((r) => r.errorCode ?? 0)).toEqual([...Array(8).fill(500121), 0]);
    // Device code flow on DigitalOcean.
    expect(
      result.interactive.some(
        (r) => r.originalTransferMethod === 'deviceCodeFlow' && r.asn === 14061,
      ),
    ).toBe(true);
    // Legacy IMAP via BAV2ROPC.
    expect(
      result.interactive.filter((r) => r.clientApp === 'IMAP4' && r.userAgent === 'BAV2ROPC'),
    ).toHaveLength(3);
    // Impossible travel: London then Singapore.
    const hannah = byUser('hannah.clarke@demo-corp.example').filter(
      (r) => r.slot === 'interactive',
    );
    expect(hannah.some((r) => r.geo?.country === 'SG')).toBe(true);
  });
});
