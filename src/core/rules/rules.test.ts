/** Unit tests: scoring model, declarative conditions, rule metadata, and rules with no fixture scenario. */
import { describe, expect, it } from 'vitest';
import { correlate } from '../correlate/index.ts';
import { min, rec } from '../correlate/test-records.ts';
import { Enricher, loadCatalogs } from '../enrich/enricher.ts';
import { fmtDuration, fmtRange, list } from '../explain/format.ts';
import type { SignInRecord } from '../parse/record.ts';
import type { CoverageReport } from '../schema/coverage.ts';
import { SIGNIN_FIELD_KEYS } from '../schema/fields.ts';
import { evaluate } from './declarative.ts';
import { evaluateRules, RULES, validateRuleMeta } from './index.ts';
import { score, severityFor } from './scoring.ts';
import { tokenProtectionMeaning } from './token-protection.ts';

const enricher = new Enricher(await loadCatalogs(), null);
const coverage = (present = SIGNIN_FIELD_KEYS) =>
  ({
    files: [],
    present: [...present],
    missing: [],
    unrecognised: [],
    capabilities: [],
    hasAuthDetails: false,
    hasNonInteractive: false,
  }) as unknown as CoverageReport;

function run(records: SignInRecord[], cov = coverage()) {
  const interactive = [...records].sort((a, b) => (a.timestamp ?? 0) - (b.timestamp ?? 0));
  const load = { interactive, authDetails: new Map(), coverage: cov };
  return evaluateRules(load, correlate(load, null, enricher), enricher);
}

const AZURE_CLI = '04b07795-8ddb-461a-bbee-02f9e1bf7b46';
const EXO = '00000002-0000-0ff1-ce00-000000000000';
const TENANT = '11111111-1111-4111-8111-111111111111';

describe('scoring model', () => {
  it('maps scores to bands and clamps', () => {
    expect([0, 24, 25, 44, 45, 64, 65, 100].map(severityFor)).toEqual([
      'info',
      'info',
      'low',
      'low',
      'medium',
      'medium',
      'high',
      'high',
    ]);
    expect(
      score('high', new Set(['hostingNetwork', 'torExit', 'newCountry']), [
        'hostingNetwork',
        'torExit',
        'newCountry',
      ]).score,
    ).toBe(100);
    expect(score('info', new Set(['allowlisted']), ['allowlisted']).score).toBe(0);
  });

  it('applies only the modifiers a rule accepts, and lists them', () => {
    const r = score('medium', new Set(['hostingNetwork', 'mfaByClaim', 'newCountry']), [
      'hostingNetwork',
      'newCountry',
    ]);
    expect(r.score).toBe(80);
    expect(r.severity).toBe('high');
    expect(r.modifiers.map((m) => m.id)).toEqual(['hostingNetwork', 'newCountry']);
  });

  it('escalates hosting + MFA by claim + new country, de-escalates ZTNA and allowlist', () => {
    const all = [
      'hostingNetwork',
      'mfaByClaim',
      'newCountry',
      'ztnaEgress',
      'allowlisted',
    ] as const;
    expect(
      score('low', new Set(['hostingNetwork', 'mfaByClaim', 'newCountry']), all).severity,
    ).toBe('high');
    expect(score('medium', new Set(['ztnaEgress']), all).severity).toBe('info');
    expect(score('high', new Set(['allowlisted']), all).severity).toBe('low');
  });
});

describe('declarative conditions', () => {
  const f = {
    clientApp: 'IMAP4',
    status: 'success',
    userType: 'Guest',
    home: 'a',
    res: 'b',
    blank: '',
    n: null,
  };
  it('supports equals (case-insensitive), in, matches, present, differsFrom, all/any/not', () => {
    expect(evaluate({ field: 'userType', equals: 'guest' }, f)).toBe(true);
    expect(evaluate({ field: 'clientApp', in: ['pop3', 'imap4'] }, f)).toBe(true);
    expect(evaluate({ field: 'clientApp', matches: '^IMAP\\d?$' }, f)).toBe(true);
    expect(evaluate({ field: 'blank', present: true }, f)).toBe(false);
    expect(evaluate({ field: 'n', present: false }, f)).toBe(true);
    expect(evaluate({ field: 'missing', matches: '.' }, f)).toBe(false);
    expect(evaluate({ field: 'home', differsFrom: 'res' }, f)).toBe(true);
    expect(evaluate({ field: 'home', differsFrom: 'n' }, f)).toBe(false);
    expect(
      evaluate(
        {
          all: [
            { field: 'status', equals: 'success' },
            { not: { field: 'clientApp', equals: 'Browser' } },
          ],
        },
        f,
      ),
    ).toBe(true);
    expect(
      evaluate(
        {
          any: [
            { field: 'status', equals: 'failure' },
            { field: 'n', equals: null },
          ],
        },
        f,
      ),
    ).toBe(true);
  });
});

