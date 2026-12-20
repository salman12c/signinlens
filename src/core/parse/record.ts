/**
 * Canonical records built from CSV rows. Everything downstream (enrichment, correlation, rules,
 * explainer) reads these, never raw cells.
 */
import type { HeaderMapping } from '../schema/columns.ts';
import type { Slot } from '../schema/coverage.ts';
import {
  SIGNIN_FIELDS,
  type AuthDetailField,
  type FieldType,
  type SigninField,
} from '../schema/fields.ts';
import { Interner } from './intern.ts';
import {
  clean,
  parseAsn,
  parseBool,
  parseEnum,
  parseGuid,
  parseIntCell,
  parseIp,
  parseLocation,
  parseStatus,
  parseTimestamp,
  type ParsedLocation,
  type SignInStatus,
} from './values.ts';

type ValueOf<T extends FieldType> = T extends 'datetime' | 'int'
  ? number
  : T extends 'bool'
    ? boolean
    : string;

/** One canonical field value per sign-in field; null when blank, absent or unparseable. */
export type SigninValues = {
  -readonly [K in SigninField]: ValueOf<(typeof SIGNIN_FIELDS)[K]['type']> | null;
};

export interface SignInRecord extends Omit<SigninValues, 'status'> {
  /** Stable index across the whole analysis (assigned in load order). */
  id: number;
  slot: Slot;
  fileIndex: number;
  /** 1-based data row number within its file (header excluded), for evidence. */
  row: number;
  status: SignInStatus;
  geo: ParsedLocation | null;
}

export interface AuthDetailRecord {
  slot: Slot;
  requestId: string | null;
  timestamp: number | null;
  authMethod: string | null;
  authMethodDetail: string | null;
  succeeded: boolean | null;
  resultDetail: string | null;
  requirement: string | null;
}

/** Fields whose values repeat heavily and are worth interning. */
const NOT_INTERNED = new Set<SigninField>([
  'requestId',
  'correlationId',
  'uniqueTokenId',
  'latencyMs',
]);

/** Fields whose values are counted as "malformed" when present but unparseable. */
export type ValueProblem = 'timestamp' | 'ip' | 'asn' | 'guid';

type Converter = (raw: string | undefined) => string | number | boolean | null;

function converterFor(field: SigninField): Converter {
  if (field === 'asn') return parseAsn;
  switch (SIGNIN_FIELDS[field].type) {
    case 'datetime':
      return parseTimestamp;
    case 'int':
      return parseIntCell;
    case 'bool':
      return parseBool;
    case 'guid':
      return parseGuid;
    case 'ip':
      return parseIp;
    case 'enum':
      return parseEnum;
    case 'string':
      return clean;
  }
}

function problemFor(field: SigninField): ValueProblem | null {
  if (field === 'timestamp') return 'timestamp';
  if (field === 'asn') return 'asn';
  const t = SIGNIN_FIELDS[field].type;
  if (t === 'ip') return 'ip';
  if (t === 'guid') return 'guid';
  return null;
}

export class SigninRecordBuilder {
  private readonly converters: (Converter | null)[];
  private readonly fields: (SigninField | null)[];
  private readonly intern: boolean[];
  private readonly problems: (ValueProblem | null)[];
  private readonly empty: SigninValues;
  private readonly statusIndex: number;

  constructor(
    mapping: HeaderMapping<SigninField>,
    private readonly interner: Interner,
  ) {
    this.fields = mapping.byIndex;
    this.converters = mapping.byIndex.map((f) => (f ? converterFor(f) : null));
    this.intern = mapping.byIndex.map(
      (f) => !!f && !NOT_INTERNED.has(f) && SIGNIN_FIELDS[f].type !== 'datetime',
    );
    this.statusIndex = mapping.indexOf.status ?? -1;
    this.problems = mapping.byIndex.map((f) => (f ? problemFor(f) : null));
    this.empty = Object.fromEntries(
      Object.keys(SIGNIN_FIELDS).map((k) => [k, null]),
    ) as SigninValues;
  }

  /**
   * Build a record from one CSV row. `onProblem` is told about present-but-invalid values so
   * the coverage report can say e.g. "12 rows had an unreadable timestamp".
   */
  build(
    cells: readonly string[],
    meta: { id: number; slot: Slot; fileIndex: number; row: number },
    onProblem?: (p: ValueProblem) => void,
  ): SignInRecord {
    const v: SigninValues = { ...this.empty };
    const target = v as Record<SigninField, string | number | boolean | null>;
    for (let i = 0; i < this.fields.length; i++) {
      const field = this.fields[i];
      if (!field) continue;
      const raw = cells[i];
      let value = this.converters[i]!(raw);
      if (value === null && onProblem && this.problems[i] && clean(raw) !== null) {
        onProblem(this.problems[i]!);
      }
      if (typeof value === 'string' && this.intern[i]) value = this.interner.intern(value);
      target[field] = value;
    }
    const status = parseStatus(this.statusIndex >= 0 ? cells[this.statusIndex] : undefined);
    // Successful sign-ins carry "Other." as their failure reason; it means nothing.
    if (status === 'success' && v.failureReason === 'Other.') v.failureReason = null;
    if (v.upn) v.upn = this.interner.intern(v.upn.toLowerCase());
    return {
      ...v,
      ...meta,
      status,
      geo: parseLocation(v.location),
    };
  }
}

export function buildAuthDetail(
  cells: readonly string[],
  mapping: HeaderMapping<AuthDetailField>,
  slot: Slot,
  interner: Interner,
): AuthDetailRecord {
  const cell = (f: AuthDetailField) => {
    const i = mapping.indexOf[f];
    return i === undefined ? undefined : cells[i];
  };
  return {
    slot,
    requestId: parseGuid(cell('requestId')),
    timestamp: parseTimestamp(cell('timestamp')),
    authMethod: interner.intern(clean(cell('authMethod'))),
    authMethodDetail: interner.intern(clean(cell('authMethodDetail'))),
    succeeded: parseBool(cell('succeeded')),
    resultDetail: interner.intern(clean(cell('resultDetail'))),
    requirement: interner.intern(clean(cell('requirement'))),
  };
}
