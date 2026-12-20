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
import { evaluateRules, type RuleResult } from '../core/rules/index.ts';
import { Redactor } from '../core/redact/redactor.ts';
import { RuleContext } from '../core/rules/context.ts';
import { Narrator } from '../core/explain/narrative.ts';
import { markdownReport } from '../core/report/markdown.ts';
import { findingsCsv } from '../core/report/csv.ts';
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
let analysed: {
  load: LoadResult;
  correlation: Correlation;
  enricher: Enricher;
  rules: RuleResult;
  summary: LoadSummary;
  /** Built on first use. */
  redactor?: Redactor;
  narrator?: Narrator;
} | null = null;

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

/** Where every redaction decision is made: the UI only ever receives the redacted values. */
function answer(q: Query): QueryResult {
  const a = analysed;
  if (!a) throw new Error('Nothing is loaded.');
  const redactor = q.redact
    ? (a.redactor ??= Redactor.fromDataset(a.load.interactive, a.correlation))
    : null;
  const findings = redactor ? a.rules.findings.map((f) => redactor.finding(f)) : a.rules.findings;
  switch (q.kind) {
    case 'findings':
      return { kind: 'findings', findings, redacted: !!redactor };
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
      const ip = (v: string | null) => (redactor ? redactor.ip(v) : v);
      const user = (v: string | null) => (redactor ? redactor.user(v) : v);
      const rows: TimelineRow[] = [];
      for (const i of f.records) {
        const r = a.load.interactive[i];
        const e = a.correlation.enrichment[i];
        if (!r || !e) continue;
        rows.push({
          kind: 'interactive',
          record: i,
          time: r.timestamp,
          last: null,
          count: 1,
          user: user(r.upn ?? r.userId),
          app: e.app?.name ?? r.appName,
          ip: ip(r.ip),
          network: e.network.name,
          networkClass: e.network.classification?.class ?? null,
          place: [r.geo?.city, r.geo?.country].filter(Boolean).join(', ') || null,
          result: r.status,
          errorCode: r.errorCode,
        });
      }
      for (const ref of f.nonInteractive) {
        const sum = a.correlation.nonInteractive[ref.summary];
        if (!sum) continue;
        for (const si of ref.slices) {
          const sl = sum.slices[si];
          if (!sl) continue;
          const apps = Object.entries(sl.apps).sort((x, y) => y[1] - x[1]);
          rows.push({
            kind: 'noninteractive',
            record: null,
            time: sl.first,
            last: sl.last,
            count: sl.count,
            user: user(sum.user),
            app: apps.length ? apps[0]![0] + (apps.length > 1 ? ` +${apps.length - 1}` : '') : null,
            ip: ip(sl.ip),
            network: sl.networkName,
            networkClass: sl.networkClass,
            place: [sl.city, sl.country].filter(Boolean).join(', ') || null,
            result: `${sl.successes} ok, ${sl.failures} failed`,
            errorCode: null,
          });
        }
      }
      rows.sort((x, y) => (x.time ?? 0) - (y.time ?? 0));
      return { kind: 'timeline', rows, redacted: !!redactor };
    }
    case 'export': {
      const s = a.summary;
      const day = new Date().toISOString().slice(0, 10).replace(/-/g, '');
      const suffix = redactor ? '-redacted' : '';
      if (q.format === 'csv') {
        return {
          kind: 'export',
          format: 'csv',
          filename: `signinlens-findings-${day}${suffix}.csv`,
          mime: 'text/csv;charset=utf-8',
          text: findingsCsv(findings),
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
          findings,
          counts: a.rules.counts,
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
    case 'cancel':
      if (current?.jobId === msg.jobId) current.controller.abort();
      break;
  }
};

export type { LoadResult };
