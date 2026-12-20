import AnalysisWorker from './index.ts?worker&inline';
import type { CoverageReport } from '../core/schema/coverage.ts';
import type { Progress } from '../core/pipeline.ts';
import type { LoadFile, LoadSummary, WorkerRequest, WorkerResponse } from './protocol';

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

  load(files: LoadFile[], callbacks: LoadCallbacks = {}): Promise<LoadOutcome> {
    if (this.active) this.finish({ status: 'cancelled' });
    const jobId = this.nextJob++;
    return new Promise((resolve) => {
      this.active = { jobId, resolve, callbacks };
      this.send({ type: 'load', jobId, files });
    });
  }

  cancel(graceMs = 750) {
    const active = this.active;
    if (!active) return;
    this.send({ type: 'cancel', jobId: active.jobId });
    setTimeout(() => {
      if (this.active?.jobId !== active.jobId) return;
      // The worker didn't stop in time: replace it. Nothing is lost that the user wanted.
      this.worker.terminate();
      this.worker = new AnalysisWorker();
      this.attach();
      this.finish({ status: 'cancelled' });
    }, graceMs);
  }

  private send(msg: WorkerRequest) {
    this.worker.postMessage(msg);
  }
}
