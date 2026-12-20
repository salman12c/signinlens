#!/usr/bin/env tsx
/**
 * Deterministic synthetic Entra sign-in exports with planted scenarios.
 *
 *   pnpm fixtures            → fixtures/synthetic/*.csv, allowlist.txt, manifest.json
 *   pnpm fixtures --stress N → .cache/stress/noninteractive-N.csv (N rows, not committed)
 *
 * Rules this generator keeps:
 *  - Column order and header text come byte-for-byte from fixtures/headers/ (the real export),
 *    and every field is quoted, as the portal does.
 *  - IP addresses come only from documentation ranges (RFC 5737 192.0.2.0/24, 198.51.100.0/24,
 *    203.0.113.0/24 and RFC 3849 2001:db8::/32). Domains end in .example. People are fictional.
 *  - ASN numbers are real so classification works; each was checked against RIPEstat
 *    (holder names in NETWORKS below, verified 2026-12-20).
 *  - Same seed → byte-identical output. CI regenerates and diffs to prove the committed files
 *    came from here.
 */
import { createHash } from 'node:crypto';
import { closeSync, mkdirSync, openSync, readFileSync, writeFileSync, writeSync } from 'node:fs';
import Papa from 'papaparse';
import { mapAuthDetailHeaders, mapSigninHeaders } from '../src/core/schema/columns.ts';
import type { AuthDetailField, SigninField } from '../src/core/schema/fields.ts';

const SEED = 20261102;
const OUT = 'fixtures/synthetic';
const DOMAIN = 'demo-corp.example';
const MS_TENANT = 'f8cdef31-a31e-4b4a-93e4-5f571e91255a'; // Microsoft first-party apps tenant (public)

// ---------------------------------------------------------------- deterministic randomness

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
let rand = mulberry32(SEED);
const int = (lo: number, hi: number) => lo + Math.floor(rand() * (hi - lo + 1));
const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rand() * xs.length)]!;
const hex = (n: number) =>
  Array.from({ length: n }, () => Math.floor(rand() * 16).toString(16)).join('');
const uuid = () =>
  `${hex(8)}-${hex(4)}-4${hex(3)}-${pick(['8', '9', 'a', 'b'])}${hex(3)}-${hex(12)}`;
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const tokenId = () => Array.from({ length: 22 }, () => B64[Math.floor(rand() * 64)]).join('');

const TENANT_ID = '00000000-0000-4000-8000-0000000000aa'; // synthetic tenant

// ---------------------------------------------------------------- reference data

/** Applications and resources: public, well-known Microsoft first-party IDs. */
const APPS = {
  officeHome: { name: 'OfficeHome', id: '4765445b-32c6-49b0-83e6-1d93765276ca' },
  teams: { name: 'Microsoft Teams', id: '1fec8e78-bce4-4aaf-ab1b-5451cc387264' },
  office: { name: 'Microsoft Office', id: 'd3590ed6-52b3-4102-aeff-aad2292ab01c' },
  azureCli: { name: 'Microsoft Azure CLI', id: '04b07795-8ddb-461a-bbee-02f9e1bf7b46' },
  exchange: { name: 'Office 365 Exchange Online', id: '00000002-0000-0ff1-ce00-000000000000' },
  sharepoint: { name: 'Office 365 SharePoint Online', id: '00000003-0000-0ff1-ce00-000000000000' },
  graph: { name: 'Microsoft Graph', id: '00000003-0000-0000-c000-000000000000' },
  arm: { name: 'Azure Resource Manager', id: '797f4846-ba00-4fd7-ba43-dac1f8f63013' },
} as const;
type App = (typeof APPS)[keyof typeof APPS];

interface Network {
  asn: number;
  /** RIPEstat holder name, recorded for review; not written to the CSV (the export has no ASN name). */
  holder: string;
  location: string;
  ips: string[];
}

const v6 = (prefix: string, n: number) =>
  Array.from({ length: n }, (_, i) => `2001:db8:${prefix}::${(i + 1).toString(16)}`);
const v4 = (net: string, from: number, n: number) =>
  Array.from({ length: n }, (_, i) => `${net}.${from + i}`);

