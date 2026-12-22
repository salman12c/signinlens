/**
 * Column discovery: map raw CSV headers to canonical fields.
 *
 * Aliases are the header texts observed in real Entra admin center exports (Dec 2026, see
 * fixtures/headers/ and docs/export-format.md). Do not add aliases from memory: add them when
 * an export that uses them is seen, together with its header file.
 *
 * Matching is case-insensitive, ignores whitespace and punctuation and strips a BOM, so
 * "Application ID " (trailing space, as exported) and "Autonomous system  number" (double
 * space, as exported) match without special cases.
 *
 * Headers are mapped by position, not by name: the export repeats "Incoming token type", so a
 * name-keyed parse would silently lose a column.
 */
import type { AuthDetailField, SigninField } from './fields.ts';

/** Strip BOM, normalise Unicode, lowercase, drop everything except letters and digits. */
export function normaliseHeader(header: string): string {
  return header
    .replace(/^\uFEFF/, '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '');
}

/**
 * Observed header text per canonical field. When a header appears more than once in an
 * export, list one canonical field per occurrence in `DUPLICATE_HEADERS` instead.
 */
const SIGNIN_ALIASES: Record<SigninField, readonly string[]> = {
  timestamp: ['Date (UTC)'],
  requestId: ['Request ID'],
  correlationId: ['Correlation ID'],
  sessionId: ['Session ID'],
  uniqueTokenId: ['Unique token identifier'],
  userId: ['User ID'],
  displayName: ['User'],
  upn: ['Username'],
  signInIdentifier: ['Sign-in identifier'],
  userType: ['User type'],
  crossTenantAccessType: ['Cross tenant access type'],
  homeTenantId: ['Home tenant ID'],
  homeTenantName: ['Home tenant name'],
  appName: ['Application'],
  appId: ['Application ID'],
  appOwnerTenantId: ['App owner tenant ID'],
  resourceName: ['Resource'],
  resourceId: ['Resource ID'],
  resourceTenantId: ['Resource tenant ID'],
  resourceOwnerTenantId: ['Resource owner tenant ID'],
  ip: ['IP address'],
  ipSeenByResource: ['IP address (seen by resource)'],
  location: ['Location'],
  asn: ['Autonomous system number'],
  throughGsa: ['Through Global Secure Access'],
  gsaIp: ['Global Secure Access IP address'],
  status: ['Status'],
  errorCode: ['Sign-in error code'],
  failureReason: ['Failure reason'],
  flaggedForReview: ['Flagged for review'],
  latencyMs: ['Latency'],
  clientApp: ['Client app'],
  userAgent: ['User agent'],
  browser: ['Browser'],
  os: ['Operating System'],
  deviceId: ['Device ID'],
  compliant: ['Compliant'],
  managed: ['Managed'],
  joinType: ['Join Type'],
  mfaResult: ['Multifactor authentication result'],
  mfaMethod: ['Multifactor authentication auth method'],
  mfaDetail: ['Multifactor authentication auth detail'],
  authRequirement: ['Authentication requirement'],
  authProtocol: ['Authentication Protocol'],
  originalTransferMethod: ['Original transfer method'],
  clientCredentialType: ['Client credential type'],
  incomingTokenType: [], // see DUPLICATE_HEADERS
  incomingTokenTypeAlt: [], // see DUPLICATE_HEADERS
  tokenIssuerType: ['Token issuer type'],
  tokenIssuerName: ['Token issuer name'],
  tokenProtectionSession: ['Token Protection - Sign In Session'],
  tokenProtectionSessionStatusCode: ['Token Protection - Sign In Session StatusCode'],
  federatedTokenId: ['Federated Token Id'],
  federatedTokenIssuer: ['Federated Token Issuer'],
  conditionalAccessStatus: ['Conditional Access'],
  managedIdentityType: ['Managed Identity type'],
  associatedResourceId: ['Associated Resource Id'],
};

/** Header text that the export repeats → canonical field for the 1st, 2nd, … occurrence. */
const SIGNIN_DUPLICATE_HEADERS: Record<string, readonly SigninField[]> = {
  [normaliseHeader('Incoming token type')]: ['incomingTokenType', 'incomingTokenTypeAlt'],
};

const AUTH_DETAIL_ALIASES: Record<AuthDetailField, readonly string[]> = {
  requestId: ['Request ID'],
  timestamp: ['Date'],
  authMethod: ['Authentication method'],
  authMethodDetail: ['Authentication method detail'],
  succeeded: ['Succeeded'],
  resultDetail: ['Result detail'],
  requirement: ['Requirement'],
};

function buildLookup<F extends string>(aliases: Record<F, readonly string[]>): Map<string, F> {
  const lookup = new Map<string, F>();
  for (const [field, names] of Object.entries(aliases) as [F, readonly string[]][]) {
    for (const name of names) {
      const key = normaliseHeader(name);
      const existing = lookup.get(key);
      if (existing && existing !== field) {
        throw new Error(`alias "${name}" maps to both ${existing} and ${field}`);
      }
      lookup.set(key, field);
    }
  }
  return lookup;
}

const SIGNIN_LOOKUP = buildLookup(SIGNIN_ALIASES);
const AUTH_DETAIL_LOOKUP = buildLookup(AUTH_DETAIL_ALIASES);

export interface HeaderMapping<F extends string> {
  /** Canonical field for each column index, or null when the column is not recognised. */
  byIndex: (F | null)[];
  /** Column index for each recognised canonical field. */
  indexOf: Partial<Record<F, number>>;
  recognised: { header: string; field: F; index: number }[];
  unrecognised: { header: string; index: number }[];
  /** Recognised header seen again with no further canonical slot (later copy ignored). */
  repeated: { header: string; index: number; field: F }[];
}

function mapWith<F extends string>(
  headers: readonly string[],
  lookup: Map<string, F>,
  duplicates: Record<string, readonly F[]>,
): HeaderMapping<F> {
  const mapping: HeaderMapping<F> = {
    byIndex: [],
    indexOf: {},
    recognised: [],
    unrecognised: [],
    repeated: [],
  };
  const occurrences = new Map<string, number>();
  headers.forEach((header, index) => {
    const key = normaliseHeader(header);
    const n = occurrences.get(key) ?? 0;
    occurrences.set(key, n + 1);
    const dup = duplicates[key];
    const field = dup ? dup[n] : n === 0 ? lookup.get(key) : undefined;
    if (field) {
      if (mapping.indexOf[field] === undefined) {
        mapping.byIndex.push(field);
        mapping.indexOf[field] = index;
        mapping.recognised.push({ header, field, index });
      } else {
        // Two different header variants for the same field: keep the first.
        mapping.byIndex.push(null);
        mapping.repeated.push({ header, index, field });
      }
      return;
    }
    mapping.byIndex.push(null);
    const earlier = dup ? dup[dup.length - 1] : lookup.get(key);
    if (n > 0 && earlier) mapping.repeated.push({ header, index, field: earlier });
    else if (key) mapping.unrecognised.push({ header, index });
  });
  return mapping;
}

export function mapSigninHeaders(headers: readonly string[]): HeaderMapping<SigninField> {
  return mapWith(headers, SIGNIN_LOOKUP, SIGNIN_DUPLICATE_HEADERS);
}

export function mapAuthDetailHeaders(headers: readonly string[]): HeaderMapping<AuthDetailField> {
  return mapWith(headers, AUTH_DETAIL_LOOKUP, {});
}

/**
 * What kind of export a file is, judged from its headers.
 * - signins: user sign-ins. Interactive and non-interactive exports have identical headers,
 *   so which one it is comes from the slot and the file name (see `signinKindFromFileName`).
 * - authDetails: the *_AuthDetails companion file.
 * - servicePrincipal: ApplicationSignIns / MSISignIns (service principal and managed identity
 *   sign-ins). Out of scope for v1.
 */
export type FileKind = 'signins' | 'authDetails' | 'servicePrincipal' | 'unknown';

const SERVICE_PRINCIPAL_MARKERS = [
  'Service principal ID',
  'Service principal name',
  'Credential key ID',
].map(normaliseHeader);

export function detectFileKind(headers: readonly string[]): FileKind {
  const keys = new Set(headers.map(normaliseHeader));
  if (SERVICE_PRINCIPAL_MARKERS.filter((m) => keys.has(m)).length >= 2) return 'servicePrincipal';

  const signin = mapSigninHeaders(headers);
  const auth = mapAuthDetailHeaders(headers);
  // A user sign-in export needs at least a timestamp, a user and an outcome to be useful.
  const core: SigninField[] = ['timestamp', 'status'];
  const hasUser = signin.indexOf.upn !== undefined || signin.indexOf.userId !== undefined;
  if (core.every((f) => signin.indexOf[f] !== undefined) && hasUser) return 'signins';
  if (
    auth.indexOf.requestId !== undefined &&
    auth.indexOf.authMethod !== undefined &&
    auth.recognised.length >= 4
  ) {
    return 'authDetails';
  }
  return 'unknown';
}

export type SigninKind = 'interactive' | 'noninteractive';

/**
 * The portal names downloads like "InteractiveSignIns_2026-12-19_2026-12-20.csv" and
 * "NonInteractiveSignIns_AuthDetails_….csv". Returns null when the name gives no hint
 * (renamed files are fine; the type chosen in the Files pane decides).
 */
export function signinKindFromFileName(fileName: string): SigninKind | null {
  const name = fileName.toLowerCase().replace(/[^a-z]/g, '');
  if (name.includes('noninteractive')) return 'noninteractive';
  if (name.includes('interactive')) return 'interactive';
  return null;
}
