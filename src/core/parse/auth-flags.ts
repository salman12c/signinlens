/**
 * Compact summary of a sign-in's AuthDetails steps as bit flags. Non-interactive AuthDetails
 * files can hold one row per request (hundreds of thousands), so those are kept only as flags
 * keyed by a hash of the Request ID; interactive steps are also kept in full for evidence.
 */
import type { AuthDetailRecord } from './record.ts';

export const AUTH = {
  /** "Previously satisfied": MFA came from a claim already in the token. */
  PREVIOUSLY_SATISFIED: 1,
  /** A second factor was performed and succeeded in this sign-in. */
  MFA_PERFORMED: 2,
  /** A second factor was attempted and failed (denied, timed out). */
  MFA_FAILED: 4,
  PASSWORD_OK: 8,
  PASSWORD_FAILED: 16,
} as const;

const PASSWORD = /^password$/i;
const PREVIOUSLY = /^previously satisfied$/i;

export function authFlags(step: Pick<AuthDetailRecord, 'authMethod' | 'succeeded'>): number {
  const m = step.authMethod ?? '';
  if (PREVIOUSLY.test(m)) return step.succeeded === false ? 0 : AUTH.PREVIOUSLY_SATISFIED;
  if (PASSWORD.test(m)) return step.succeeded === false ? AUTH.PASSWORD_FAILED : AUTH.PASSWORD_OK;
  if (!m) return 0;
  return step.succeeded === false ? AUTH.MFA_FAILED : step.succeeded ? AUTH.MFA_PERFORMED : 0;
}

export function flagsOf(steps: readonly AuthDetailRecord[] | undefined): number {
  return steps ? steps.reduce((f, s) => f | authFlags(s), 0) : 0;
}