const NETWORKS = {
  bt: {
    asn: 2856,
    holder: 'BT-UK-AS British Telecommunications Limited',
    location: 'London, Greater London, GB',
    ips: v6('100', 40),
  },
  sky: {
    asn: 5607,
    holder: 'BSKYB-BROADBAND-AS Sky UK Limited',
    location: 'London, Greater London, GB',
    ips: v6('101', 40),
  },
  skyManchester: {
    asn: 5607,
    holder: 'BSKYB-BROADBAND-AS Sky UK Limited',
    location: 'Manchester, England, GB',
    ips: v6('101:1', 10),
  },
  virgin: {
    asn: 5089,
    holder: 'NTL Virgin Media Limited',
    location: 'London, Greater London, GB',
    ips: v4('192.0.2', 10, 40),
  },
  vodafone: {
    asn: 25135,
    holder: 'vodafone_uk_asn Vodafone Limited',
    location: 'London, Greater London, GB',
    ips: v6('102', 40),
  },
  o2: {
    asn: 35228,
    holder: 'O2BROADBAND Telefonica UK Limited',
    location: 'Leeds, England, GB',
    ips: v4('198.51.100', 10, 20),
  },
  zscaler: {
    asn: 62044,
    holder: 'ZSCALER-EMEA Zscaler Switzerland GmbH',
    location: 'London, Greater London, GB',
    ips: v4('192.0.2', 200, 8),
  },
  zscalerAms: {
    asn: 62044,
    holder: 'ZSCALER-EMEA Zscaler Switzerland GmbH',
    location: 'Amsterdam, North Holland, NL',
    ips: v4('192.0.2', 210, 4),
  },
  privateRelay: {
    asn: 36183,
    holder: 'AKAMAI-AS - Akamai Technologies, Inc.',
    location: 'London, Greater London, GB',
    ips: v6('500', 20),
  },
  m247: {
    asn: 9009,
    holder: 'M247 M247 Europe SRL',
    location: 'Amsterdam, North Holland, NL',
    ips: ['198.51.100.77'],
  },
  digitalOcean: {
    asn: 14061,
    holder: 'DIGITALOCEAN-ASN - DigitalOcean, LLC',
    location: 'Frankfurt am Main, Hesse, DE',
    ips: ['203.0.113.140'],
  },
  datacamp: {
    asn: 60068,
    holder: 'CDN77 Datacamp Limited',
    location: 'Prague, Prague, CZ',
    ips: ['203.0.113.50'],
  },
  ovh: {
    asn: 16276,
    holder: 'OVH OVH SAS',
    location: 'Paris, Ile-de-France, FR',
    ips: ['198.51.100.120'],
  },
  hetzner: {
    asn: 24940,
    holder: 'HETZNER-AS Hetzner Online GmbH',
    location: 'Nuremberg, Bavaria, DE',
    ips: ['203.0.113.200'],
  },
  singnet: {
    asn: 3758,
    holder: 'SINGNET - SingNet',
    location: 'Singapore, Singapore, SG',
    ips: v6('400', 4),
  },
} satisfies Record<string, Network>;
type NetKey = keyof typeof NETWORKS;

const UA = {
  edge: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36 Edg/140.0.0.0',
  chrome:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
  iphone:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  teamsIos:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Teams/7.0',
  pythonRequests: 'python-requests/2.32.3',
  bav2ropc: 'BAV2ROPC',
};

// Free-text strings below follow Microsoft's documented wording; those not yet seen in a real
// export are listed as "expected" in docs/export-format.md.
const MFA = {
  done: 'MFA successfully completed',
  claim: 'MFA requirement satisfied by claim in the token',
  declined: 'MFA denied; user declined the authentication',
  timeout: 'MFA denied; user did not respond to mobile app notification',
};
const ERR = {
  badPassword: {
    code: 50126,
    reason: 'Error validating credentials due to invalid username or password.',
  },
  strongAuthFailed: {
    code: 500121,
    reason: 'Authentication failed during strong authentication request.',
  },
};

// ---------------------------------------------------------------- people

interface User {
  key: string;
  name: string;
  upn: string;
  id: string;
  home: NetKey;
  mobile: NetKey;
  deviceId: string;
}

