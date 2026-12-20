/**
 * Column coverage report: what was recognised, what wasn't, and which analyses a missing
 * column switches off. Shown on load and on the Overview page.
 *
 * Rules (phase 7) declare their own required fields and are disabled the same way; the
 * capabilities here cover enrichment and analysis features that several rules share.
 */
import type { Edition } from './edition.ts';
import {
  detectFileKind,
  mapAuthDetailHeaders,
  mapSigninHeaders,
  signinKindFromFileName,
  type FileKind,
  type HeaderMapping,
  type SigninKind,
} from './columns.ts';
import {
  SIGNIN_FIELDS,
  SIGNIN_FIELD_KEYS,
  type AuthDetailField,
  type SigninField,
} from './fields.ts';

export interface Capability {
  id: string;
  title: string;
  /** Every one of these must be present. */
  requiresAll?: SigninField[];
  /** At least one of these must be present. */
  requiresAny?: SigninField[];
  /** Shown when the capability is reduced or disabled. Must name the missing column. */
  whenMissing: (edition: Edition) => string;
  /** 'disabled' turns the feature off; 'degraded' means a fallback is used. */
  effect: (edition: Edition) => 'disabled' | 'degraded';
}

export const CAPABILITIES: Capability[] = [
  {
    id: 'asn-classification',
    title: 'VPN / hosting / cloud network classification',
    requiresAll: ['asn'],
    whenMissing: (e) =>
      e === 'full'
        ? 'No ASN column found: VPN/hosting classification falls back to IP lookup.'
        : 'No ASN column found: VPN/hosting classification is disabled (the lite edition has no IP database).',
    effect: (e) => (e === 'full' ? 'degraded' : 'disabled'),
  },
  {
    id: 'geo',
    title: 'Location and impossible-travel analysis',
    requiresAll: ['location', 'timestamp'],
    whenMissing: () =>
      'No Location column found: impossible-travel and new-country checks are disabled.',
    effect: () => 'disabled',
  },
  {
    id: 'sessions',
    title: 'Session grouping',
    requiresAll: ['sessionId'],
    whenMissing: () =>
      'No Session ID column found: sessions are grouped by correlation ID, or by user + IP within 30 minutes.',
    effect: () => 'degraded',
  },
  {
    id: 'token-linking',
    title: 'Linking non-interactive token use to interactive sign-ins',
    requiresAny: ['sessionId', 'uniqueTokenId'],
    whenMissing: () =>
      'No Session ID or Unique token identifier column found: token-replay and session-hop checks fall back to matching by user only.',
    effect: () => 'degraded',
  },
  {
    id: 'device-trust',
    title: 'Device compliance and management checks',
    requiresAll: ['compliant', 'managed'],
    whenMissing: () => 'No Compliant/Managed columns found: unmanaged-device checks are disabled.',
    effect: () => 'disabled',
  },
  {
    id: 'mfa',
    title: 'MFA analysis',
    requiresAny: ['mfaResult', 'authRequirement'],
    whenMissing: () =>
      'No MFA result or Authentication requirement column found: single-factor and MFA-by-claim checks are disabled.',
    effect: () => 'disabled',
  },
  {
    id: 'legacy-auth',
    title: 'Legacy authentication detection',
    requiresAny: ['clientApp', 'userAgent'],
    whenMissing: () =>
      'No Client app or User agent column found: legacy-authentication checks are disabled.',
    effect: () => 'disabled',
  },
  {
    id: 'device-code',
    title: 'Device code flow detection',
    requiresAny: ['originalTransferMethod', 'authProtocol'],
    whenMissing: () =>
      'No Original transfer method or Authentication Protocol column found: device-code checks are disabled.',
    effect: () => 'disabled',
  },
  {
    id: 'tooling-ua',
    title: 'Scripted / tooling user-agent detection',
    requiresAll: ['userAgent'],
    whenMissing: () => 'No User agent column found: tooling user-agent checks are disabled.',
    effect: () => 'disabled',
  },
  {
    id: 'token-protection',
    title: 'Token protection checks',
    requiresAll: ['tokenProtectionSession'],
    whenMissing: () => 'No Token Protection column found: token-binding checks are disabled.',
    effect: () => 'disabled',
  },
  {
    id: 'conditional-access',
    title: 'Conditional Access status',
    requiresAll: ['conditionalAccessStatus'],
    whenMissing: () => 'No Conditional Access column found: CA-gap checks are disabled.',
    effect: () => 'disabled',
  },
  {
    id: 'error-codes',
    title: 'Error code explanations',
    requiresAll: ['errorCode'],
    whenMissing: () => 'No Sign-in error code column found: error explanations are disabled.',
    effect: () => 'disabled',
  },
  {
    id: 'guest',
    title: 'Guest and cross-tenant checks',
    requiresAny: ['userType', 'crossTenantAccessType'],
    whenMissing: () =>
      'No User type or Cross tenant access type column found: guest checks are disabled.',
    effect: () => 'disabled',
  },
];

export interface CapabilityStatus {
  id: string;
  title: string;
  status: 'available' | 'degraded' | 'disabled';
  reason?: string;
}

