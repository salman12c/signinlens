/**
 * Load pipeline: header checks → coverage report → streaming parse → canonical records.
 * Pure TypeScript with no DOM, used by the worker and directly by Node tests.
 *
 * Files are processed in a fixed order whatever order they were dropped in: interactive
 * sign-ins, interactive AuthDetails, non-interactive AuthDetails, then non-interactive sign-ins.
 * So when non-interactive rows stream past, the interactive sessions and tokens they may join are
 * already known, and their AuthDetails flags are ready. Non-interactive rows go to a sink (the
 * correlation engine's session aggregator) rather than an array, so a 500k-row export never sits
 * in memory as raw rows.
 */
import type { Edition } from './schema/edition.ts';
import {
  analyseFile,
  buildCoverage,
  type CoverageReport,
  type FileReport,
  type Slot,
} from './schema/coverage.ts';
import { readHeaderRow, streamCsv } from './parse/csv-stream.ts';
import { cyrb53 } from './parse/hash.ts';
import { Interner } from './parse/intern.ts';
import { authFlags } from './parse/auth-flags.ts';
import {
  buildAuthDetail,
  SigninRecordBuilder,
  type AuthDetailRecord,
  type SignInRecord,
  type ValueProblem,
} from './parse/record.ts';

export interface InputFile {
  name: string;
  slot: Slot;
  data: Blob;
}

export interface FileStats {
  fileName: string;
  slot: Slot;
  kind: FileReport['kind'];
  loaded: boolean;
  rows: number;
  duplicates: number;
  quoteErrors: number;
  problems: Record<ValueProblem, number>;
  fatal?: string;
}

export interface Progress {
  fileIndex: number;
  fileCount: number;
  fileName: string;
  bytesRead: number;
  bytesTotal: number;
  /** Rows loaded so far across all files. */
  rows: number;
}

/** Receives non-interactive records one at a time. Must not keep them all. */
export interface RecordSink {
  /** Called once, after all interactive sign-ins are loaded and before any non-interactive row. */
  beforeNonInteractive?(interactive: readonly SignInRecord[]): void;
  /** `authFlags`: the row's AuthDetails steps as AUTH bit flags (0 when none were loaded). */
  add(record: SignInRecord, authFlags: number): void;
}

/** Default non-interactive sink: counts only. Replaced by session aggregation in phase 6. */
export class SummarySink implements RecordSink {
  count = 0;
  users = new Set<string>();
  first: number | null = null;
  last: number | null = null;
  add(r: SignInRecord): void {
    this.count++;
    if (r.upn) this.users.add(r.upn);
    if (r.timestamp !== null) {
      if (this.first === null || r.timestamp < this.first) this.first = r.timestamp;
      if (this.last === null || r.timestamp > this.last) this.last = r.timestamp;
    }
  }
}

export interface LoadResult {
  cancelled: boolean;
  coverage: CoverageReport;
  files: FileStats[];
  interactive: SignInRecord[];
  /** Interactive AuthDetails steps grouped by Request ID. */
  authDetails: Map<string, AuthDetailRecord[]>;
  /** Non-interactive AuthDetails rows that matched no non-interactive sign-in. */
  unmatchedNonInteractiveAuthDetails: number;
}

export interface LoadOptions {
  edition: Edition;
  signal?: AbortSignal;
  nonInteractiveSink?: RecordSink;
  onCoverage?(coverage: CoverageReport): void;
  onProgress?(progress: Progress): void;
}

const emptyProblems = (): Record<ValueProblem, number> => ({
  timestamp: 0,
  ip: 0,
  asn: 0,
  guid: 0,
});

/** Key that identifies the same sign-in appearing in two overlapping exports. */
function signinKey(r: SignInRecord, cells: readonly string[]): number {
  if (!r.requestId) return cyrb53(`${r.slot}\u0000${cells.join('\u0001')}`);
  return cyrb53(
    [
      r.slot,
      r.requestId,
      r.timestamp,
      r.uniqueTokenId,
      r.appId,
      r.resourceId,
      r.status,
      r.errorCode,
    ].join('\u0001'),
  );
}

