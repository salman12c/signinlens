import type { Finding } from '../core/rules/types';
import type { Severity } from '../core/rules/scoring';
import type { UserEntry } from '../core/report/users';

/** A person in the tabs and the people list. Values arrive from the worker already redacted. */
export interface Person extends UserEntry {
  count: number;
  /** Most severe finding, or null without findings. */
  top: Severity | null;
}

export const SEVERITY_LABEL: Record<Severity, string> = {
  high: 'High',
  medium: 'Medium',
  low: 'Low',
  info: 'Info',
};
export const SEV_ORDER: readonly Severity[] = ['high', 'medium', 'low', 'info'];

/** Findings arrive most severe first, so the first one seen for a person is their highest. */
export function countFindings(users: readonly UserEntry[], findings: readonly Finding[]): Person[] {
  const people = new Map(users.map((u): [string, Person] => [u.id, { ...u, count: 0, top: null }]));
  for (const f of findings)
    for (const id of new Set(f.users)) {
      const p = people.get(id);
      if (!p) continue;
      p.count++;
      p.top ??= f.severity;
    }
  return [...people.values()];
}