export function capabilityStatus(
  present: ReadonlySet<SigninField>,
  edition: Edition,
): CapabilityStatus[] {
  return CAPABILITIES.map((c) => {
    const allOk = (c.requiresAll ?? []).every((f) => present.has(f));
    const anyOk = !c.requiresAny || c.requiresAny.some((f) => present.has(f));
    if (allOk && anyOk) return { id: c.id, title: c.title, status: 'available' };
    return { id: c.id, title: c.title, status: c.effect(edition), reason: c.whenMissing(edition) };
  });
}

export type Slot = 'interactive' | 'noninteractive';

export type FileIssue =
  | { level: 'error'; code: 'service-principal' | 'unknown-format' | 'empty'; message: string }
  | { level: 'warning'; code: 'slot-mismatch' | 'repeated-column'; message: string };

export type FileReport =
  | {
      kind: 'signins';
      fileName: string;
      slot: Slot;
      /** Kind suggested by the file name, if any. */
      nameHint: SigninKind | null;
      mapping: HeaderMapping<SigninField>;
      missing: SigninField[];
      issues: FileIssue[];
    }
  | {
      kind: 'authDetails';
      fileName: string;
      slot: Slot;
      mapping: HeaderMapping<AuthDetailField>;
      issues: FileIssue[];
    }
  | {
      kind: Exclude<FileKind, 'signins' | 'authDetails'>;
      fileName: string;
      slot: Slot;
      issues: FileIssue[];
    };

const SLOT_LABEL: Record<Slot, string> = {
  interactive: 'Interactive',
  noninteractive: 'Non-interactive',
};

/** Inspect one dropped file's header row. Never throws on odd input. */
export function analyseFile(fileName: string, headers: readonly string[], slot: Slot): FileReport {
  if (headers.length === 0 || headers.every((h) => h.trim() === '')) {
    return {
      kind: 'unknown',
      fileName,
      slot,
      issues: [{ level: 'error', code: 'empty', message: `${fileName} has no header row.` }],
    };
  }
  const kind = detectFileKind(headers);
  if (kind === 'servicePrincipal') {
    return {
      kind,
      fileName,
      slot,
      issues: [
        {
          level: 'error',
          code: 'service-principal',
          message: `${fileName} is a service principal or managed identity sign-in export. SignInLens v1 analyses user sign-ins only; this file was not loaded.`,
        },
      ],
    };
  }
  if (kind === 'unknown') {
    return {
      kind,
      fileName,
      slot,
      issues: [
        {
          level: 'error',
          code: 'unknown-format',
          message: `${fileName} doesn't look like an Entra admin center sign-in export (no Date, Status and Username columns were found).`,
        },
      ],
    };
  }

  const issues: FileIssue[] = [];
  const nameHint = signinKindFromFileName(fileName);
  if (nameHint && nameHint !== slot) {
    issues.push({
      level: 'warning',
      code: 'slot-mismatch',
      message: `${fileName} looks like a ${SLOT_LABEL[nameHint].toLowerCase()} export but was added to the ${SLOT_LABEL[slot]} slot. Both exports have the same columns, so SignInLens can't tell for sure; move it if this was a mistake.`,
    });
  }

  if (kind === 'authDetails') {
    const mapping = mapAuthDetailHeaders(headers);
    return { kind, fileName, slot, mapping, issues };
  }

  const mapping = mapSigninHeaders(headers);
  for (const r of mapping.repeated) {
    issues.push({
      level: 'warning',
      code: 'repeated-column',
      message: `Column "${r.header.trim()}" appears more than once; only the first copy is used.`,
    });
  }
  const missing = SIGNIN_FIELD_KEYS.filter((f) => mapping.indexOf[f] === undefined);
  return { kind, fileName, slot, nameHint, mapping, missing, issues };
}

export interface CoverageReport {
  files: FileReport[];
  /** Union of canonical fields present across the loaded sign-in files. */
  present: SigninField[];
  /** Canonical fields no loaded sign-in file provides. */
  missing: { field: SigninField; label: string }[];
  unrecognised: { fileName: string; header: string }[];
  capabilities: CapabilityStatus[];
  hasAuthDetails: boolean;
  hasNonInteractive: boolean;
}

export function buildCoverage(files: FileReport[], edition: Edition): CoverageReport {
  const present = new Set<SigninField>();
  const unrecognised: CoverageReport['unrecognised'] = [];
  for (const f of files) {
    if (f.kind === 'signins') {
      for (const r of f.mapping.recognised) present.add(r.field);
    }
    if (f.kind === 'signins' || f.kind === 'authDetails') {
      for (const u of f.mapping.unrecognised)
        unrecognised.push({ fileName: f.fileName, header: u.header });
    }
  }
  return {
    files,
    present: SIGNIN_FIELD_KEYS.filter((f) => present.has(f)),
    missing: SIGNIN_FIELD_KEYS.filter((f) => !present.has(f)).map((field) => ({
      field,
      label: SIGNIN_FIELDS[field].label,
    })),
    unrecognised,
    capabilities: capabilityStatus(present, edition),
    hasAuthDetails: files.some((f) => f.kind === 'authDetails'),
    hasNonInteractive: files.some((f) => f.kind === 'signins' && f.slot === 'noninteractive'),
  };
}