const people: User[] = [];
function person(key: string, name: string, home: NetKey, mobile: NetKey = 'vodafone'): User {
  const upn = `${name
    .toLowerCase()
    .replace(/[^a-z ]/g, '')
    .replace(' ', '.')}@${DOMAIN}`;
  const u = { key, name, upn, id: uuid(), home, mobile, deviceId: uuid() };
  people.push(u);
  return u;
}

const U = {
  sarah: person('sarah', 'Sarah Mitchell', 'bt'),
  james: person('james', 'James Okoro', 'sky'),
  emily: person('emily', 'Emily Carter', 'virgin', 'o2'),
  raj: person('raj', 'Raj Patel', 'skyManchester'),
  laura: person('laura', 'Laura Bennett', 'bt', 'o2'),
  mohammed: person('mohammed', 'Mohammed Aziz', 'virgin'),
  sophie: person('sophie', 'Sophie Turner', 'sky'),
  daniel: person('daniel', 'Daniel Okafor', 'privateRelay', 'privateRelay'),
  hannah: person('hannah', 'Hannah Clarke', 'virgin'),
  priya: person('priya', 'Priya Shah', 'bt'),
  tom: person('tom', 'Tom Becker', 'sky'),
  olivia: person('olivia', 'Olivia Hart', 'bt'),
  gareth: person('gareth', 'Gareth Lloyd', 'virgin'),
  ben: person('ben', 'Ben Ward', 'zscaler'),
  chloe: person('chloe', 'Chloe Adams', 'zscaler'),
  jsmith: person('jsmith', 'James Smith', 'virgin'),
};
// j.smith's UPN follows the brief's example.
U.jsmith.upn = `j.smith@${DOMAIN}`;

const FIRST = [
  'Alice',
  'Ben',
  'Cara',
  'Dev',
  'Ella',
  'Finn',
  'Grace',
  'Harry',
  'Isla',
  'Jack',
  'Kira',
  'Leo',
];
const LAST = [
  'Brown',
  'Evans',
  'Green',
  'Hughes',
  'Khan',
  'Moore',
  'Price',
  'Reid',
  'Shaw',
  'Walsh',
];
const quietStaff: User[] = [];
for (let i = 0; quietStaff.length < 44; i++) {
  const name = `${FIRST[i % FIRST.length]} ${LAST[Math.floor(i / FIRST.length) % LAST.length]}`;
  if (people.some((p) => p.name === name)) continue;
  quietStaff.push(person(`staff${i}`, name, 'bt'));
}

// ---------------------------------------------------------------- rows

type Row = Partial<Record<SigninField, string | number | boolean | null>>;
interface Step {
  requestId: string;
  timestamp: number;
  method: string;
  detail?: string;
  succeeded: boolean;
  result: string;
}
const interactive: Row[] = [];
const nonInteractive: Row[] = [];
const interactiveSteps: Step[] = [];
const nonInteractiveSteps: Step[] = [];

const T0 = Date.UTC(2026, 10, 2); // Monday 2 November 2026 (London is on UTC in November)
const at = (day: number, h: number, m: number, s = int(0, 59)) =>
  T0 + ((day * 24 + h) * 60 + m) * 60_000 + s * 1000;

interface SignIn {
  user: User;
  t: number;
  net: NetKey;
  ip?: string;
  app: App;
  resource: App;
  status?: 'Success' | 'Failure' | 'Interrupted';
  error?: { code: number; reason: string };
  session?: string;
  managed?: boolean;
  os?: string;
  browser?: string;
  ua?: string;
  clientApp?: string;
  mfa?: 'done' | 'claim' | 'declined' | 'timeout' | null;
  mfaMethod?: string;
  singleFactor?: boolean;
  ca?: 'Success' | 'Failure' | 'Not Applied';
  authProtocol?: string;
  transfer?: string;
}

