/** Messages between the UI thread and the analysis worker. */
import type { CoverageReport, Slot } from '../core/schema/coverage.ts';
import type { CorrelationStats } from '../core/correlate/index.ts';
import type { DisabledRule, Severity } from '../core/rules/index.ts';
import type { FileStats, Progress } from '../core/pipeline.ts';
import type { Finding } from '../core/rules/types.ts';
import type { Narrative } from '../core/explain/narrative.ts';
import type { Travel } from '../core/report/travel.ts';
import type { UserEntry } from '../core/report/users.ts';

/** Questions the UI asks about the analysed dataset. `redact` switches every value to pseudonyms. */
export type Query =
  | { kind: 'findings'; redact: boolean }
  | { kind: 'narrative'; record: number; redact: boolean }
  | { kind: 'timeline'; findingId: string; redact: boolean }
  /** `user` is a UserEntry key: a position, so no name crosses over when redaction is on. */
  | { kind: 'travel'; user: number; redact: boolean }
  /** `user` limits the export to one person's findings. */
  | { kind: 'export'; format: 'markdown' | 'csv'; user: number | null; redact: boolean };

export type QueryResult =
  | { kind: 'findings'; findings: Finding[]; users: UserEntry[]; redacted: boolean }
  | { kind: 'narrative'; narrative: Narrative; redacted: boolean }
  | {
      kind: 'timeline';
      rows: TimelineRow[];
      /** Token replay only: the whole session, by network. */
      session: TimelineRow[] | null;
      redacted: boolean;
    }
  | { kind: 'travel'; travel: Travel; redacted: boolean }
  | {
      kind: 'export';
      format: 'markdown' | 'csv';
      filename: string;
      mime: string;
      text: string;
      redacted: boolean;
    };

/**
 * One line of a finding's timeline: an interactive sign-in, or a non-interactive network slice
 * (many token requests from one network, summarised).
 */
export interface TimelineRow {
  kind: 'interactive' | 'noninteractive';
  /** Interactive record index (for the narrative query); null for non-interactive slices. */
  record: number | null;
  time: number | null;
  /** Last request in a non-interactive slice. */
  last: number | null;
  /** Requests in a non-interactive slice; 1 for an interactive sign-in. */
  count: number;
  user: string | null;
  app: string | null;
  ip: string | null;
  network: string | null;
  /** In words, such as "VPN provider". */
  networkType: string | null;
  place: string | null;
  /** success / failure / interrupted / unknown, or "n ok, m failed" for a slice. */
  result: string;
  errorCode: number | null;
  /** The row the finding is about: the different network, or the second end of a trip. */
  flagged: boolean;
}

/** Optional user-supplied lists, held in worker memory only. */
export interface LoadExtras {
  /** The organisation's known egress: ASNs, CIDRs or IPs (see core/enrich/allowlist.ts). */
  allowlist?: string;
  /** Full edition: a range pack built with `pnpm range-pack`. Ignored by the lite edition. */
  rangePack?: string;
}

export interface LoadFile {
  name: string;
  slot: Slot;
  /** File objects are structured-cloned by reference; their bytes are not copied. */
  file: Blob;
}

export interface LoadSummary {
  files: FileStats[];
  interactiveRows: number;
  nonInteractiveRows: number;
  authDetailRequests: number;
  users: number;
  /** Earliest and latest timestamps across loaded sign-ins (ms since epoch). */
  first: number | null;
  last: number | null;
  elapsedMs: number;
  /** Interactive sign-ins per network class (enrichment smoke check until the overview lands). */
  networkClasses: Record<string, number>;
  allowlistEntries: number;
  allowlistRejected: number;
  /** Range pack (full edition): ranges loaded, lines rejected, the pack's own date. */
  rangePack: { entries: number; rejected: number; date: string | null } | null;
  correlation: CorrelationStats & { overflowed: number };
  /** Findings overview until the findings view lands (phase 9). */
  findings: {
    counts: Record<Severity, number>;
    disabled: DisabledRule[];
    top: { id: string; ruleId: string; severity: Severity; summary: string }[];
  };
}

export type WorkerRequest =
  | { type: 'ping' }
  | { type: 'load'; jobId: number; files: LoadFile[]; extras?: LoadExtras }
  | { type: 'cancel'; jobId: number }
  /** Stops any load and forgets the loaded data. */
  | { type: 'clear' }
  | { type: 'query'; reqId: number; query: Query };

export type WorkerResponse =
  | { type: 'pong'; edition: 'full' | 'lite' }
  | { type: 'coverage'; jobId: number; coverage: CoverageReport }
  | { type: 'progress'; jobId: number; progress: Progress }
  | { type: 'done'; jobId: number; summary: LoadSummary }
  | { type: 'cancelled'; jobId: number }
  | { type: 'error'; jobId: number; message: string }
  | { type: 'result'; reqId: number; result: QueryResult }
  | { type: 'queryError'; reqId: number; message: string };
