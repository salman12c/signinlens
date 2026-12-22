/// <reference lib="webworker" />
/**
 * Analysis worker. Parsing, enrichment, correlation and rules happen here, off the UI thread. Loaded data stays in this worker; the UI receives summaries and views, never
 * the raw non-interactive rows. The worker inherits the page CSP, so it cannot make network
 * requests either.
 */
import { loadFiles, type LoadResult } from '../core/pipeline.ts';
import { Enricher, loadCatalogs, parseRangePack } from '../core/enrich/enricher.ts';
import { Allowlist } from '../core/enrich/allowlist.ts';
import { correlate, SessionAggregator, type Correlation } from '../core/correlate/index.ts';
import type { NonInteractiveSummary } from '../core/correlate/types.ts';
import { ASN_CLASS_LABEL, type AsnClass } from '../core/enrich/asn.ts';
import { evaluateRules, type RuleResult, type Severity } from '../core/rules/index.ts';
import { Redactor } from '../core/redact/redactor.ts';
import { RuleContext } from '../core/rules/context.ts';
import { Narrator } from '../core/explain/narrative.ts';
import { markdownReport } from '../core/report/markdown.ts';
import { findingsCsv } from '../core/report/csv.ts';
import { travelFor } from '../core/report/travel.ts';
import { listUsers, redactUsers, type UserEntry } from '../core/report/users.ts';
import type {
  LoadSummary,
  Query,
  QueryResult,
  TimelineRow,
  WorkerRequest,
  WorkerResponse,
} from './protocol';

declare const self: DedicatedWorkerGlobalScope;

let current: { jobId: number; controller: AbortController } | null = null;
// The analysed dataset. The UI never holds it; it asks questions (queries) instead.
interface Analysed {
  load: LoadResult;
  correlation: Correlation;
  enricher: Enricher;
  rules: RuleResult;
  summary: LoadSummary;
  /** Built on first use. */
  redactor?: Redactor;
  narrator?: Narrator;
  users?: UserEntry[];
}
let analysed: Analysed | null = null;

const post = (msg: WorkerResponse) => self.postMessage(msg);

async function load(jobId: number, msg: Extract<WorkerRequest, { type: 'load' }>) {
  current?.controller.abort();
  const controller = new AbortController();
  current = { jobId, controller };
  analysed = null;
  const started = performance.now();
  const allowlist = msg.extras?.allowlist ? Allowlist.parse(msg.extras.allowlist) : null;
  let lastProgress = 0;
  try {
    // Non-interactive rows are classified as they stream past, so datasets decode first.
    const rangePack = msg.extras?.rangePack ? await parseRangePack(msg.extras.rangePack) : null;
    const enricher = new Enricher(await loadCatalogs(), allowlist, rangePack);
    const sink = new SessionAggregator(enricher);
    const result = await loadFiles(
      msg.files.map((f) => ({ name: f.name, slot: f.slot, data: f.file })),
      {
        edition: __SIL_EDITION__,
        signal: controller.signal,
        nonInteractiveSink: sink,
        onCoverage: (coverage) => post({ type: 'coverage', jobId, coverage }),
        onProgress: (progress) => {
          const now = performance.now();
          const finished = progress.bytesRead >= progress.bytesTotal;
          if (now - lastProgress < 100 && !finished) return;
          lastProgress = now;
          post({ type: 'progress', jobId, progress });
        },
      },
    );
    if (current?.jobId !== jobId) return;
    if (result.cancelled) {
      post({ type: 'cancelled', jobId });
      return;
    }
    const correlation = correlate(result, sink, enricher);
    const rules = evaluateRules(result, correlation, enricher);
    const networkClasses: Record<string, number> = {};
    for (const e of correlation.enrichment) {
      const cls = e.network.classification?.class ?? 'unclassified';
      networkClasses[cls] = (networkClasses[cls] ?? 0) + 1;
    }
    const users = new Set(sink.users);
    let first = sink.first;
    let last = sink.last;
    for (const r of result.interactive) {
      if (r.upn) users.add(r.upn);
      if (r.timestamp !== null) {
        if (first === null || r.timestamp < first) first = r.timestamp;
        if (last === null || r.timestamp > last) last = r.timestamp;
      }
    }
    const summary: LoadSummary = {
      files: result.files,
      interactiveRows: result.interactive.length,
      nonInteractiveRows: sink.count,
      authDetailRequests: result.authDetails.size,
      users: users.size,
      first,
      last,
      elapsedMs: Math.round(performance.now() - started),
      networkClasses,
      allowlistEntries: allowlist?.size ?? 0,
      allowlistRejected: allowlist?.rejected.length ?? 0,
      rangePack: rangePack
        ? { entries: rangePack.count, rejected: rangePack.rejected.length, date: rangePack.date }
        : null,
      correlation: { ...correlation.stats, overflowed: sink.overflowed },
      findings: {
        counts: rules.counts,
        disabled: rules.disabled,
        top: rules.findings
          .slice(0, 5)
          .map((f) => ({ id: f.id, ruleId: f.ruleId, severity: f.severity, summary: f.summary })),
      },
    };
    analysed = { load: result, correlation, enricher, rules, summary };
    post({ type: 'done', jobId, summary });
  } catch (err) {
    post({ type: 'error', jobId, message: err instanceof Error ? err.message : String(err) });
  } finally {
    if (current?.jobId === jobId) current = null;
  }
}

