/**
 * Canonical internal field model.
 *
 * Every parser, rule and explainer works on these keys, never on raw CSV header text, so a
 * renamed portal column only needs a new alias in columns.ts. Descriptions double as the
 * tooltips in the sign-in view, so keep them short, factual and free of guesses.
 */

export type FieldType = 'datetime' | 'string' | 'guid' | 'ip' | 'int' | 'bool' | 'enum';

export interface FieldSpec {
  label: string;
  type: FieldType;
  group: FieldGroup;
  description: string;
}

export type FieldGroup =
  | 'event'
  | 'identity'
  | 'application'
  | 'network'
  | 'outcome'
  | 'device'
  | 'authentication'
  | 'token'
  | 'policy';

/** Fields of the user sign-in exports (interactive and non-interactive share one schema). */
export const SIGNIN_FIELDS = {
  timestamp: {
    label: 'Date (UTC)',
    type: 'datetime',
    group: 'event',
    description: 'When the sign-in happened, in UTC.',
  },
  requestId: {
    label: 'Request ID',
    type: 'guid',
    group: 'event',
    description: 'Unique ID of this sign-in request. Joins to the AuthDetails export.',
  },
  correlationId: {
    label: 'Correlation ID',
    type: 'guid',
    group: 'event',
    description: 'Groups requests that belong to the same sign-in flow.',
  },
  sessionId: {
    label: 'Session ID',
    type: 'guid',
    group: 'token',
    description:
      'ID of the Entra session. Tokens refreshed from the same session share it, so it links non-interactive activity back to an interactive sign-in.',
  },
  uniqueTokenId: {
    label: 'Unique token identifier',
    type: 'string',
    group: 'token',
    description: 'Identifier of the token issued by this sign-in. Pivot on it in Sentinel.',
  },
  userId: {
    label: 'User ID',
    type: 'guid',
    group: 'identity',
    description: 'Object ID of the user in Entra ID.',
  },
  displayName: {
    label: 'User',
    type: 'string',
    group: 'identity',
    description: 'Display name of the user.',
  },
  upn: {
    label: 'Username',
    type: 'string',
    group: 'identity',
    description: 'User principal name (UPN) of the account that signed in.',
  },
  signInIdentifier: {
    label: 'Sign-in identifier',
    type: 'string',
    group: 'identity',
    description:
      'What the user typed to identify themselves. Often blank on non-interactive sign-ins.',
  },
  userType: {
    label: 'User type',
    type: 'enum',
    group: 'identity',
    description: 'member or guest.',
  },
  crossTenantAccessType: {
    label: 'Cross tenant access type',
    type: 'enum',
    group: 'identity',
    description:
      'Whether the sign-in crossed tenants (for example B2B collaboration). "none" means it did not.',
  },
  homeTenantId: {
    label: 'Home tenant ID',
    type: 'guid',
    group: 'identity',
    description: "The user's home tenant.",
  },
  homeTenantName: {
    label: 'Home tenant name',
    type: 'string',
    group: 'identity',
    description: "Name of the user's home tenant, when Entra records it.",
  },
  appName: {
    label: 'Application',
    type: 'string',
    group: 'application',
    description: 'The client application the user signed in to.',
  },
  appId: {
    label: 'Application ID',
    type: 'guid',
    group: 'application',
    description: 'App (client) ID of that application.',
  },
  appOwnerTenantId: {
    label: 'App owner tenant ID',
    type: 'guid',
    group: 'application',
    description:
      "Tenant that owns the application. Microsoft's own apps belong to a Microsoft tenant.",
  },
  resourceName: {
    label: 'Resource',
    type: 'string',
    group: 'application',
    description: 'The API or service the token was issued for (for example Microsoft Graph).',
  },
  resourceId: {
    label: 'Resource ID',
    type: 'guid',
    group: 'application',
    description: 'App ID of the resource.',
  },
  resourceTenantId: {
    label: 'Resource tenant ID',
    type: 'guid',
    group: 'application',
    description: 'Tenant the resource was accessed in.',
  },
  resourceOwnerTenantId: {
    label: 'Resource owner tenant ID',
    type: 'guid',
    group: 'application',
    description: 'Tenant that owns the resource application.',
  },
  ip: {
    label: 'IP address',
    type: 'ip',
    group: 'network',
    description: 'Client IP address Entra saw for the sign-in.',
  },
  ipSeenByResource: {
    label: 'IP address (seen by resource)',
    type: 'ip',
    group: 'network',
    description: 'IP address the resource saw, when it differs from the sign-in IP.',
  },
  location: {
    label: 'Location',
    type: 'string',
    group: 'network',
    description: 'City, state and country code Entra derived from the IP. Approximate.',
  },
  asn: {
    label: 'Autonomous system number',
    type: 'int',
    group: 'network',
    description:
      'The network (ASN) the IP belongs to, such as an ISP, mobile carrier or cloud provider.',
  },
  throughGsa: {
    label: 'Through Global Secure Access',
    type: 'bool',
    group: 'network',
    description:
      "Whether traffic went through Microsoft's Global Secure Access (Entra Internet/Private Access).",
  },
  gsaIp: {
    label: 'Global Secure Access IP address',
    type: 'ip',
    group: 'network',
    description: 'Original client IP when the sign-in came through Global Secure Access.',
  },
  status: {
    label: 'Status',
    type: 'enum',
    group: 'outcome',
    description:
      'Success, Failure or Interrupted. Interrupted means the user had to do something more, such as MFA or a password change.',
  },
  errorCode: {
    label: 'Sign-in error code',
    type: 'int',
    group: 'outcome',
    description: 'AADSTS error code. Blank on success.',
  },
  failureReason: {
    label: 'Failure reason',
    type: 'string',
    group: 'outcome',
    description:
      'Short reason text. Successful sign-ins often show "Other." here, which can be ignored.',
  },
  flaggedForReview: {
    label: 'Flagged for review',
    type: 'bool',
    group: 'outcome',
    description: 'Whether an admin or the user flagged this sign-in for review.',
  },
  latencyMs: {
    label: 'Latency',
    type: 'int',
    group: 'outcome',
    description: 'Processing time in milliseconds.',
  },
  clientApp: {
    label: 'Client app',
    type: 'enum',
    group: 'device',
    description:
      'Kind of client: Browser, Mobile apps and desktop clients, or a legacy protocol such as IMAP, POP3 or Exchange ActiveSync.',
  },
  userAgent: {
    label: 'User agent',
    type: 'string',
    group: 'device',
    description: 'Raw user-agent string. Often blank on non-interactive sign-ins.',
  },
  browser: {
    label: 'Browser',
    type: 'string',
    group: 'device',
    description:
      'Browser or client as parsed by Entra (for example "Edge 140.0.0" or "Rich Client 4.90.0.0").',
  },
  os: {
    label: 'Operating System',
    type: 'string',
    group: 'device',
    description: 'Operating system as parsed by Entra.',
  },
  deviceId: {
    label: 'Device ID',
    type: 'guid',
    group: 'device',
    description: 'Entra device ID. Blank when the device is not registered or joined.',
  },
  compliant: {
    label: 'Compliant',
    type: 'bool',
    group: 'device',
    description: 'Whether Intune (or a partner) reported the device as compliant.',
  },
  managed: {
    label: 'Managed',
    type: 'bool',
    group: 'device',
    description: 'Whether the device is managed by the organisation.',
  },
  joinType: {
    label: 'Join Type',
    type: 'enum',
    group: 'device',
    description:
      'How the device is joined to Entra ID (joined, hybrid joined, registered). Blank if unknown.',
  },
  mfaResult: {
    label: 'Multifactor authentication result',
    type: 'string',
    group: 'authentication',
    description:
      'What happened with MFA, as free text. For example, whether it was satisfied by a claim already in the token.',
  },
  mfaMethod: {
    label: 'Multifactor authentication auth method',
    type: 'string',
    group: 'authentication',
    description: 'MFA method used, when MFA was performed in this sign-in.',
  },
  mfaDetail: {
    label: 'Multifactor authentication auth detail',
    type: 'string',
    group: 'authentication',
    description: 'Extra detail for the MFA method, such as a masked phone number.',
  },
  authRequirement: {
    label: 'Authentication requirement',
    type: 'enum',
    group: 'authentication',
    description: 'Whether the sign-in required single-factor or multifactor authentication.',
  },
  authProtocol: {
    label: 'Authentication Protocol',
    type: 'enum',
    group: 'authentication',
    description: 'Protocol used, for example deviceCode or ROPC. "none" for ordinary flows.',
  },
  originalTransferMethod: {
    label: 'Original transfer method',
    type: 'enum',
    group: 'authentication',
    description:
      'How the authentication was transferred between devices, for example deviceCodeFlow.',
  },
  clientCredentialType: {
    label: 'Client credential type',
    type: 'enum',
    group: 'authentication',
    description: 'Credential the client application presented (for example clientAssertion).',
  },
  incomingTokenType: {
    label: 'Incoming token type',
    type: 'enum',
    group: 'token',
    description: 'Type of token presented to start this sign-in, such as a primary refresh token.',
  },
  incomingTokenTypeAlt: {
    label: 'Incoming token type (second column)',
    type: 'enum',
    group: 'token',
    description:
      'The export contains "Incoming token type" twice. This is the second copy, kept as-is.',
  },
  tokenIssuerType: {
    label: 'Token issuer type',
    type: 'enum',
    group: 'token',
    description: 'Who issued the token: Microsoft Entra ID or a federated identity provider.',
  },
  tokenIssuerName: {
    label: 'Token issuer name',
    type: 'string',
    group: 'token',
    description: 'Name of the federated issuer, when there is one.',
  },
  tokenProtectionSession: {
    label: 'Token Protection - Sign In Session',
    type: 'enum',
    group: 'token',
    description: 'Whether the sign-in session was bound to the device (token protection).',
  },
  tokenProtectionSessionStatusCode: {
    label: 'Token Protection - Sign In Session StatusCode',
    type: 'int',
    group: 'token',
    description: 'Status code explaining the token protection result.',
  },
  federatedTokenId: {
    label: 'Federated Token Id',
    type: 'string',
    group: 'token',
    description: 'ID of the token from a federated provider, if any.',
  },
  federatedTokenIssuer: {
    label: 'Federated Token Issuer',
    type: 'string',
    group: 'token',
    description: 'Issuer of that federated token.',
  },
  conditionalAccessStatus: {
    label: 'Conditional Access',
    type: 'enum',
    group: 'policy',
    description:
      'Overall Conditional Access result: Success, Failure or Not Applied. CSV exports do not say which policies applied.',
  },
  managedIdentityType: {
    label: 'Managed Identity type',
    type: 'enum',
    group: 'identity',
    description: 'Managed identity type. "None" for user sign-ins.',
  },
  associatedResourceId: {
    label: 'Associated Resource Id',
    type: 'string',
    group: 'application',
    description: 'Azure resource associated with the sign-in, when there is one.',
  },
} as const satisfies Record<string, FieldSpec>;

