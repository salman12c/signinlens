/**
 * Redaction: stable pseudonyms (user-01, ip-07, device-02…) assigned in order of first
 * appearance in the loaded data, so the same person or address gets the same pseudonym in every
 * view and export of one dataset.
 *
 * Structured values go through `user()`, `ip()` and `value()`. Free text (finding summaries,
 * explanations, narratives) goes through `text()`, which replaces e-mail addresses, IP addresses
 * and GUIDs. Names in narratives are not pattern-matched: the narrator asks `name()` instead.
 *
 * Kept as-is on purpose: network names (ISPs, hosting providers), cities and countries, app
 * names, error codes and times. They are what the analysis is about and identify no one alone.
 */
import type { SignInRecord } from '../parse/record.ts';
import type { Correlation } from '../correlate/index.ts';
import type { Finding, Pivot } from '../rules/types.ts';
import type { SigninField } from '../schema/fields.ts';
import { expandIpv6 } from '../parse/values.ts';

export type PseudoKind = 'user' | 'ip' | 'device' | 'tenant' | 'session' | 'id';

const KINDS: readonly PseudoKind[] = ['user', 'ip', 'device', 'tenant', 'session', 'id'];

/** Which pseudonym kind each identifying sign-in field gets. Other fields are not identifying. */
export const IDENTIFYING_FIELDS: Partial<Record<SigninField, PseudoKind | 'name'>> = {
  upn: 'user',
  userId: 'user',
  displayName: 'name',
  signInIdentifier: 'user',
  ip: 'ip',
  ipSeenByResource: 'ip',
  gsaIp: 'ip',
  deviceId: 'device',
  homeTenantId: 'tenant',
  homeTenantName: 'tenant',
  appOwnerTenantId: 'tenant',
  resourceTenantId: 'tenant',
  resourceOwnerTenantId: 'tenant',
  sessionId: 'session',
  correlationId: 'id',
  requestId: 'id',
  uniqueTokenId: 'id',
  federatedTokenId: 'id',
  associatedResourceId: 'id',
};

const GUID = String.raw`[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}`;
const EMAIL = String.raw`[A-Za-z0-9._%+'-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}`;
// Not preceded by "/" or "." (version numbers in user agents: "Chrome/120.0.0.0").
const IPV4 = String.raw`(?<![\w./])(?:\d{1,3}\.){3}\d{1,3}(?![\w.]*\d)`;
const IPV6 = String.raw`(?<![\w:.])(?:[0-9a-fA-F]{0,4}:){2,7}[0-9a-fA-F]{0,4}(?![\w:])`;
const PATTERN = new RegExp(`(${EMAIL})|(${GUID})|(${IPV6})|(${IPV4})`, 'g');

const pad = (n: number) => String(n).padStart(2, '0');

export class Redactor {
  private readonly maps = new Map<PseudoKind, Map<string, string>>(
    KINDS.map((k) => [k, new Map()]),
  );
  /** Any GUID or address already assigned, whatever its kind, for text lookups. */
  private readonly any = new Map<string, string>();
  /** Distinct pseudonyms handed out per kind (aliases bound to one pseudonym don't count). */
  private readonly next = new Map<PseudoKind, number>();

  /** Assigns pseudonyms in order of first appearance across the loaded data. */
  static fromDataset(records: readonly SignInRecord[], correlation?: Correlation): Redactor {
    const r = new Redactor();
    for (const rec of records) r.record(rec);
    for (const s of correlation?.nonInteractive ?? []) {
      r.user(s.user);
      if (s.sessionId) r.pseudonym('session', s.sessionId);
      for (const slice of s.slices) {
        if (slice.ip) r.pseudonym('ip', slice.ip);
        for (const d of slice.deviceIds) r.pseudonym('device', d);
      }
    }
    return r;
  }