function signin(kind: 'interactive' | 'noninteractive', s: SignIn): Row {
  const net = NETWORKS[s.net];
  const ok = (s.status ?? 'Success') === 'Success';
  const managed = s.managed ?? true;
  const mfa = s.mfa === undefined ? (ok ? 'claim' : null) : s.mfa;
  const requestId = uuid();
  const row: Row = {
    timestamp: s.t,
    requestId,
    userAgent: kind === 'interactive' ? (s.ua ?? UA.edge) : (s.ua ?? ''),
    correlationId: uuid(),
    userId: s.user.id,
    displayName: s.user.name,
    upn: s.user.upn,
    userType: 'member',
    uniqueTokenId: tokenId(),
    clientCredentialType: kind === 'noninteractive' ? 'clientAssertion' : null,
    tokenProtectionSessionStatusCode: 1002,
    appName: s.app.name,
    appId: s.app.id,
    appOwnerTenantId: MS_TENANT,
    resourceName: s.resource.name,
    resourceId: s.resource.id,
    resourceTenantId: TENANT_ID,
    resourceOwnerTenantId: MS_TENANT,
    homeTenantId: TENANT_ID,
    ip: s.ip ?? pick(net.ips),
    location: net.location,
    status: s.status ?? 'Success',
    errorCode: s.error?.code ?? null,
    failureReason: s.error?.reason ?? 'Other.',
    clientApp:
      s.clientApp ?? (kind === 'interactive' ? 'Browser' : 'Mobile Apps and Desktop clients'),
    deviceId: managed ? s.user.deviceId : null,
    browser: s.browser ?? (kind === 'interactive' ? 'Edge 140.0.0' : 'Rich Client 5.0.0.0'),
    os: s.os ?? 'Windows10',
    compliant: managed,
    managed,
    joinType: managed ? 'Microsoft Entra joined' : null,
    mfaResult: mfa ? MFA[mfa] : null,
    mfaMethod:
      mfa === 'done' || mfa === 'declined' || mfa === 'timeout'
        ? (s.mfaMethod ?? 'Mobile app notification')
        : null,
    authRequirement: s.singleFactor ? 'Single-factor authentication' : 'Multifactor authentication',
    signInIdentifier: kind === 'interactive' ? s.user.upn : null,
    sessionId: s.session ?? null,
    throughGsa: false,
    asn: net.asn,
    flaggedForReview: false,
    tokenIssuerType: 'Microsoft Entra ID',
    latencyMs: int(40, 260),
    conditionalAccessStatus: s.ca ?? (ok ? 'Success' : 'Not Applied'),
    authProtocol: s.authProtocol ?? null,
    originalTransferMethod: s.transfer ?? null,
  };
  (kind === 'interactive' ? interactive : nonInteractive).push(row);

  // AuthDetails: one row per authentication step, joined on Request ID.
  const steps = kind === 'interactive' ? interactiveSteps : nonInteractiveSteps;
  const step = (method: string, succeeded: boolean, result: string, detail?: string) =>
    steps.push({
      requestId,
      timestamp: s.t,
      method,
      succeeded,
      result,
      ...(detail ? { detail } : {}),
    });
  if (kind === 'noninteractive' || mfa === 'claim') {
    if (ok) step('Previously satisfied', true, MFA.claim);
  } else if (s.error?.code === ERR.badPassword.code) {
    step(
      'Password',
      false,
      'Invalid username or password or Invalid on-premise username or password.',
    );
  } else {
    step('Password', true, 'Correct password');
    if (mfa) step(row.mfaMethod as string, mfa === 'done', MFA[mfa]);
  }
  return row;
}

/** A session: one interactive sign-in followed by token refreshes from the same place. */
function workSession(
  user: User,
  day: number,
  startH: number,
  opts: { net?: NetKey; mfa?: 'done' | 'claim'; refreshes?: number } = {},
) {
  const session = uuid();
  const net = opts.net ?? user.home;
  const ip = pick(NETWORKS[net].ips);
  const start = at(day, startH, int(0, 50));
  signin('interactive', {
    user,
    t: start,
    net,
    ip,
    app: pick([APPS.officeHome, APPS.teams]),
    resource: APPS.graph,
    session,
    mfa: opts.mfa ?? 'claim',
  });
  const n = opts.refreshes ?? int(4, 6);
  for (let i = 1; i <= n; i++) {
    const [app, resource] = pick([
      [APPS.teams, APPS.graph],
      [APPS.office, APPS.exchange],
      [APPS.office, APPS.sharepoint],
    ] as const);
    signin('noninteractive', {
      user,
      t: start + i * int(60, 100) * 60_000,
      net,
      ip,
      app,
      resource,
      session,
    });
  }
  return { session, ip, start };
}

