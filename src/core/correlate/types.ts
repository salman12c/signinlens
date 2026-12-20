/** Correlation output types. Plain data (no Maps), so views can be posted to the UI thread. */
import type { AsnClass } from '../enrich/asn.ts';
import type { Coords } from '../enrich/geo.ts';
import type { SignInStatus } from '../parse/values.ts';

export type SessionKeyKind = 'session' | 'correlation' | 'window';

/** A group of interactive sign-ins that belong together. */
export interface InteractiveSession {
  index: number;
  key: string;
  /** How the group was formed: Session ID, Correlation ID, or user + IP within 30 minutes. */
  kind: SessionKeyKind;
  sessionId: string | null;
  user: string;
  /** Indexes into the time-sorted interactive record array. */
  records: number[];
  first: number | null;
  last: number | null;
  ips: string[];
  asns: number[];
  countries: string[];
  apps: string[];
  successes: number;
  failures: number;
  deviceIds: string[];
  /** Any sign-in in the session came from a managed / compliant device. */
  managedDevice: boolean;
  compliantDevice: boolean;
  mfaPerformed: boolean;
  mfaByClaim: boolean;
  /** A second factor was denied or timed out in this session. */
  mfaFailed: boolean;
}

/** A trimmed copy of one non-interactive row, kept as evidence. */
export interface EvidenceRow {
  timestamp: number | null;
  requestId: string | null;
  ip: string | null;
  asn: number | null;
  location: string | null;
  appName: string | null;
  resourceName: string | null;
  userAgent: string | null;
  status: SignInStatus;
  errorCode: number | null;
  mfaResult: string | null;
  deviceId: string | null;
  compliant: boolean | null;
  managed: boolean | null;
  uniqueTokenId: string | null;
  fileIndex: number;
  row: number;
}

/** Non-interactive activity of one session from one network (IP + ASN). */
export interface NetworkSlice {
  ip: string | null;
  asn: number | null;
  asnSource: 'csv' | 'ip-lookup' | null;
  networkName: string | null;
  networkClass: AsnClass | null;
  country: string | null;
  city: string | null;
  coords: Coords | null;
  tor: boolean;
  allowlisted: string | null;
  ranges: string[];
  first: number | null;
  last: number | null;
  count: number;
  successes: number;
  failures: number;
  apps: Record<string, number>;
  resources: Record<string, number>;
  /** Tooling user-agent label → rows. */
  tooling: Record<string, number>;
  /** Administrative / scripting apps (curated `sensitive`) used from this network → rows. */
  sensitiveApps: Record<string, number>;
  mfaByClaim: number;
  /** Rows with no device ID that were neither managed nor compliant. */
  unmanaged: number;
  deviceIds: string[];
  /** First two and most recent rows from this network. */
  evidence: EvidenceRow[];
  /**
   * Filled by correlate() for slices joined to an interactive session: how this network differs
   * from the networks the interactive sign-ins came from.
   */
  divergence: { asn: boolean; country: boolean; ip: boolean } | null;
}

export type JoinKind = 'session' | 'token' | 'user';

/** Aggregated non-interactive activity for one session (or one user, when unkeyed). */
export interface NonInteractiveSummary {
  index: number;
  key: string;
  /** How rows were grouped: shared Session ID, a token seen interactively, or only the user. */
  join: JoinKind;
  sessionId: string | null;
  user: string;
  count: number;
  first: number | null;
  last: number | null;
  slices: NetworkSlice[];
  /** Further networks beyond the per-summary cap (counted, not kept). */
  droppedSlices: number;
  /** Interactive session this activity belongs to, if found. */
  interactiveSession: number | null;
}

export interface ValueStat {
  count: number;
  first: number;
}

/** What is normal for one user within this dataset (successful interactive sign-ins). */
export interface UserBaseline {
  user: string;
  displayName: string | null;
  signIns: number;
  successes: number;
  first: number | null;
  last: number | null;
  countries: Record<string, ValueStat>;
  asns: Record<string, ValueStat>;
  deviceIds: Record<string, ValueStat>;
  os: Record<string, ValueStat>;
  apps: Record<string, ValueStat>;
  networkClasses: Record<string, number>;
  /** Successful interactive sign-ins per UTC hour of day. */
  hoursUtc: number[];
}
