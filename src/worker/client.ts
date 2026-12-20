import AnalysisWorker from './index.ts?worker&inline';
import type { WorkerRequest, WorkerResponse } from './protocol';

/** Start the inlined worker (Blob URL, allowed by `worker-src blob:`) and confirm it answers. */
export function pingWorker(timeoutMs = 5000): Promise<WorkerResponse> {
  return new Promise((resolve, reject) => {
    const worker: Worker = new AnalysisWorker();
    const timer = setTimeout(() => {
      worker.terminate();
      reject(new Error('worker did not answer'));
    }, timeoutMs);
    worker.onmessage = (e: MessageEvent<WorkerResponse>) => {
      clearTimeout(timer);
      worker.terminate();
      resolve(e.data);
    };
    worker.onerror = (e) => {
      clearTimeout(timer);
      worker.terminate();
      reject(new Error(e.message || 'worker failed to start'));
    };
    const ping: WorkerRequest = { type: 'ping' };
    worker.postMessage(ping);
  });
}