function mobileCheck(user: User, day: number) {
  const net = user.mobile;
  signin('interactive', {
    user,
    t: at(day, int(17, 20), int(0, 59)),
    net,
    app: APPS.teams,
    resource: APPS.graph,
    session: uuid(),
    managed: false,
    os: 'Ios',
    browser: 'Mobile Safari 18.1',
    ua: UA.teamsIos,
    clientApp: 'Mobile Apps and Desktop clients',
  });
}

// ---------------------------------------------------------------- scenarios

const scenarios: Record<
  string,
  { title: string; users: string[]; ips: string[]; sessions: string[]; notes: string }
> = {};

// 1. Benign baseline: office users on UK residential/mobile networks, managed devices.
const baselineUsers = Object.values(U).filter((u) => !['daniel', 'ben', 'chloe'].includes(u.key));
for (let day = 0; day < 5; day++) {
  for (const user of baselineUsers) {
    workSession(user, day, int(7, 9), { mfa: day === 0 ? 'done' : 'claim' });
    if (rand() < 0.35) mobileCheck(user, day);
  }
}
scenarios.baseline = {
  title: 'Benign baseline: UK residential and mobile networks, managed compliant devices',
  users: baselineUsers.map((u) => u.upn),
  ips: [],
  sessions: [],
  notes: 'Should produce no medium or high findings.',
};

// 2. Token replay: interactive from BT London, then the same session used from M247 in Amsterdam.
{
  const user = U.priya;
  const { session, ip } = workSession(user, 1, 8, { mfa: 'done', refreshes: 3 });
  const times = [
    [10, 14],
    [10, 31],
    [10, 47],
    [11, 20],
    [11, 58],
  ] as const;
  for (const [h, m] of times) {
    const [app, resource] = pick([
      [APPS.office, APPS.exchange],
      [APPS.office, APPS.graph],
    ] as const);
    signin('noninteractive', {
      user,
      t: at(1, h, m),
      net: 'm247',
      app,
      resource,
      session,
      managed: false,
    });
  }
  scenarios.tokenReplay = {
    title: 'Token replay: session from BT London reused from M247 Amsterdam',
    users: [user.upn],
    ips: [ip, NETWORKS.m247.ips[0]!],
    sessions: [session],
    notes: 'SIL-016, SIL-017, SIL-018 expected (non-interactive).',
  };
}

// 3. Device code phishing on an unmanaged device from a hosting ASN.
{
  const user = U.tom;
  const session = uuid();
  const t = at(2, 14, 20);
  signin('interactive', {
    user,
    t,
    net: 'digitalOcean',
    app: APPS.office,
    resource: APPS.graph,
    session,
    managed: false,
    mfa: 'done',
    ca: 'Not Applied',
    authProtocol: 'deviceCode',
    transfer: 'deviceCodeFlow',
    browser: 'Rich Client 5.0.0.0',
    ua: '',
    clientApp: 'Mobile Apps and Desktop clients',
  });
  for (let i = 1; i <= 5; i++) {
    signin('noninteractive', {
      user,
      t: t + i * 15 * 60_000,
      net: 'digitalOcean',
      app: APPS.office,
      resource: APPS.graph,
      session,
      managed: false,
      ...(i % 2 === 0 ? { ua: UA.pythonRequests } : {}),
    });
  }
  scenarios.deviceCode = {
    title: 'Device code phishing: unmanaged device on DigitalOcean',
    users: [user.upn],
    ips: NETWORKS.digitalOcean.ips,
    sessions: [session],
    notes: 'SIL-003 (escalated: unmanaged + hosting), SIL-007, SIL-019.',
  };
}