describe('rule metadata', () => {
  it('has SIL-001 to SIL-019, each valid', () => {
    expect(RULES.map((r) => r.id)).toEqual(
      Array.from({ length: 19 }, (_, i) => `SIL-${String(i + 1).padStart(3, '0')}`),
    );
    for (const r of RULES) expect(validateRuleMeta(r)).toEqual([]);
  });

  it('marks exactly SIL-016 to SIL-019 as needing the non-interactive export', () => {
    expect(RULES.filter((r) => r.needsNonInteractive).map((r) => r.id)).toEqual([
      'SIL-016',
      'SIL-017',
      'SIL-018',
      'SIL-019',
    ]);
  });

  it('rejects bad metadata', () => {
    expect(validateRuleMeta({ id: 'X', kind: 'code' }).length).toBeGreaterThan(3);
    const bad = {
      ...RULES[1]!,
      requires: ['noSuchColumn'],
      modifiers: ['nope'],
      description: 'This account is compromised.',
    };
    const errors = validateRuleMeta(bad).join('\n');
    expect(errors).toMatch(/unknown column "noSuchColumn"/);
    expect(errors).toMatch(/unknown modifier "nope"/);
    expect(errors).toMatch(/consistent with/);
  });

  it('disables a rule whose columns are missing, saying which', () => {
    const present = SIGNIN_FIELD_KEYS.filter((k) => k !== 'authRequirement');
    const result = run([rec({ upn: 'a@x.example', timestamp: min(0) })], coverage(present));
    const d = result.disabled.find((x) => x.ruleId === 'SIL-004')!;
    expect(d.reason).toMatch(/Authentication requirement/);
  });
});

describe('SIL-014 token protection', () => {
  const base = {
    upn: 'a@x.example',
    timestamp: min(0),
    status: 'success' as const,
    tokenProtectionSession: 'unbound',
    tokenProtectionSessionStatusCode: 1003,
    clientApp: 'Mobile Apps and Desktop clients',
    resourceId: EXO,
    joinType: 'Microsoft Entra joined',
  };
  it("fires for an unbound native-app session on a registered device, quoting Microsoft's meaning", () => {
    const f = run([rec(base)]).findings.filter((x) => x.ruleId === 'SIL-014');
    expect(f).toHaveLength(1);
    expect(f[0]!.explanation).toMatch(/doesn't meet the token protection requirements/);
  });
  it('stays silent for browsers, unregistered devices, "none" status and other resources', () => {
    const quiet = [
      rec({ ...base, clientApp: 'Browser' }),
      rec({ ...base, joinType: null }),
      rec({ ...base, tokenProtectionSession: 'none', tokenProtectionSessionStatusCode: 1002 }),
      rec({ ...base, resourceId: '00000003-0000-0000-c000-000000000000' }),
    ];
    expect(run(quiet).findings.filter((x) => x.ruleId === 'SIL-014')).toEqual([]);
  });
  it('describes only documented status codes', () => {
    expect(tokenProtectionMeaning(1002)).toMatch(/no Microsoft Entra device state/);
    expect(tokenProtectionMeaning(4242)).toMatch(/doesn't describe/);
  });
});

describe('SIL-015 guest or cross-tenant access to a sensitive app', () => {
  it('fires for a guest or another home tenant on Azure CLI, not for members or ordinary apps', () => {
    const records = [
      rec({ upn: 'guest@partner.example', userType: 'guest', appId: AZURE_CLI, timestamp: min(0) }),
      rec({
        upn: 'msp@provider.example',
        userType: 'member',
        homeTenantId: 'other',
        resourceTenantId: TENANT,
        appId: AZURE_CLI,
        timestamp: min(1),
      }),
      rec({
        upn: 'staff@x.example',
        userType: 'member',
        homeTenantId: TENANT,
        resourceTenantId: TENANT,
        appId: AZURE_CLI,
        timestamp: min(2),
      }),
      rec({ upn: 'guest2@partner.example', userType: 'guest', appId: EXO, timestamp: min(3) }),
    ];
    const f = run(records).findings.filter((x) => x.ruleId === 'SIL-015');
    expect(f.map((x) => x.user).sort()).toEqual(['guest@partner.example', 'msp@provider.example']);
  });
});

describe('SIL-011 repeated failures then success', () => {
  it('fires after 10 wrong passwords then a success, not after 9', () => {
    const fails = (user: string, n: number) =>
      Array.from({ length: n }, (_, i) =>
        rec({ upn: user, status: 'failure', errorCode: 50126, ip: '192.0.2.9', timestamp: min(i) }),
      );
    const records = [
      ...fails('ten@x.example', 10),
      rec({ upn: 'ten@x.example', ip: '192.0.2.9', timestamp: min(15) }),
      ...fails('nine@x.example', 9),
      rec({ upn: 'nine@x.example', ip: '192.0.2.9', timestamp: min(15) }),
    ];
    const f = run(records).findings.filter((x) => x.ruleId === 'SIL-011');
    expect(f.map((x) => x.user)).toEqual(['ten@x.example']);
  });
});

describe('text helpers', () => {
  it('formats ranges, durations and lists deterministically', () => {
    expect(fmtRange(Date.UTC(2026, 10, 4, 2, 32), Date.UTC(2026, 10, 4, 3, 11))).toBe(
      '4 Nov 2026 02:32 to 03:11 UTC',
    );
    expect(fmtRange(Date.UTC(2026, 10, 5, 23, 40), Date.UTC(2026, 10, 6, 0, 1))).toBe(
      '5 Nov 2026 23:40 UTC to 6 Nov 2026 00:01 UTC',
    );
    expect(fmtDuration(95 * 60_000)).toBe('1 hour 35 minutes');
    expect(list(['a', 'b', 'c'])).toBe('a, b and c');
    expect(list(['a', 'b', 'c', 'd', 'e', 'f'], 4)).toBe('a, b, c, d and 2 others');
  });
});