export type SigninField = keyof typeof SIGNIN_FIELDS;

/** Fields of the AuthDetails export: one row per authentication step, joined on Request ID. */
export const AUTH_DETAIL_FIELDS = {
  requestId: {
    label: 'Request ID',
    type: 'guid',
    group: 'event',
    description: 'Sign-in this step belongs to.',
  },
  timestamp: {
    label: 'Date',
    type: 'datetime',
    group: 'event',
    description: 'When the step happened, in UTC.',
  },
  authMethod: {
    label: 'Authentication method',
    type: 'string',
    group: 'authentication',
    description:
      'Method used for this step. "Previously satisfied" means a claim already in the token was reused.',
  },
  authMethodDetail: {
    label: 'Authentication method detail',
    type: 'string',
    group: 'authentication',
    description: 'Extra detail for the method.',
  },
  succeeded: {
    label: 'Succeeded',
    type: 'bool',
    group: 'authentication',
    description: 'Whether the step succeeded.',
  },
  resultDetail: {
    label: 'Result detail',
    type: 'string',
    group: 'authentication',
    description: 'Result text for the step.',
  },
  requirement: {
    label: 'Requirement',
    type: 'string',
    group: 'authentication',
    description: 'Which requirement the step satisfied, when recorded.',
  },
} as const satisfies Record<string, FieldSpec>;

export type AuthDetailField = keyof typeof AUTH_DETAIL_FIELDS;

export const SIGNIN_FIELD_KEYS = Object.keys(SIGNIN_FIELDS) as SigninField[];
export const AUTH_DETAIL_FIELD_KEYS = Object.keys(AUTH_DETAIL_FIELDS) as AuthDetailField[];