// 4. Password spray across 60 users from one IP, one success.
{
  const targets = [...quietStaff, ...Object.values(U).filter((u) => u.key !== 'jsmith')].slice(
    0,
    59,
  );
  targets.push(U.jsmith);
  const start = at(2, 2, 32, 0);
  const attempts: { user: User; t: number }[] = [];
  for (let i = 0; i < 214; i++)
    attempts.push({
      user: targets[i % 60]!,
      t: start + Math.floor((i / 214) * 40 * 60_000) + int(0, 9) * 1000,
    });
  for (const a of attempts) {
    signin('interactive', {
      user: a.user,
      t: a.t,
      net: 'datacamp',
      app: APPS.azureCli,
      resource: APPS.arm,
      status: 'Failure',
      error: ERR.badPassword,
      managed: false,
      mfa: null,
      singleFactor: true,
      ca: 'Not Applied',
      ua: UA.pythonRequests,
      browser: 'Python Requests 2.32',
      os: 'Linux',
      clientApp: 'Mobile Apps and Desktop clients',
    });
  }
  const session = uuid();
  const success = at(2, 3, 12, 41);
  signin('interactive', {
    user: U.jsmith,
    t: success,
    net: 'datacamp',
    app: APPS.azureCli,
    resource: APPS.arm,
    session,
    managed: false,
    mfa: null,
    singleFactor: true,
    ca: 'Not Applied',
    ua: UA.pythonRequests,
    browser: 'Python Requests 2.32',
    os: 'Linux',
    clientApp: 'Mobile Apps and Desktop clients',
  });
  for (let i = 1; i <= 3; i++) {
    signin('noninteractive', {
      user: U.jsmith,
      t: success + i * 9 * 60_000,
      net: 'datacamp',
      app: APPS.azureCli,
      resource: APPS.graph,
      session,
      managed: false,
      ua: UA.pythonRequests,
      singleFactor: true,
    });
  }
  scenarios.passwordSpray = {
    title:
      'Password spray: 214 failures (50126) against 60 users from Datacamp, then j.smith succeeds',
    users: targets.map((u) => u.upn),
    ips: NETWORKS.datacamp.ips,
    sessions: [session],
    notes: 'SIL-009, SIL-004 (single factor to Azure CLI), SIL-012, SIL-007, SIL-013.',
  };
}

// 5. MFA fatigue: 8 denials then an approval.
{
  const user = U.olivia;
  const start = at(3, 23, 40, 0);
  for (let i = 0; i < 8; i++) {
    signin('interactive', {
      user,
      t: start + i * 3 * 60_000,
      net: 'ovh',
      app: APPS.officeHome,
      resource: APPS.graph,
      status: 'Failure',
      error: ERR.strongAuthFailed,
      managed: false,
      mfa: i % 3 === 2 ? 'timeout' : 'declined',
      ua: UA.chrome,
      browser: 'Chrome 140.0.0',
      ca: 'Not Applied',
    });
  }
  const session = uuid();
  signin('interactive', {
    user,
    t: start + 26 * 60_000,
    net: 'ovh',
    app: APPS.officeHome,
    resource: APPS.graph,
    session,
    managed: false,
    mfa: 'done',
    ua: UA.chrome,
    browser: 'Chrome 140.0.0',
    ca: 'Success',
  });
  scenarios.mfaFatigue = {
    title: 'MFA fatigue: 8 MFA denials or timeouts (500121), then an approval, from OVH Paris',
    users: [user.upn],
    ips: NETWORKS.ovh.ips,
    sessions: [session],
    notes: 'SIL-010, SIL-007, SIL-013.',
  };
}

// 6. Legacy authentication: IMAP with the BAV2ROPC user agent.
{
  const user = U.gareth;
  for (let i = 0; i < 3; i++) {
    signin('interactive', {
      user,
      t: at(4, 6, 10 + i * 20),
      net: 'hetzner',
      app: APPS.exchange,
      resource: APPS.exchange,
      managed: false,
      mfa: null,
      singleFactor: true,
      ca: 'Not Applied',
      ua: UA.bav2ropc,
      browser: 'Unknown',
      os: 'Unknown',
      clientApp: 'IMAP4',
      authProtocol: 'ropc',
      session: uuid(),
    });
  }
  scenarios.legacyAuth = {
    title: 'Legacy authentication: IMAP4 via BAV2ROPC from Hetzner',
    users: [user.upn],
    ips: NETWORKS.hetzner.ips,
    sessions: [],
    notes: 'SIL-002, SIL-004, SIL-012, SIL-007.',
  };
}