  /** Registers one sign-in's identifiers; a user's UPN, object ID and name share a pseudonym. */
  record(rec: SignInRecord): void {
    const ids = [rec.upn, rec.userId, rec.signInIdentifier].filter((v): v is string => !!v);
    const users = this.maps.get('user')!;
    const existing = ids.map((v) => users.get(norm(v))).find(Boolean);
    const p = existing ?? this.pseudonym('user', ids[0] ?? '(unknown user)');
    for (const v of ids) this.bind('user', v, p);
    if (rec.displayName) this.bind('user', rec.displayName, p);
    for (const f of ['ip', 'ipSeenByResource', 'gsaIp'] as const) {
      const v = rec[f];
      if (v) this.pseudonym('ip', v);
    }
    if (rec.deviceId) this.pseudonym('device', rec.deviceId);
    for (const f of [
      'homeTenantId',
      'homeTenantName',
      'appOwnerTenantId',
      'resourceTenantId',
      'resourceOwnerTenantId',
    ] as const) {
      const v = rec[f];
      if (v) this.pseudonym('tenant', v);
    }
    if (rec.sessionId) this.pseudonym('session', rec.sessionId);
    for (const f of ['correlationId', 'requestId', 'uniqueTokenId'] as const) {
      const v = rec[f];
      if (v) this.pseudonym('id', v);
    }
  }

  /** The pseudonym for a value, assigning the next one for its kind when new. */
  pseudonym(kind: PseudoKind, value: string): string {
    const map = this.maps.get(kind)!;
    const key = norm(value);
    let p = map.get(key);
    if (!p) {
      const n = (this.next.get(kind) ?? 0) + 1;
      this.next.set(kind, n);
      p = `${kind}-${pad(n)}`;
      this.bind(kind, value, p);
    }
    return p;
  }

  user(value: string | null): string | null {
    return value === null ? null : this.pseudonym('user', value);
  }

  ip(value: string | null): string | null {
    return value === null ? null : this.pseudonym('ip', value);
  }

  /** A sign-in field's value, redacted when the field identifies someone. */
  value(field: string, v: string | null): string | null {
    if (v === null || v === '') return v;
    const kind = IDENTIFYING_FIELDS[field as SigninField];
    if (!kind) return v;
    if (kind === 'name') return this.maps.get('user')!.get(norm(v)) ?? 'a user';
    return this.pseudonym(kind, v);
  }

  /** Free text with e-mail addresses, IP addresses and GUIDs replaced. */
  text(s: string): string;
  text(s: string | null): string | null;
  text(s: string | null): string | null {
    if (!s) return s;
    return s.replace(PATTERN, (m, email?: string, guid?: string, v6?: string) => {
      const known = this.any.get(norm(m));
      if (known) return known;
      if (email) return this.pseudonym('user', m);
      if (guid) return this.pseudonym('id', m);
      if (v6) return isIpv6(m) ? this.pseudonym('ip', m) : m;
      return isIpv4(m) ? this.pseudonym('ip', m) : m;
    });
  }

  /** A copy of a finding with every identifier replaced. */
  finding(f: Finding): Finding {
    return {
      ...f,
      user: this.user(f.user),
      users: f.users.map((u) => this.pseudonym('user', u)),
      summary: this.text(f.summary),
      explanation: this.text(f.explanation),
      context: this.text(f.context),
      confidenceNote: this.text(f.confidenceNote),
      evidence: f.evidence.map((e) => ({ label: e.label, value: this.text(e.value) })),
      network: f.network && { ...f.network, ip: this.ip(f.network.ip) },
      pivot: this.pivot(f.pivot),
    };
  }

  pivot(p: Pivot): Pivot {
    return {
      ...p,
      users: p.users.map((u) => this.pseudonym('user', u)),
      ips: p.ips.map((v) => this.pseudonym('ip', v)),
      sessionIds: p.sessionIds.map((v) => this.pseudonym('session', v)),
      correlationIds: p.correlationIds.map((v) => this.pseudonym('id', v)),
      tokenIds: p.tokenIds.map((v) => this.pseudonym('id', v)),
      requestIds: p.requestIds.map((v) => this.pseudonym('id', v)),
    };
  }

  /** Number of distinct pseudonyms per kind (for the "redaction is on" indicator). */
  counts(): Record<PseudoKind, number> {
    const out = {} as Record<PseudoKind, number>;
    for (const k of KINDS) out[k] = this.next.get(k) ?? 0;
    return out;
  }

  private bind(kind: PseudoKind, value: string, p: string): void {
    const key = norm(value);
    this.maps.get(kind)!.set(key, p);
    if (!this.any.has(key)) this.any.set(key, p);
  }
}

/** Identifiers compare case-insensitively (UPNs, GUIDs, IPv6). */
const norm = (v: string) => v.trim().toLowerCase();

function isIpv4(s: string): boolean {
  return s.split('.').every((o) => Number(o) <= 255);
}

function isIpv6(s: string): boolean {
  if (!s.includes('::') && s.split(':').length !== 8) return false;
  return expandIpv6(s.toLowerCase()) !== null;
}
