/**
 * KQL hunting queries for a finding, for Microsoft Sentinel / Log Analytics and for Microsoft
 * Defender XDR advanced hunting. Table and column names are taken from Microsoft Learn:
 * - SigninLogs and AADNonInteractiveUserSignInLogs (azure-monitor/reference/tables), both with
 *   TimeGenerated, UserPrincipalName, IPAddress, SessionId, CorrelationId, … (all string but
 *   TimeGenerated).
 * - EntraIdSignInEvents (defender-xdr/advanced-hunting-entraidsigninevents-table, preview; it
 *   replaced AADSignInEventsBeta on 19 Oct 2026), with Timestamp, AccountUpn, IPAddress,
 *   SessionId, CorrelationId, RequestId, ErrorCode (int), LogonType.
 *
 * With redaction on, values are pseudonyms in angle brackets and the query says to replace them.
 */
import type { Pivot } from '../rules/types.ts';

export type KqlTarget = 'sentinel' | 'defender';

export interface KqlOptions {
  /** Comment line naming the finding. */
  title: string;
  redacted: boolean;
  /** Minutes added before `from` and after `to` (default 60). */
  padMinutes?: number;
}

/** A KQL string literal. */
export function kqlString(v: string): string {
  return `"${v.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, ' ')}"`;
}

const dyn = (values: readonly string[], redacted: boolean) =>
  `dynamic([${values.map((v) => kqlString(redacted ? `<${v}>` : v)).join(', ')}])`;

const kqlTime = (t: number) => `datetime(${new Date(t).toISOString().replace(/\.000Z$/, 'Z')})`;

interface Columns {
  time: string;
  user: string;
  tables: string;
  project: string;
}

const COLUMNS: Record<KqlTarget, Columns> = {
  sentinel: {
    time: 'TimeGenerated',
    user: 'UserPrincipalName',
    tables: 'union withsource=Table SigninLogs, AADNonInteractiveUserSignInLogs',
    project:
      'TimeGenerated, Table, UserPrincipalName, IPAddress, AutonomousSystemNumber, Location, AppDisplayName, ResourceDisplayName, ClientAppUsed, UserAgent, ResultType, ResultDescription, AuthenticationRequirement, ConditionalAccessStatus, SessionId, CorrelationId, UniqueTokenIdentifier',
  },
  defender: {
    time: 'Timestamp',
    user: 'AccountUpn',
    tables: 'EntraIdSignInEvents',
    project:
      'Timestamp, AccountUpn, IPAddress, Application, ResourceDisplayName, ClientAppUsed, UserAgent, ErrorCode, AuthenticationRequirement, ConditionalAccessStatus, LogonType, SessionId, CorrelationId, RequestId',
  },
};

export function kqlFor(pivot: Pivot, target: KqlTarget, opts: KqlOptions): string {
  const c = COLUMNS[target];
  const pad = (opts.padMinutes ?? 60) * 60_000;
  const lines: string[] = [`// ${opts.title.replace(/[\r\n]+/g, ' ')}`];
  lines.push('// Generated offline by SignInLens; not tested against your workspace.');
  if (opts.redacted) {
    lines.push(
      '// Redacted: replace each <user-NN>, <ip-NN>, <session-NN>, <id-NN> with the real value first.',
    );
  }
  if (pivot.from !== null) lines.push(`let start = ${kqlTime(pivot.from - pad)};`);
  if (pivot.to !== null) lines.push(`let end = ${kqlTime(pivot.to + pad)};`);

  const filters: string[] = [];
  const lets: [string, readonly string[], string, 'in~' | 'in'][] = [
    ['users', pivot.users.filter((u) => u !== '(unknown user)'), c.user, 'in~'],
    ['ips', pivot.ips, 'IPAddress', 'in'],
    ['sessions', pivot.sessionIds, 'SessionId', 'in~'],
    ['correlations', pivot.correlationIds, 'CorrelationId', 'in~'],
  ];
  for (const [name, values, column, op] of lets) {
    if (!values.length) continue;
    lines.push(`let ${name} = ${dyn(values, opts.redacted)};`);
    filters.push(`${column} ${op} (${name})`);
  }

  lines.push(c.tables);
  if (pivot.from !== null && pivot.to !== null)
    lines.push(`| where ${c.time} between (start .. end)`);
  else if (pivot.from !== null) lines.push(`| where ${c.time} >= start`);
  else if (pivot.to !== null) lines.push(`| where ${c.time} <= end`);
  if (filters.length) lines.push(`| where ${filters.join('\n    or ')}`);
  lines.push(`| project ${c.project}`);
  lines.push(`| order by ${c.time} asc`);
  return lines.join('\n');
}
