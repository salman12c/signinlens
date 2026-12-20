#!/usr/bin/env node
/**
 * Writes fixtures/shapes/*.csv: each header file plus ONE row of invented values that copy the
 * formats observed in real Entra admin center exports (see docs/export-format.md).
 * Nothing here comes from a real tenant: GUIDs are sequential placeholders, IPs are from
 * documentation ranges (RFC 5737 / RFC 3849), domains are .example. The Microsoft first-party
 * app/resource IDs and Microsoft's own app-owner tenant ID are public, well-known values.
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import Papa from 'papaparse';

const g = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const MS_TENANT = 'f8cdef31-a31e-4b4a-93e4-5f571e91255a'; // Microsoft first-party apps tenant (public)

// Values by header text, in the exact format real exports use. Columns are matched by
// position for duplicates (the export repeats "Incoming token type").
const signin = {
  'Date (UTC)': '2026-01-05T09:14:22Z',
  'Request ID': g(1),
  'User agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36 Edg/140.0.0.0',
  'Correlation ID': g(2),
  'User ID': g(3),
  User: 'Alex Example',
  Username: 'alex@contoso-shape.example',
  'User type': 'member',
  'Cross tenant access type': 'none',
  'Incoming token type': 'none',
  'Authentication Protocol': 'none',
  'Unique token identifier': 'AAAAAAAAAAAAAAAAAAAAAA',
  'Original transfer method': 'none',
  'Client credential type': 'none',
  'Token Protection - Sign In Session': 'none',
  'Token Protection - Sign In Session StatusCode': '1002',
  Application: 'Azure Portal',
  'Application ID ': 'c44b4083-3bb0-49c1-b47d-974e53cbdf3c',
  'App owner tenant ID': MS_TENANT,
  Resource: 'Azure Resource Manager',
  'Resource ID ': '797f4846-ba00-4fd7-ba43-dac1f8f63013',
  'Resource tenant ID': g(4),
  'Resource owner tenant ID': MS_TENANT,
  'Home tenant ID': g(4),
  'Home tenant name': '',
  'IP address': '2001:db8:1:2::10',
  Location: 'London, Greater London, GB',
  Status: 'Success',
  'Sign-in error code': '',
  'Failure reason': 'Other.',
  'Client app': 'Browser',
  'Device ID': '',
  Browser: 'Edge 140.0.0',
  'Operating System': 'Windows10',
  Compliant: 'false',
  Managed: 'false',
  'Join Type': '',
  'Multifactor authentication result': 'MFA requirement satisfied by claim in the token',
  'Multifactor authentication auth method': '',
  'Multifactor authentication auth detail': '',
  'Authentication requirement': 'Multifactor authentication',
  'Sign-in identifier': 'alex@contoso-shape.example',
  'Session ID': g(5),
  'IP address (seen by resource)': '',
  'Through Global Secure Access': 'false',
  'Global Secure Access IP address': '',
  'Autonomous system  number': '2856',
  'Flagged for review': 'false',
  'Token issuer type': 'Microsoft Entra ID',
  'Token issuer name': '',
  Latency: '118',
  'Conditional Access': 'Not Applied',
  'Managed Identity type': 'None',
  'Associated Resource Id': '',
  'Federated Token Id': '',
  'Federated Token Issuer': '',
};
// The second "Incoming token type" column uses title case in real exports.
const signinDuplicates = { 'Incoming token type': ['none', 'None'] };

const authDetails = {
  'Request ID': g(1),
  Date: '2026-01-05T09:14:22Z',
  'Authentication method': 'Previously satisfied',
  'Authentication method detail': '',
  Succeeded: 'true',
  'Result detail': 'MFA requirement satisfied by claim in the token',
  Requirement: '',
};

function shape(headerFile, outFile, values, duplicates = {}) {
  const raw = readFileSync(headerFile, 'utf8');
  const bom = raw.startsWith('\uFEFF') ? '\uFEFF' : '';
  const headerLine = raw.replace(/^\uFEFF/, '').split(/\r?\n/)[0];
  const headers = Papa.parse(headerLine).data[0];
  const seen = {};
  const row = headers.map((h) => {
    const n = (seen[h] = (seen[h] ?? -1) + 1);
    if (duplicates[h]) return duplicates[h][n] ?? '';
    if (!(h in values)) throw new Error(`${headerFile}: no shape value for column "${h}"`);
    return values[h];
  });
  mkdirSync('fixtures/shapes', { recursive: true });
  writeFileSync(outFile, `${bom}${headerLine}\n${Papa.unparse([row], { newline: '\n' })}\n`);
  console.log(`wrote ${outFile} (${headers.length} columns)`);
}

shape(
  'fixtures/headers/interactive.csv',
  'fixtures/shapes/interactive.csv',
  signin,
  signinDuplicates,
);
shape(
  'fixtures/headers/noninteractive.csv',
  'fixtures/shapes/noninteractive.csv',
  {
    ...signin,
    'User agent': '',
    Application: 'Microsoft Graph Command Line Tools',
    'Application ID ': '14d82eec-204b-4c2f-b7e8-296a70dab67e',
    Resource: 'Microsoft Graph',
    'Resource ID ': '00000003-0000-0000-c000-000000000000',
    Browser: 'Rich Client 4.90.0.0',
    'Operating System': 'Windows',
    'Client credential type': 'clientAssertion',
    'Sign-in identifier': '',
  },
  signinDuplicates,
);
shape(
  'fixtures/headers/noninteractive-authdetails.csv',
  'fixtures/shapes/authdetails.csv',
  authDetails,
);
