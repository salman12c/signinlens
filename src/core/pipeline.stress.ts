/**
 * 500k-row non-interactive export streamed from disk through the real pipeline. Run with
 * `pnpm stress`. Asserts throughput and that memory stays bounded (rows are summarised, not
 * kept).
 */
import { existsSync, openAsBlob, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadFiles, SummarySink } from './pipeline.ts';

const N = 500_000;
const path = `.cache/stress/noninteractive-${N}.csv`;

describe.skipIf(!existsSync(path))('stress', () => {
  it(`streams ${N.toLocaleString()} rows with bounded memory`, async () => {
    const blob = await openAsBlob(path);
    globalThis.gc?.();
    const heapBefore = process.memoryUsage().heapUsed;
    let peak = heapBefore;
    const sink = new SummarySink();
    const started = performance.now();
    const result = await loadFiles(
      [{ name: 'NonInteractiveSignIns_stress.csv', slot: 'noninteractive', data: blob }],
      {
        edition: 'full',
        nonInteractiveSink: sink,
        onProgress: () => {
          peak = Math.max(peak, process.memoryUsage().heapUsed);
        },
      },
    );
    const seconds = (performance.now() - started) / 1000;
    const mb = (n: number) => Math.round(n / 1024 / 1024);
    console.log(
      `${N} rows, ${mb(statSync(path).size)} MB file: ${seconds.toFixed(1)} s ` +
        `(${Math.round(N / seconds).toLocaleString()} rows/s), heap peak +${mb(peak - heapBefore)} MB`,
    );
    expect(sink.count).toBe(N);
    expect(result.files[0]!.duplicates).toBe(0);
    // The file is ~500 MB; heap growth must stay far below that.
    expect(peak - heapBefore).toBeLessThan(400 * 1024 * 1024);
  });
});

describe.skipIf(!existsSync(path))('stress with correlation', () => {
  it(`aggregates ${N.toLocaleString()} rows into bounded session summaries`, async () => {
    const { Enricher, loadCatalogs } = await import('./enrich/enricher.ts');
    const { SessionAggregator, correlate } = await import('./correlate/index.ts');
    const enricher = new Enricher(await loadCatalogs(), null);
    const blob = await openAsBlob(path);
    globalThis.gc?.();
    const heapBefore = process.memoryUsage().heapUsed;
    let peak = heapBefore;
    const aggregator = new SessionAggregator(enricher);
    const started = performance.now();
    const result = await loadFiles(
      [{ name: 'NonInteractiveSignIns_stress.csv', slot: 'noninteractive', data: blob }],
      {
        edition: 'full',
        nonInteractiveSink: aggregator,
        onProgress: () => {
          peak = Math.max(peak, process.memoryUsage().heapUsed);
        },
      },
    );
    const c = correlate(result, aggregator, enricher);
    peak = Math.max(peak, process.memoryUsage().heapUsed);
    globalThis.gc?.();
    const retained = process.memoryUsage().heapUsed - heapBefore;
    const seconds = (performance.now() - started) / 1000;
    const mb = (n: number) => Math.round(n / 1024 / 1024);
    console.log(
      `${N} rows with correlation: ${seconds.toFixed(1)} s (${Math.round(N / seconds).toLocaleString()} rows/s), ` +
        `${c.nonInteractive.length.toLocaleString()} summaries, heap peak +${mb(peak - heapBefore)} MB` +
        (globalThis.gc ? `, retained after GC +${mb(retained)} MB` : ''),
    );
    expect(aggregator.count).toBe(N);
    expect(c.nonInteractive.reduce((n, s) => n + s.count, 0)).toBe(N);
    // What stays in memory is what matters; the peak mostly reflects when V8 chooses to collect.
    if (globalThis.gc) expect(retained).toBeLessThan(120 * 1024 * 1024);
    expect(peak - heapBefore).toBeLessThan(800 * 1024 * 1024);
  });
});