// 7. Impossible travel: London, then Singapore within two hours.
{
  const user = U.hannah;
  const london = workSession(user, 3, 8, { refreshes: 1 });
  const session = uuid();
  signin('interactive', {
    user,
    t: london.start + 95 * 60_000,
    net: 'singnet',
    app: APPS.officeHome,
    resource: APPS.graph,
    session,
    managed: false,
    mfa: 'done',
    mfaMethod: 'Text message',
    ua: UA.iphone,
    browser: 'Mobile Safari 18.1',
    os: 'Ios',
  });
  scenarios.impossibleTravel = {
    title: 'Impossible travel: London (Virgin Media) then Singapore (SingNet) 95 minutes later',
    users: [user.upn],
    ips: [london.ip, NETWORKS.singnet.ips[0]!],
    sessions: [london.session, session],
    notes: 'SIL-008, SIL-013.',
  };
}

// 8. Corporate Zscaler egress: must not be high once the allowlist is loaded.
for (const user of [U.ben, U.chloe]) {
  for (let day = 0; day < 5; day++)
    workSession(user, day, int(8, 9), { mfa: day === 0 ? 'done' : 'claim' });
  // One morning the Zscaler node in Amsterdam handles the traffic.
  workSession(user, 2, 13, { net: 'zscalerAms', refreshes: 2 });
}
scenarios.zscaler = {
  title: 'Corporate Zscaler egress (London and Amsterdam nodes)',
  users: [U.ben.upn, U.chloe.upn],
  ips: [...NETWORKS.zscaler.ips, ...NETWORKS.zscalerAms.ips],
  sessions: [],
  notes:
    'With allowlist.txt loaded, nothing above low. ZTNA egress is ignored by impossible travel.',
};

// 9. Apple iCloud Private Relay user: low severity only.
for (let day = 0; day < 5; day++) {
  signin('interactive', {
    user: U.daniel,
    t: at(day, int(8, 10), int(0, 59)),
    net: 'privateRelay',
    app: APPS.officeHome,
    resource: APPS.graph,
    session: uuid(),
    managed: false,
    ua: UA.iphone,
    browser: 'Mobile Safari 18.1',
    os: 'Ios',
    mfa: day === 0 ? 'done' : 'claim',
  });
}
scenarios.privateRelay = {
  title: 'Apple iCloud Private Relay user on a personal iPhone',
  users: [U.daniel.upn],
  ips: NETWORKS.privateRelay.ips,
  sessions: [],
  notes: 'Low severity at most (privacy relay, consistent behaviour).',
};

// ---------------------------------------------------------------- writing

function readHeaderLine(name: string): { raw: string; headers: string[] } {
  const raw = readFileSync(`fixtures/headers/${name}.csv`, 'utf8')
    .split('\n')[0]!
    .replace(/\r$/, '');
  const headers = Papa.parse<string[]>(raw.replace(/^\uFEFF/, '')).data[0]!;
  return { raw, headers };
}

const iso = (t: number) => new Date(t).toISOString().replace(/\.\d{3}Z$/, 'Z');
/** Columns the portal fills with "none"/"None" when unused (observed in real exports). */
const NONE_LOWER = new Set<SigninField>([
  'crossTenantAccessType',
  'incomingTokenType',
  'authProtocol',
  'originalTransferMethod',
  'clientCredentialType',
  'tokenProtectionSession',
]);
const NONE_TITLE = new Set<SigninField>(['incomingTokenTypeAlt', 'managedIdentityType']);

function format(field: SigninField, v: Row[SigninField]): string {
  if (v === null || v === undefined || v === '') {
    if (NONE_LOWER.has(field)) return 'none';
    if (NONE_TITLE.has(field)) return 'None';
    return '';
  }
  if (field === 'timestamp') return iso(v as number);
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  return String(v);
}

const hashes: Record<string, string> = {};
function write(name: string, content: string) {
  writeFileSync(`${OUT}/${name}`, content);
  hashes[name] = createHash('sha256').update(content).digest('hex');
}

function writeSignins(headerName: string, out: string, rows: Row[]) {
  const { raw, headers } = readHeaderLine(headerName);
  const mapping = mapSigninHeaders(headers);
  if (mapping.unrecognised.length)
    throw new Error(`unmapped columns: ${mapping.unrecognised.map((u) => u.header)}`);
  rows.sort((a, b) => (a.timestamp as number) - (b.timestamp as number));
  const body = rows.map((r) => mapping.byIndex.map((f) => (f ? format(f, r[f]) : '')));
  write(out, `${raw}\n${Papa.unparse(body, { quotes: true, newline: '\n' })}\n`);
}

