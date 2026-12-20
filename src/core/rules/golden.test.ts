/**
 * Golden findings for the synthetic scenarios (fixtures/golden/findings.json) plus the brief's
 * expectations for each scenario, checked independently of the golden file.
 *
 * After an intentional change, regenerate with `pnpm golden` and review the diff.
 */
import { describe, expect, it } from 'vitest';
import { analyseFixtures, byScenario, manifest } from './fixture-analysis.ts';
import type { Finding, Severity } from './index.ts';

const RANK: Record<Severity, number> = { info: 0, low: 1, medium: 2, high: 3 };
const max = (fs: Finding[]) =>
  fs.reduce<Severity>((m, f) => (RANK[f.severity] > RANK[m] ? f.severity : m), 'info');
const rules = (fs: Finding[]) => new Set(fs.map((f) => f.ruleId));
const get = (fs: Finding[], id: string) => fs.filter((f) => f.ruleId === id);

describe('rules on the synthetic scenarios (allowlist loaded)', async () => {
  const { result } = await analyseFixtures();
  const s = byScenario(result.findings);

  it('matches the golden file', async () => {
    const golden = Object.fromEntries(
      Object.entries(s).map(([name, fs]) => [
        name,
        fs
          .map((f) => ({
            rule: f.ruleId,
            severity: f.severity,
            score: f.score,
            user: f.user,
            modifiers: f.modifiers.map((m) => m.id),
          }))
          .sort(
            (a, b) =>
              a.rule.localeCompare(b.rule) ||
              String(a.user).localeCompare(String(b.user)) ||
              b.score - a.score,
          ),
      ]),
    );
    await expect(
      `${JSON.stringify({ counts: result.counts, scenarios: golden }, null, 2)}\n`,
    ).toMatchFileSnapshot('../../../fixtures/golden/findings.json');
  });

  it('every rule is enabled with both exports loaded', () => {
    expect(result.disabled).toEqual([]);
  });

  it('baseline: nothing above low', () => {
    expect(RANK[max(s.baseline!)]).toBeLessThanOrEqual(RANK.low);
  });

  it('token replay: SIL-016, SIL-017 and SIL-018; SIL-016 escalates to high', () => {
    for (const id of ['SIL-016', 'SIL-017', 'SIL-018'])
      expect(get(s.tokenReplay!, id)).toHaveLength(1);
    const replay = get(s.tokenReplay!, 'SIL-016')[0]!;
    expect(replay.severity).toBe('high');
    expect(replay.modifiers.map((m) => m.id)).toEqual(
      expect.arrayContaining(['hostingNetwork', 'newCountry', 'mfaByClaim']),
    );
    expect(replay.user).toBe(manifest.scenarios.tokenReplay!.users[0]);
    expect(replay.nonInteractive).toHaveLength(1);
    expect(replay.network).toMatchObject({ asn: 9009, country: 'NL' });
  });

  it('device code: SIL-003 escalated by unmanaged device and hosting network, plus SIL-007 and SIL-019', () => {
    const dc = get(s.deviceCode!, 'SIL-003');
    expect(dc).toHaveLength(1);
    expect(dc[0]!.severity).toBe('high');
    expect(dc[0]!.modifiers.map((m) => m.id)).toEqual(
      expect.arrayContaining(['unmanagedDevice', 'hostingNetwork']),
    );
    for (const id of ['SIL-007', 'SIL-019']) expect(rules(s.deviceCode!)).toContain(id);
  });

  it('password spray: one SIL-009 across 60 users with the success, plus SIL-004, SIL-012, SIL-007, SIL-013', () => {
    const spray = get(s.passwordSpray!, 'SIL-009');
    expect(spray).toHaveLength(1);
    expect(spray[0]!.users).toHaveLength(60);
    expect(spray[0]!.user).toBeNull();
    expect(spray[0]!.modifiers.map((m) => m.id)).toContain('followedBySuccess');
    expect(spray[0]!.summary).toMatch(/214 wrong-password failures .* 60 users/);
    expect(spray[0]!.explanation).toMatch(/j\.smith@demo-corp\.example at 03:12 UTC/);
    for (const id of ['SIL-004', 'SIL-012', 'SIL-007', 'SIL-013'])
      expect(rules(s.passwordSpray!)).toContain(id);
    expect(get(s.passwordSpray!, 'SIL-004')[0]!.modifiers.map((m) => m.id)).toContain(
      'sensitiveApp',
    );
    // About 3–4 failures per user: a spray, not brute force against one account.
    expect(rules(result.findings)).not.toContain('SIL-011');
    // Failed attempts are summarised once per network, not once per user.
    expect(get(s.passwordSpray!, 'SIL-007')).toHaveLength(1);
    expect(get(s.passwordSpray!, 'SIL-001')).toHaveLength(1);
  });

  it('MFA fatigue: SIL-010 with the approval, plus SIL-007 and SIL-013', () => {
    const f = get(s.mfaFatigue!, 'SIL-010');
    expect(f).toHaveLength(1);
    expect(f[0]!.modifiers.map((m) => m.id)).toContain('followedBySuccess');
    expect(f[0]!.records).toHaveLength(9);
    for (const id of ['SIL-007', 'SIL-013']) expect(rules(s.mfaFatigue!)).toContain(id);
  });

  it('legacy auth: SIL-002, SIL-004, SIL-012 and SIL-007', () => {
    for (const id of ['SIL-002', 'SIL-004', 'SIL-012', 'SIL-007'])
      expect(rules(s.legacyAuth!)).toContain(id);
  });

  it('impossible travel: SIL-008 and SIL-013', () => {
    const t = get(s.impossibleTravel!, 'SIL-008');
    expect(t).toHaveLength(1);
    expect(t[0]!.confidence).toBe('high');
    expect(rules(s.impossibleTravel!)).toContain('SIL-013');
  });

  it('Zscaler with the allowlist: nothing above low, and no impossible travel', () => {
    expect(RANK[max(s.zscaler!)]).toBeLessThanOrEqual(RANK.low);
    expect(rules(s.zscaler!)).not.toContain('SIL-008');
    for (const f of get(s.zscaler!, 'SIL-007'))
      expect(f.modifiers.map((m) => m.id)).toContain('allowlisted');
  });

  it('Private Relay: low at most', () => {
    expect(RANK[max(s.privateRelay!)]).toBeLessThanOrEqual(RANK.low);
  });

  it('only one SIL-008 in the whole dataset (the planted trip)', () => {
    expect(get(result.findings, 'SIL-008')).toHaveLength(1);
  });

  it('uses "consistent with" language and complete findings', () => {
    for (const f of result.findings) {
      const text = `${f.summary} ${f.explanation}`;
      expect(text, f.id).not.toMatch(/\bcompromised?\b|\bmalicious\b|\{\w+\}|undefined|NaN/i);
      expect(f.summary.length, f.id).toBeGreaterThan(10);
      expect(f.explanation.length, f.id).toBeGreaterThan(40);
      expect(f.references.length, f.id).toBeGreaterThan(0);
      expect(f.evidence.length, f.id).toBeGreaterThan(0);
      expect(f.pivot.from, f.id).not.toBeNull();
    }
    const ids = result.findings.map((f) => f.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('rules without the allowlist or the non-interactive export', () => {
  it('Zscaler stays low or below even without the allowlist (ZTNA egress)', async () => {
    const { result } = await analyseFixtures({ allowlist: false });
    const z = byScenario(result.findings).zscaler!;
    expect(RANK[max(z)]).toBeLessThanOrEqual(RANK.low);
    expect(rules(z)).not.toContain('SIL-008');
  });

  it('disables the session rules, with the reason, when slot 2 is missing', async () => {
    const { result } = await analyseFixtures({ nonInteractive: false });
    expect(result.disabled.map((d) => d.ruleId)).toEqual([
      'SIL-016',
      'SIL-017',
      'SIL-018',
      'SIL-019',
    ]);
    expect(result.disabled[0]!.reason).toMatch(/non-interactive/);
    expect(
      result.findings.some((f) => ['SIL-016', 'SIL-017', 'SIL-018', 'SIL-019'].includes(f.ruleId)),
    ).toBe(false);
  });
});
