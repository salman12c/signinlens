import { beforeAll, describe, expect, it } from 'vitest';
import { rec } from '../correlate/test-records.ts';
import { Redactor } from '../redact/redactor.ts';
import { analyseFixtures } from '../rules/fixture-analysis.ts';
import type { Finding } from '../rules/types.ts';
import { listUsers, redactUsers } from './users.ts';

const none = { nonInteractive: [] };
const finding = (user: string | null, users: string[]) => ({ user, users }) as unknown as Finding;

describe('user list', () => {
  let demo: Awaited<ReturnType<typeof analyseFixtures>>;
  beforeAll(async () => {
    demo = await analyseFixtures();
  });

  it('names each person once, most severe findings first, then by name', () => {
    const records = [
      rec({ upn: 'zoe@x.example', displayName: 'Zoe Hart' }),
      rec({ upn: 'amy@x.example', displayName: 'Amy Bell' }),
      rec({ upn: 'amy@x.example', displayName: 'Amy Bell' }),
      rec({ upn: 'max@x.example', displayName: 'Max Ode' }),
    ];
    const users = listUsers(records, none, [finding(null, ['max@x.example'])]);
    expect(users.map((u) => u.name)).toEqual(['Max Ode', 'Amy Bell', 'Zoe Hart']);
    expect(users.map((u) => u.key)).toEqual([0, 1, 2]);
  });

  it('uses the username when the display name is missing or shared', () => {
    const records = [
      rec({ upn: 'sam1@x.example', displayName: 'Sam Lee' }),
      rec({ upn: 'sam2@x.example', displayName: 'Sam Lee' }),
      rec({ upn: 'tim@x.example' }),
    ];
    expect(listUsers(records, none, []).map((u) => u.name)).toEqual([
      'sam1@x.example',
      'sam2@x.example',
      'tim@x.example',
    ]);
  });

  it('covers everyone in the demo data, and redacts to the pseudonyms findings use', () => {
    const { load, correlation, result } = demo;
    const users = listUsers(load.interactive, correlation, result.findings);
    const ids = new Set(users.map((u) => u.id));
    expect(ids.size).toBe(users.length);
    for (const f of result.findings) for (const u of f.users) expect(ids).toContain(u);

    const redactor = Redactor.fromDataset(load.interactive, correlation);
    const hidden = redactUsers(users, redactor);
    expect(hidden.map((u) => u.key)).toEqual(users.map((u) => u.key));
    for (const u of hidden) expect(u.name).toMatch(/^user-\d+$/);
    const shown = new Set(hidden.map((u) => u.id));
    for (const f of result.findings)
      for (const u of redactor.finding(f).users) expect(shown).toContain(u);
  });
});