function writeSteps(headerName: string, out: string, steps: Step[]) {
  const { raw, headers } = readHeaderLine(headerName);
  const mapping = mapAuthDetailHeaders(headers);
  steps.sort((a, b) => a.timestamp - b.timestamp);
  const value = (s: Step, f: AuthDetailField | null): string => {
    switch (f) {
      case 'requestId':
        return s.requestId;
      case 'timestamp':
        return iso(s.timestamp);
      case 'authMethod':
        return s.method;
      case 'authMethodDetail':
        return s.detail ?? '';
      case 'succeeded':
        return s.succeeded ? 'true' : 'false';
      case 'resultDetail':
        return s.result;
      default:
        return '';
    }
  };
  write(
    out,
    `${raw}\n${Papa.unparse(
      steps.map((s) => mapping.byIndex.map((f) => value(s, f))),
      { quotes: true, newline: '\n' },
    )}\n`,
  );
}

function writeStress(n: number) {
  rand = mulberry32(SEED + n);
  const { raw, headers } = readHeaderLine('noninteractive');
  const mapping = mapSigninHeaders(headers);
  mkdirSync('.cache/stress', { recursive: true });
  const path = `.cache/stress/noninteractive-${n}.csv`;
  // Written batch by batch: the whole file would exceed V8's maximum string length.
  const fd = openSync(path, 'w');
  writeSync(fd, `${raw}\n`);
  const users = [...people];
  const sessions = users.map(() => uuid());
  let written = 0;
  while (written < n) {
    const batch: string[][] = [];
    for (let i = 0; i < 5000 && written < n; i++, written++) {
      const ui = written % users.length;
      const user = users[ui]!;
      const before = nonInteractive.length;
      const row = signin('noninteractive', {
        user,
        t: T0 + written * 1000,
        net: user.home,
        app: APPS.teams,
        resource: APPS.graph,
        session: sessions[ui]!,
      });
      nonInteractive.length = before;
      nonInteractiveSteps.length = 0;
      batch.push(mapping.byIndex.map((f) => (f ? format(f, row[f]) : '')));
    }
    writeSync(fd, `${Papa.unparse(batch, { quotes: true, newline: '\n' })}\n`);
  }
  closeSync(fd);
  console.log(`wrote ${path} (${n} rows)`);
}

const stressArg = process.argv.indexOf('--stress');
if (stressArg >= 0) {
  writeStress(Number(process.argv[stressArg + 1] ?? 500_000));
} else {
  mkdirSync(OUT, { recursive: true });
  writeSignins('interactive', 'interactive.csv', interactive);
  writeSignins('noninteractive', 'noninteractive.csv', nonInteractive);
  writeSteps('interactive-authdetails', 'interactive-authdetails.csv', interactiveSteps);
  writeSteps('noninteractive-authdetails', 'noninteractive-authdetails.csv', nonInteractiveSteps);
  write(
    'allowlist.txt',
    [
      '# Synthetic demo allowlist: Demo Corp egress through Zscaler.',
      '# One entry per line: ASN (AS62044), CIDR or IP.',
      'AS62044',
      '192.0.2.192/27',
      '',
    ].join('\n'),
  );
  const manifest = {
    generator: 'scripts/generate-fixtures.ts',
    seed: SEED,
    note: 'Synthetic data. Documentation IP ranges, .example domains, fictional people.',
    files: hashes,
    counts: {
      interactive: interactive.length,
      noninteractive: nonInteractive.length,
      interactiveAuthDetails: interactiveSteps.length,
      noninteractiveAuthDetails: nonInteractiveSteps.length,
    },
    networks: Object.fromEntries(
      Object.entries(NETWORKS).map(([k, n]) => [
        k,
        { asn: n.asn, holder: n.holder, location: n.location },
      ]),
    ),
    scenarios,
  };
  writeFileSync(`${OUT}/manifest.json`, `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(manifest.counts);
}
