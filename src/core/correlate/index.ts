/**
 * Correlation: enrich interactive sign-ins, group them into sessions, attach the aggregated
 * non-interactive activity to them, mark networks that differ from the interactive ones, and
 * build per-user baselines. Runs in the worker after loading; rules (phase 7) read the result.
 */
import type { Enricher, Enrichment } from '../enrich/enricher.ts';
import type { LoadResult } from '../pipeline.ts';
import { flagsOf } from '../parse/auth-flags.ts';
import type { SessionAggregator } from './aggregator.ts';
import { buildBaselines } from './baselines.ts';
import { buildSessions } from './sessions.ts';
import type { InteractiveSession, NonInteractiveSummary, UserBaseline } from './types.ts';

export interface Correlation {
  /** Parallel to load.interactive (time-sorted). */
  enrichment: Enrichment[];
  /** AuthDetails flags, parallel to load.interactive. */
  authFlags: number[];
  sessions: InteractiveSession[];
  /** Session index of each interactive record. */
  sessionOf: Int32Array;
  nonInteractive: NonInteractiveSummary[];
  /** Interactive session index → indexes of its non-interactive summaries. */
  bySession: Map<number, number[]>;
  /** Summaries keyed by Session ID that match no interactive sign-in in the export. */
  orphans: number[];
  /** Summaries grouped only by user (no Session ID, no shared token). */
  userOnly: number[];
  baselines: Map<string, UserBaseline>;
  stats: CorrelationStats;
}

export interface CorrelationStats {
  sessions: number;
  sessionsByKind: Record<InteractiveSession['kind'], number>;
  nonInteractiveSummaries: number;
  joinedSummaries: number;
  orphanSummaries: number;
  userOnlySummaries: number;
  /** Joined summaries with at least one network that differs from the interactive session's. */
  divergentSummaries: number;
  users: number;
}

export function correlate(
  load: Pick<LoadResult, 'interactive' | 'authDetails'>,
  aggregator: SessionAggregator | null,
  enricher: Enricher,
): Correlation {
  const records = load.interactive;
  const enrichment = records.map((r) => enricher.enrich(r));
  const authFlags = records.map((r) =>
    r.requestId ? flagsOf(load.authDetails.get(r.requestId)) : 0,
  );
  const { sessions, sessionOf } = buildSessions(records, enrichment, authFlags);

  const sessionById = new Map<string, number>();
  const sessionByToken = new Map<string, number>();
  records.forEach((r, i) => {
    if (r.sessionId && !sessionById.has(r.sessionId)) sessionById.set(r.sessionId, sessionOf[i]!);
    if (r.uniqueTokenId) sessionByToken.set(r.uniqueTokenId, sessionOf[i]!);
  });

  const nonInteractive = aggregator?.summaries() ?? [];
  const bySession = new Map<number, number[]>();
  const orphans: number[] = [];
  const userOnly: number[] = [];
  let divergent = 0;

  for (const s of nonInteractive) {
    let target: number | undefined;
    if (s.join === 'session' && s.sessionId) target = sessionById.get(s.sessionId);
    else if (s.join === 'token') target = sessionByToken.get(s.key.slice(2));
    if (s.join === 'user') {
      userOnly.push(s.index);
      continue;
    }
    if (target === undefined) {
      orphans.push(s.index);
      continue;
    }
    s.interactiveSession = target;
    const list = bySession.get(target);
    if (list) list.push(s.index);
    else bySession.set(target, [s.index]);

    const session = sessions[target]!;
    let anyDivergent = false;
    for (const slice of s.slices) {
      const asn =
        slice.asn !== null && session.asns.length > 0 && !session.asns.includes(slice.asn);
      const country =
        slice.country !== null &&
        session.countries.length > 0 &&
        !session.countries.includes(slice.country);
      const ip = slice.ip !== null && !session.ips.includes(slice.ip);
      slice.divergence = { asn, country, ip };
      if (asn || country) anyDivergent = true;
    }
    if (anyDivergent) divergent++;
  }

  const baselines = buildBaselines(records, enrichment);
  const sessionsByKind = { session: 0, correlation: 0, window: 0 };
  for (const s of sessions) sessionsByKind[s.kind]++;
  const users = new Set([...baselines.keys(), ...nonInteractive.map((s) => s.user)]);

  return {
    enrichment,
    authFlags,
    sessions,
    sessionOf,
    nonInteractive,
    bySession,
    orphans,
    userOnly,
    baselines,
    stats: {
      sessions: sessions.length,
      sessionsByKind,
      nonInteractiveSummaries: nonInteractive.length,
      joinedSummaries: nonInteractive.length - orphans.length - userOnly.length,
      orphanSummaries: orphans.length,
      userOnlySummaries: userOnly.length,
      divergentSummaries: divergent,
      users: users.size,
    },
  };
}

export { SessionAggregator } from './aggregator.ts';
export type * from './types.ts';