const usersOf = (a: Analysed) =>
  (a.users ??= listUsers(a.load.interactive, a.correlation, a.rules.findings));

const byTime = (x: TimelineRow, y: TimelineRow) => (x.time ?? 0) - (y.time ?? 0);

const typeName = (c: AsnClass | null) => (c ? ASN_CLASS_LABEL[c] : null);

const placeOf = (city: string | null | undefined, country: string | null | undefined) =>
  [city, country].filter(Boolean).join(', ') || null;

function interactiveRow(
  a: Analysed,
  i: number,
  redactor: Redactor | null,
  flagged: boolean,
): TimelineRow[] {
  const r = a.load.interactive[i];
  const e = a.correlation.enrichment[i];
  if (!r || !e) return [];
  const user = r.upn ?? r.userId;
  return [
    {
      kind: 'interactive',
      record: i,
      time: r.timestamp,
      last: null,
      count: 1,
      user: redactor ? redactor.user(user) : user,
      app: e.app?.name ?? r.appName,
      ip: redactor ? redactor.ip(r.ip) : r.ip,
      network: e.network.name,
      networkType: typeName(e.network.classification?.class ?? null),
      place: placeOf(r.geo?.city, r.geo?.country),
      result: r.status,
      errorCode: r.errorCode,
      flagged,
    },
  ];
}

function sliceRow(
  sum: NonInteractiveSummary,
  index: number,
  redactor: Redactor | null,
): TimelineRow[] {
  const sl = sum.slices[index];
  if (!sl) return [];
  const apps = Object.entries(sl.apps).sort((x, y) => y[1] - x[1]);
  return [
    {
      kind: 'noninteractive',
      record: null,
      time: sl.first,
      last: sl.last,
      count: sl.count,
      user: redactor ? redactor.user(sum.user) : sum.user,
      app: apps.length ? apps[0]![0] + (apps.length > 1 ? ` +${apps.length - 1}` : '') : null,
      ip: redactor ? redactor.ip(sl.ip) : sl.ip,
      network: sl.networkName,
      networkType: typeName(sl.networkClass),
      place: placeOf(sl.city, sl.country),
      result: `${sl.successes} ok, ${sl.failures} failed`,
      errorCode: null,
      flagged: !!sl.divergence && (sl.divergence.asn || sl.divergence.country),
    },
  ];
}

