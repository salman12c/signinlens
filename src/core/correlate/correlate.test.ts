/** Correlation on the synthetic fixtures (real datasets) and on small hand-built cases. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadFiles, type InputFile } from '../pipeline.ts';
import { Allowlist } from '../enrich/allowlist.ts';
import { Enricher, loadCatalogs } from '../enrich/enricher.ts';
import { AUTH, authFlags } from '../parse/auth-flags.ts';
import { correlate, SessionAggregator } from './index.ts';
import { LIMITS } from './aggregator.ts';
import { buildSessions, SESSION_WINDOW_MS } from './sessions.ts';
import { mfaState } from './mfa.ts';
import { min, rec } from './test-records.ts';

const file = (name: string, slot: InputFile['slot']): InputFile => ({
  name,
  slot,
  data: new Blob([readFileSync(`fixtures/synthetic/${name}`)]),
});
const catalogs = await loadCatalogs();
const allowlist = Allowlist.parse(readFileSync('fixtures/synthetic/allowlist.txt', 'utf8'));
const manifest = JSON.parse(readFileSync('fixtures/synthetic/manifest.json', 'utf8'));

async function analyseFixtures(order: 'natural' | 'reversed' = 'natural') {
  const enricher = new Enricher(catalogs, allowlist);
  const aggregator = new SessionAggregator(enricher);
  const files = [
    file('interactive.csv', 'interactive'),
    file('interactive-authdetails.csv', 'interactive'),
    file('noninteractive.csv', 'noninteractive'),
    file('noninteractive-authdetails.csv', 'noninteractive'),
  ];
  if (order === 'reversed') files.reverse();
  const load = await loadFiles(files, { edition: 'full', nonInteractiveSink: aggregator });
  return { load, aggregator, c: correlate(load, aggregator, enricher) };
}

describe('correlation on the synthetic fixtures', async () => {
  const { load, aggregator, c } = await analyseFixtures();

  it('groups every interactive sign-in into a session', () => {
    expect(c.sessionOf.every((s) => s >= 0)).toBe(true);
    expect(c.sessions.reduce((n, s) => n + s.records.length, 0)).toBe(load.interactive.length);
    // Sign-ins without a Session ID fall back to their (unique) Correlation ID.
    expect(c.stats.sessionsByKind.session).toBeGreaterThan(0);
    expect(c.stats.sessionsByKind.correlation).toBeGreaterThan(0);
  });

  it('keeps every non-interactive row, aggregated, and joins them all by Session ID', () => {
    expect(aggregator.count).toBe(manifest.counts.noninteractive);
    expect(c.nonInteractive.reduce((n, s) => n + s.count, 0)).toBe(manifest.counts.noninteractive);
    expect(c.stats.orphanSummaries).toBe(0);
    expect(c.stats.userOnlySummaries).toBe(0);
    expect(c.stats.joinedSummaries).toBe(c.nonInteractive.length);
    expect(load.unmatchedNonInteractiveAuthDetails).toBe(0);
  });

  it('marks the token-replay session as the only one with a divergent network', () => {
    const sessionId = manifest.scenarios.tokenReplay.sessions[0];
    const summary = c.nonInteractive.find((s) => s.sessionId === sessionId)!;
    const session = c.sessions[summary.interactiveSession!]!;
    expect(session.sessionId).toBe(sessionId);
    expect(session.asns).toEqual([2856]); // BT, interactive
    const replay = summary.slices.find((x) => x.asn === 9009)!; // M247
    expect(replay).toMatchObject({
      ip: '198.51.100.77',
      country: 'NL',
      networkClass: 'vpn-provider',
      divergence: { asn: true, country: true, ip: true },
      unmanaged: replay.count,
      mfaByClaim: replay.count,
    });
    const home = summary.slices.find((x) => x.asn === 2856)!;
    expect(home.divergence).toEqual({ asn: false, country: false, ip: false });
    expect(c.stats.divergentSummaries).toBe(1);
  });

  it('keeps bounded evidence: the first rows and the latest row per network', () => {
    for (const s of c.nonInteractive) {
      for (const slice of s.slices) {
        expect(slice.evidence.length).toBe(Math.min(slice.count, LIMITS.EVIDENCE_FIRST + 1));
        expect(slice.evidence.at(-1)!.timestamp).toBe(slice.last);
        expect(slice.evidence[0]!.timestamp).toBe(slice.first);
      }
    }
  });

  it('reads MFA state from AuthDetails and the MFA result text', () => {
    // The approved sign-in carries the Session ID; the 8 denials before it have none, so each
    // forms its own Correlation-ID session. SIL-010 reads the user's timeline, not one session.
    const [user] = manifest.scenarios.mfaFatigue.users;
    const approved = c.sessions.find(
      (s) => s.sessionId === manifest.scenarios.mfaFatigue.sessions[0],
    )!;
    expect(approved).toMatchObject({ mfaPerformed: true, mfaFailed: false, successes: 1 });
    const denials = c.sessions.filter((s) => s.user === user && s.mfaFailed);
    expect(denials).toHaveLength(8);
    expect(denials.every((s) => s.kind === 'correlation' && s.failures === 1)).toBe(true);
    // Every session with a "satisfied by claim" sign-in is marked, whether the evidence came
    // from the MFA result text or from AuthDetails ("Previously satisfied").
    const byText = new Set(
      load.interactive.flatMap((r, i) =>
        /satisfied by claim/i.test(r.mfaResult ?? '') ? [c.sessionOf[i]] : [],
      ),
    );
    const marked = c.sessions.filter((s) => s.mfaByClaim);
    expect(byText.size).toBeGreaterThan(50);
    expect(marked.length).toBeGreaterThanOrEqual(byText.size);
    expect([...byText].every((i) => c.sessions[i!]!.mfaByClaim)).toBe(true);
    expect(c.authFlags.some((f) => f & AUTH.PREVIOUSLY_SATISFIED)).toBe(true);
  });

  it('builds per-user baselines from successful interactive sign-ins', () => {
    const priya = c.baselines.get('priya.shah@demo-corp.example')!;
    expect(priya.successes).toBeGreaterThan(5);
    expect(Object.keys(priya.countries)).toEqual(['GB']);
    expect(priya.asns['2856']!.count).toBeGreaterThan(0);
    expect(priya.hoursUtc.reduce((a, b) => a + b, 0)).toBe(priya.successes);
    // The traveller's baseline shows Singapore first seen after GB.
    const [traveller] = manifest.scenarios.impossibleTravel.users;
    const t = c.baselines.get(traveller)!;
    expect(t.countries['SG']!.first).toBeGreaterThan(t.countries['GB']!.first);
    // Spray victims never signed in successfully: they have a baseline with no successes.
    expect(c.baselines.get('alice.brown@demo-corp.example')!.successes).toBe(0);
  });

  it('gives the same result whatever order the files are dropped in', async () => {
    const reversed = await analyseFixtures('reversed');
    expect(reversed.c.stats).toEqual(c.stats);
    expect(reversed.load.unmatchedNonInteractiveAuthDetails).toBe(0);
  });
});

describe('interactive sessions', () => {
  const none = { network: { asn: null }, app: null } as never;

  it('falls back to user + IP within a 30-minute window', () => {
    const a = { upn: 'a@x.example', ip: '192.0.2.1' };
    const records = [
      rec({ ...a, timestamp: min(0) }),
      rec({ ...a, timestamp: min(20) }),
      rec({ ...a, timestamp: min(20) + SESSION_WINDOW_MS + 1 }),
      rec({ ...a, ip: '192.0.2.2', timestamp: min(21) }),
      rec({ ...a, sessionId: 's-1', timestamp: min(22) }),
      rec({ ...a, correlationId: 'c-1', timestamp: min(23) }),
    ];
    const { sessions, sessionOf } = buildSessions(
      records,
      records.map(() => none),
      records.map(() => 0),
    );
    expect(Array.from(sessionOf)).toEqual([0, 0, 1, 2, 3, 4]);
    expect(sessions.map((s) => s.kind)).toEqual([
      'window',
      'window',
      'window',
      'session',
      'correlation',
    ]);
  });
});

describe('non-interactive aggregation', () => {
  const enricher = new Enricher(catalogs, null);

  it('joins by token when there is no Session ID, and falls back to the user', () => {
    const agg = new SessionAggregator(enricher);
    const interactive = [
      rec({
        upn: 'a@x.example',
        uniqueTokenId: 'tok-1',
        ip: '192.0.2.1',
        asn: 5089,
        timestamp: min(0),
      }),
    ];
    agg.beforeNonInteractive(interactive);
    agg.add(
      rec({
        slot: 'noninteractive',
        upn: 'a@x.example',
        uniqueTokenId: 'tok-1',
        ip: '192.0.2.9',
        asn: 9009,
        timestamp: min(5),
      }),
      0,
    );
    agg.add(
      rec({
        slot: 'noninteractive',
        upn: 'a@x.example',
        uniqueTokenId: 'tok-other',
        ip: '192.0.2.1',
        timestamp: min(6),
      }),
      0,
    );
    agg.add(
      rec({ slot: 'noninteractive', upn: 'a@x.example', sessionId: 'nowhere', timestamp: min(7) }),
      0,
    );
    const c = correlate({ interactive, authDetails: new Map() }, agg, enricher);
    expect(c.nonInteractive.map((s) => s.join).sort()).toEqual(['session', 'token', 'user']);
    expect(c.stats).toMatchObject({
      joinedSummaries: 1,
      orphanSummaries: 1,
      userOnlySummaries: 1,
      divergentSummaries: 1,
    });
  });

  it('caps networks per summary and summaries overall', () => {
    const saved = { ...LIMITS };
    LIMITS.MAX_SLICES = 3;
    LIMITS.MAX_SUMMARIES = 2;
    try {
      const agg = new SessionAggregator(enricher);
      agg.beforeNonInteractive([]);
      for (let i = 0; i < 10; i++)
        agg.add(
          rec({
            slot: 'noninteractive',
            upn: 'a@x.example',
            sessionId: 's-1',
            ip: `192.0.2.${i}`,
            timestamp: min(i),
          }),
          0,
        );
      for (let i = 0; i < 5; i++)
        agg.add(
          rec({
            slot: 'noninteractive',
            upn: 'b@x.example',
            sessionId: `s-b${i}`,
            ip: '192.0.2.1',
            timestamp: min(i),
          }),
          0,
        );
      const out = agg.summaries();
      const s1 = out.find((s) => s.sessionId === 's-1')!;
      expect(s1.slices).toHaveLength(3);
      expect(s1.droppedSlices).toBe(7);
      expect(s1.count).toBe(10);
      expect(agg.overflowed).toBe(4);
      expect(out.find((s) => s.join === 'user')!.count).toBe(4);
      expect(out.reduce((n, s) => n + s.count, 0)).toBe(15);
    } finally {
      Object.assign(LIMITS, saved);
    }
  });
});

describe('MFA state', () => {
  it('combines AuthDetails flags with the MFA result text', () => {
    expect(authFlags({ authMethod: 'Previously satisfied', succeeded: true })).toBe(
      AUTH.PREVIOUSLY_SATISFIED,
    );
    expect(authFlags({ authMethod: 'Password', succeeded: false })).toBe(AUTH.PASSWORD_FAILED);
    expect(authFlags({ authMethod: 'Mobile app notification', succeeded: false })).toBe(
      AUTH.MFA_FAILED,
    );
    expect(mfaState(null, AUTH.PREVIOUSLY_SATISFIED)).toEqual({
      byClaim: true,
      performed: false,
      failed: false,
    });
    expect(mfaState('MFA requirement satisfied by claim in the token', 0).byClaim).toBe(true);
    expect(mfaState('MFA successfully completed', 0).performed).toBe(true);
    expect(mfaState(null, 0)).toEqual({ byClaim: false, performed: false, failed: false });
  });
});
