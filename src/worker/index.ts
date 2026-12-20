/// <reference lib="webworker" />
/**
 * Analysis worker entry. Phase 2 only answers a ping so the end-to-end tests can prove a
 * Blob-URL worker starts under the shipped CSP. Parsing and analysis arrive in phase 4.
 */
import type { WorkerRequest, WorkerResponse } from './protocol';

declare const self: DedicatedWorkerGlobalScope;

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const msg = event.data;
  if (msg.type === 'ping') {
    const reply: WorkerResponse = { type: 'pong', edition: __SIL_EDITION__ };
    self.postMessage(reply);
  }
};
