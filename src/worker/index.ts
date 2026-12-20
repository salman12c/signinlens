/// <reference lib="webworker" />
/**
 * Analysis worker. All parsing (and later enrichment, correlation and rules) happens here, off
 * the UI thread. Loaded data stays in this worker; the UI receives summaries and views, never
 * the raw non-interactive rows. The worker inherits the page CSP, so it cannot make network
 * requests either.
 */
import { loadFiles, SummarySink, type LoadResult } from '../core/pipeline.ts';
import { Enricher, loadCatalogs } from '../core/enrich/enricher.ts';
import { Allowlist } from '../core/enrich/allowlist.ts';
import type { LoadSummary, WorkerRequest, WorkerResponse } from './protocol';

declare const self: DedicatedWorkerGlobalScope;

let current: { jobId: number; controller: AbortController } | null = null;
// Held for phases 5–7 (enrichment, correlation, rules), which read it.
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- consumed from phase 6 onwards
let loaded: { result: LoadResult; nonInteractive: SummarySink } | null = null;

const post = (msg: WorkerResponse) => self.postMessage(msg);

async function load(jobId: number, msg: Extract<WorkerRequest, { type: 'load' }>) {
  current?.controller.abort();
  const controller = new AbortController();
  current = { jobId, controller };
  loaded = null;
  const started = performance.now();
  const sink = new SummarySink();
  // Start decoding datasets while the files stream in.
  const catalogsReady = loadCatalogs();
  const allowlist = msg.allowlist ? Allowlist.parse(msg.allowlist) : null;
  let lastProgress = 0;
  try {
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
    const enricher = new Enricher(await catalogsReady, allowlist);
    const networkClasses: Record<string, number> = {};
    for (const r of result.interactive) {
      const cls = enricher.network(r.ip, r.asn).classification?.class ?? 'unclassified';
      networkClasses[cls] = (networkClasses[cls] ?? 0) + 1;
    }
    loaded = { result, nonInteractive: sink };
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
    };
    post({ type: 'done', jobId, summary });
  } catch (err) {
    post({ type: 'error', jobId, message: err instanceof Error ? err.message : String(err) });
  } finally {
    if (current?.jobId === jobId) current = null;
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
    case 'cancel':
      if (current?.jobId === msg.jobId) current.controller.abort();
      break;
  }
};

export type { LoadResult };