export async function loadFiles(inputs: InputFile[], options: LoadOptions): Promise<LoadResult> {
  const reports: FileReport[] = [];
  for (const input of inputs) {
    reports.push(analyseFile(input.name, await readHeaderRow(input.data), input.slot));
  }
  const coverage = buildCoverage(reports, options.edition);
  options.onCoverage?.(coverage);

  const interner = new Interner();
  const sink: RecordSink = options.nonInteractiveSink ?? new SummarySink();
  const interactive: SignInRecord[] = [];
  const authDetails = new Map<string, AuthDetailRecord[]>();
  /** Non-interactive AuthDetails as flags, keyed by hash of the Request ID; drained as rows join. */
  const nonInteractiveFlags = new Map<number, number>();
  const seenSignins = new Set<number>();
  const seenAuth = new Set<number>();
  let nextId = 0;
  let totalRows = 0;
  let cancelled = false;
  let sinkPrepared = false;

  const files: FileStats[] = inputs.map((input, i) => ({
    fileName: input.name,
    slot: input.slot,
    kind: reports[i]!.kind,
    loaded: false,
    rows: 0,
    duplicates: 0,
    quoteErrors: 0,
    problems: emptyProblems(),
  }));

  const rank = (i: number): number => {
    const { kind } = reports[i]!;
    const slot = inputs[i]!.slot;
    if (kind === 'signins') return slot === 'interactive' ? 0 : 3;
    if (kind === 'authDetails') return slot === 'interactive' ? 1 : 2;
    return 9;
  };
  const order = inputs.map((_, i) => i).sort((a, b) => rank(a) - rank(b) || a - b);

  for (const fileIndex of order) {
    const input = inputs[fileIndex]!;
    const report = reports[fileIndex]!;
    const stats = files[fileIndex]!;
    if (cancelled || (report.kind !== 'signins' && report.kind !== 'authDetails')) continue;

    let onRows: (rows: string[][], firstRow: number) => void;
    if (report.kind === 'signins') {
      const builder = new SigninRecordBuilder(report.mapping, interner);
      const onProblem = (p: ValueProblem) => stats.problems[p]++;
      const nonInteractive = input.slot === 'noninteractive';
      if (nonInteractive && !sinkPrepared) {
        sink.beforeNonInteractive?.(interactive);
        sinkPrepared = true;
      }
      onRows = (rows, firstRow) => {
        for (let i = 0; i < rows.length; i++) {
          const cells = rows[i]!;
          const record = builder.build(
            cells,
            { id: nextId, slot: input.slot, fileIndex, row: firstRow + i },
            onProblem,
          );
          const key = signinKey(record, cells);
          if (seenSignins.has(key)) {
            stats.duplicates++;
            continue;
          }
          seenSignins.add(key);
          nextId++;
          stats.rows++;
          if (!nonInteractive) {
            interactive.push(record);
            continue;
          }
          let flags = 0;
          if (record.requestId) {
            const h = cyrb53(record.requestId);
            flags = nonInteractiveFlags.get(h) ?? 0;
            nonInteractiveFlags.delete(h);
          }
          sink.add(record, flags);
        }
      };
    } else {
      const mapping = report.mapping;
      const interactiveSlot = input.slot === 'interactive';
      onRows = (rows) => {
        for (const cells of rows) {
          const key = cyrb53(cells.join('\u0001'));
          if (seenAuth.has(key)) {
            stats.duplicates++;
            continue;
          }
          seenAuth.add(key);
          const step = buildAuthDetail(cells, mapping, input.slot, interner);
          stats.rows++;
          if (!step.requestId) continue;
          if (interactiveSlot) {
            const list = authDetails.get(step.requestId);
            if (list) list.push(step);
            else authDetails.set(step.requestId, [step]);
          } else {
            const h = cyrb53(step.requestId);
            nonInteractiveFlags.set(h, (nonInteractiveFlags.get(h) ?? 0) | authFlags(step));
          }
        }
      };
    }

    const rowsBefore = totalRows;
    const result = await streamCsv(
      input.data,
      {
        onHeader: () => true,
        onRows: (rows, firstRow) => {
          onRows(rows, firstRow);
          totalRows = rowsBefore + stats.rows;
        },
        onProgress: (bytesRead, bytesTotal) =>
          options.onProgress?.({
            fileIndex,
            fileCount: inputs.length,
            fileName: input.name,
            bytesRead,
            bytesTotal,
            rows: totalRows,
          }),
      },
      options.signal ? { signal: options.signal } : {},
    );
    stats.quoteErrors = result.quoteErrors;
    if (result.fatal) stats.fatal = result.fatal;
    stats.loaded = !result.aborted && !result.fatal;
    if (result.aborted) cancelled = true;
  }

  if (!sinkPrepared && !cancelled) sink.beforeNonInteractive?.(interactive);
  interactive.sort((a, b) => (a.timestamp ?? 0) - (b.timestamp ?? 0) || a.id - b.id);
  return {
    cancelled,
    coverage,
    files,
    interactive,
    authDetails,
    unmatchedNonInteractiveAuthDetails: nonInteractiveFlags.size,
  };
}
