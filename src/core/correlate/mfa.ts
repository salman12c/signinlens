/**
 * How MFA was satisfied, from the AuthDetails flags (observed format) and the main export's
 * free-text MFA result (Microsoft's documented wording; see docs/export-format.md).
 */
import { AUTH } from '../parse/auth-flags.ts';

export interface MfaState {
  byClaim: boolean;
  performed: boolean;
  failed: boolean;
}

const BY_CLAIM = /satisfied by claim/i;
const PERFORMED = /MFA (successfully )?completed/i;
const FAILED = /^MFA denied/i;

export function mfaState(mfaResult: string | null, flags: number): MfaState {
  const text = mfaResult ?? '';
  return {
    byClaim: !!(flags & AUTH.PREVIOUSLY_SATISFIED) || BY_CLAIM.test(text),
    performed: !!(flags & AUTH.MFA_PERFORMED) || PERFORMED.test(text),
    failed: !!(flags & AUTH.MFA_FAILED) || FAILED.test(text),
  };
}
