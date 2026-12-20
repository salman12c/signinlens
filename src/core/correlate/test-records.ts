/** Test helper: a SignInRecord with every field null except the ones given. */
import { SIGNIN_FIELD_KEYS } from '../schema/fields.ts';
import type { SignInRecord } from '../parse/record.ts';

let seq = 0;
export function rec(over: Partial<SignInRecord>): SignInRecord {
  const base = Object.fromEntries(
    SIGNIN_FIELD_KEYS.map((k) => [k, null]),
  ) as unknown as SignInRecord;
  const id = seq++;
  return {
    ...base,
    id,
    slot: 'interactive',
    fileIndex: 0,
    row: id + 1,
    status: 'success',
    geo: null,
    ...over,
  };
}
export const T0 = Date.UTC(2026, 10, 2, 9, 0);
export const min = (n: number) => T0 + n * 60_000;