/** Where every redaction decision is made: the UI only ever receives the redacted values. */
function answer(q: Query): QueryResult {
  const a = analysed;
  if (!a) throw new Error('Nothing is loaded.');
  const redactor = q.redact
    ? (a.redactor ??= Redactor.fromDataset(a.load.interactive, a.correlation))
    : null;
  const findings = redactor ? a.rules.findings.map((f) => redactor.finding(f)) : a.rules.findings;
  switch (q.kind) {
    case 'findings': {
      const users = usersOf(a);
      return {
        kind: 'findings',
        findings,
        users: redactor ? redactUsers(users, redactor) : users,
        redacted: !!redactor,
      };
    }
    case 'narrative': {
      if (!Number.isInteger(q.record) || !a.load.interactive[q.record]) {
        throw new Error('No such sign-in.');
      }
      const ctx = new RuleContext(a.load, a.correlation, a.enricher);
      const narrator = redactor
        ? new Narrator(ctx, a.rules, (i) => redactor.user(ctx.user(i))!)
        : (a.narrator ??= new Narrator(ctx, a.rules));
      const n = narrator.narrate(q.record);
      const narrative = redactor
        ? { ...n, headline: redactor.text(n.headline), text: redactor.text(n.text) }
        : n;
      return { kind: 'narrative', narrative, redacted: !!redactor };
    }
    case 'timeline': {
      const f = a.rules.findings.find((x) => x.id === q.findingId);
      if (!f) throw new Error('No such finding.');
      const rows = f.records.flatMap((i, n) =>
        interactiveRow(a, i, redactor, f.ruleId === 'SIL-008' && n > 0),
      );
      for (const ref of f.nonInteractive) {
        const sum = a.correlation.nonInteractive[ref.summary];
        if (sum) rows.push(...ref.slices.flatMap((si) => sliceRow(sum, si, redactor)));
      }
      let session: TimelineRow[] | null = null;
      const joined = a.correlation.nonInteractive[f.nonInteractive[0]?.summary ?? -1];
      if (f.ruleId === 'SIL-016' && joined) {
        session = [
          ...f.records.flatMap((i) => interactiveRow(a, i, redactor, false)),
          ...joined.slices.flatMap((_, si) => sliceRow(joined, si, redactor)),
        ].sort(byTime);
      }
      return { kind: 'timeline', rows: rows.sort(byTime), session, redacted: !!redactor };
    }
    case 'travel': {
      const user = usersOf(a)[q.user];
      if (!user) throw new Error('No such person.');
      const ctx = new RuleContext(a.load, a.correlation, a.enricher);
      return { kind: 'travel', travel: travelFor(ctx, user.id, redactor), redacted: !!redactor };
    }
    case 'export': {
      const s = a.summary;
      const day = new Date().toISOString().slice(0, 10).replace(/-/g, '');
      const suffix = redactor ? '-redacted' : '';
      const only = q.user === null ? null : usersOf(a)[q.user];
      if (only === undefined) throw new Error('No such person.');
      const onlyId = only && (redactor ? redactor.pseudonym('user', only.id) : only.id);
      const chosen = onlyId ? findings.filter((f) => f.users.includes(onlyId)) : findings;
      const counts: Record<Severity, number> = { high: 0, medium: 0, low: 0, info: 0 };
      for (const f of chosen) counts[f.severity]++;
      if (q.format === 'csv') {
        return {
          kind: 'export',
          format: 'csv',
          filename: `signinlens-findings-${day}${suffix}.csv`,
          mime: 'text/csv;charset=utf-8',
          text: findingsCsv(chosen),
          redacted: !!redactor,
        };
      }
      const info = __SIL_BUILD_INFO__;
      return {
        kind: 'export',
        format: 'markdown',
        filename: `signinlens-report-${day}${suffix}.md`,
        mime: 'text/markdown;charset=utf-8',
        text: markdownReport({
          generatedAt: Date.now(),
          tool: {
            version: info.version,
            edition: info.edition,
            commit: info.commit,
            tag: info.tag,
          },
          first: s.first,
          last: s.last,
          interactiveRows: s.interactiveRows,
          nonInteractiveRows: s.nonInteractiveRows,
          users: s.users,
          files: s.files.map((f) => ({ name: f.fileName, rows: f.rows })),
          findings: chosen,
          counts,
          person: onlyId,
          disabled: a.rules.disabled,
          redacted: !!redactor,
        }),
        redacted: !!redactor,
      };
    }
  }
}

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const msg = event.data;
  switch (msg.type) {
    case 'ping':
      post({ type: 'pong', edition: __SIL_EDITION__ });
      break;
    case 'load':
      void load(msg.jobId, msg);
      break;
    case 'query':
      try {
        post({ type: 'result', reqId: msg.reqId, result: answer(msg.query) });
      } catch (err) {
        post({
          type: 'queryError',
          reqId: msg.reqId,
          message: err instanceof Error ? err.message : String(err),
        });
      }
      break;
    case 'clear':
      current?.controller.abort();
      current = null;
      analysed = null;
      break;
    case 'cancel':
      if (current?.jobId === msg.jobId) current.controller.abort();
      break;
  }
};

export type { LoadResult };
