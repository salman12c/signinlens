/** The people in the loaded data, for the user tabs. */
import type { Correlation } from '../correlate/index.ts';
import { userKey } from '../correlate/sessions.ts';
import type { SignInRecord } from '../parse/record.ts';
import type { Redactor } from '../redact/redactor.ts';
import type { Finding } from '../rules/types.ts';

export interface UserEntry {
  /** Position in the list. The same person keeps it when redaction is switched on or off. */
  key: number;
  /** Matches `Finding.user` and `Finding.users` (a pseudonym when redacted). */
  id: string;
  /** Text for the tab: the display name, or the username when the name is missing or shared. */
  name: string;
}

/**
 * Everyone who appears in the sign-ins, people with the most severe findings first (findings
 * arrive sorted that way), then by name.
 */
export function listUsers(
  records: readonly SignInRecord[],
  correlation: Pick<Correlation, 'nonInteractive'>,
  findings: readonly Finding[],
): UserEntry[] {
  const names = new Map<string, string | null>();
  for (const r of records) {
    const id = userKey(r);
    if (!names.get(id)) names.set(id, r.displayName);
  }
  for (const s of correlation.nonInteractive) if (!names.has(s.user)) names.set(s.user, null);

  const rank = new Map<string, number>();
  findings.forEach((f, i) => {
    for (const u of f.user ? [f.user, ...f.users] : f.users) if (!rank.has(u)) rank.set(u, i);
  });

  const uses = new Map<string, number>();
  for (const n of names.values()) if (n) uses.set(n, (uses.get(n) ?? 0) + 1);

  return [...names]
    .map(([id, n]) => ({ id, name: n && uses.get(n) === 1 ? n : id }))
    .sort(
      (a, b) =>
        (rank.get(a.id) ?? Infinity) - (rank.get(b.id) ?? Infinity) ||
        a.name.localeCompare(b.name, 'en'),
    )
    .map((u, key) => ({ key, ...u }));
}

/** The same list with every name replaced by its pseudonym. */
export const redactUsers = (users: readonly UserEntry[], redactor: Redactor): UserEntry[] =>
  users.map((u) => {
    const p = redactor.pseudonym('user', u.id);
    return { key: u.key, id: p, name: p };
  });
