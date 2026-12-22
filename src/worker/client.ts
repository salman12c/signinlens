import AnalysisWorker from './index.ts?worker&inline';
import type { CoverageReport } from '../core/schema/coverage.ts';
import type { Progress } from '../core/pipeline.ts';
import type {
  LoadExtras,
  LoadFile,
  LoadSummary,
  Query,
  QueryResult,
  WorkerRequest,
  WorkerResponse,
} from './protocol';

export interface LoadCallbacks {
  onCoverage?(coverage: CoverageReport): void;
  onProgress?(progress: Progress): void;
}

export type LoadOutcome =
  | { status: 'done'; summary: LoadSummary }
  | { status: 'cancelled' }
  | { status: 'error'; message: string };

/**
 * UI-side handle on the analysis worker (an inlined Blob-URL worker, allowed by
 * `worker-src blob:`). Cancel is guaranteed: the worker is asked to stop, and if it doesn't
 * confirm quickly it is terminated and replaced.
 */
export class AnalysisClient {
  private worker: Worker = new AnalysisWorker();
  private nextReq = 1;
  private readonly pending = new Map<
    number,
    { resolve: (r: QueryResult) => void; reject: (e: Error) => void }
  >();
  private nextJob = 1;
  private active: {
    jobId: number;
    resolve: (o: LoadOutcome) => void;
    callbacks: LoadCallbacks;
  } | null = null;

  constructor() {
    this.attach();
  }

  private attach() {
    this.worker.onmessage = (e: MessageEvent<WorkerResponse>) => this.handle(e.data);
    this.worker.onerror = (e) => {
      e.preventDefault();
      this.finish({ status: 'error', message: e.message || 'The analysis worker failed.' });
    };
  }

  private handle(msg: WorkerResponse) {
    if (msg.type === 'result' || msg.type === 'queryError') {
      const p = this.pending.get(msg.reqId);
      this.pending.delete(msg.reqId);
      if (msg.type === 'result') p?.resolve(msg.result);
      else p?.reject(new Error(msg.message));
      return;
    }
    if (msg.type === 'pong' || !this.active || msg.jobId !== this.active.jobId) return;
    switch (msg.type) {
      case 'coverage':
        this.active.callbacks.onCoverage?.(msg.coverage);
        break;
      case 'progress':
        this.active.callbacks.onProgress?.(msg.progress);
        break;
      case 'done':
        this.finish({ status: 'done', summary: msg.summary });
        break;
      case 'cancelled':
        this.finish({ status: 'cancelled' });
        break;
      case 'error':
        this.finish({ status: 'error', message: msg.message });
        break;
    }
  }

  private finish(outcome: LoadOutcome) {
    const active = this.active;
    this.active = null;
    active?.resolve(outcome);
  }

  ping(timeoutMs = 5000): Promise<boolean> {
    return new Promise((resolve) => {
      const timer = setTimeout(() => resolve(false), timeoutMs);
      const listener = (e: MessageEvent<WorkerResponse>) => {
        if (e.data.type !== 'pong') return;
        clearTimeout(timer);
        this.worker.removeEventListener('message', listener);
        resolve(true);
      };
      this.worker.addEventListener('message', listener);
      this.send({ type: 'ping' });
    });
  }

  load(
    files: LoadFile[],
    callbacks: LoadCallbacks = {},
    extras: LoadExtras = {},
  ): Promise<LoadOutcome> {
    if (this.active) this.finish({ status: 'cancelled' });
    const jobId = this.nextJob++;
    return new Promise((resolve) => {
      this.active = { jobId, resolve, callbacks };
      this.send({ type: 'load', jobId, files, extras });
    });
  }

  /** Asks the worker about the loaded dataset (findings, a narrative, an export). */
  query<K extends Query['kind']>(
    query: Extract<Query, { kind: K }>,
  ): Promise<Extract<QueryResult, { kind: K }>> {
    const reqId = this.nextReq++;
    return new Promise((resolve, reject) => {
      this.pending.set(reqId, {
        resolve: resolve as (r: QueryResult) => void,
        reject,
      });
      this.send({ type: 'query', reqId, query });
    });
  }

  /** Stops any load and makes the worker forget the loaded data. */
  clear() {
    this.finish({ status: 'cancelled' });
    this.send({ type: 'clear' });
  }

  cancel(graceMs = 750) {
    const active = this.active;
    if (!active) return;
    this.send({ type: 'cancel', jobId: active.jobId });
    setTimeout(() => {
      if (this.active?.jobId !== active.jobId) return;
      // The worker didn't stop in time: replace it. Nothing is lost that the user wanted.
      this.worker.terminate();
      for (const p of this.pending.values()) p.reject(new Error('The analysis was cancelled.'));
      this.pending.clear();
      this.worker = new AnalysisWorker();
      this.attach();
      this.finish({ status: 'cancelled' });
    }, graceMs);
  }

  private send(msg: WorkerRequest) {
    this.worker.postMessage(msg);
  }
}
