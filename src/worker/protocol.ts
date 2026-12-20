/** Messages between the UI thread and the analysis worker. Extended in phase 4. */
export type WorkerRequest = { type: 'ping' };
export type WorkerResponse = { type: 'pong'; edition: 'full' | 'lite' };
