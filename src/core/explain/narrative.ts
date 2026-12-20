/**
 * Narrative card for one interactive sign-in, written like a senior analyst explaining it to a
 * junior: short sentences, plain words, what happened, what it may mean, and what the export
 * can't tell us. Deterministic templates only; no LLM anywhere.
 *
 * People are referred to by first name. The export carries no pronouns, so sentences are built
 * not to need them rather than guessing from a name.
 */
import type { RuleContext } from '../rules/context.ts';
import type { Finding, RuleResult } from '../rules/types.ts';
import { fmtClock, fmtTime, plural } from './format.ts';

export interface Narrative {
  record: number;
  /** "Sarah · Microsoft Teams · success" */
  headline: string;
  /** The card's paragraph. */
  text: string;
  /** What the export doesn't show for this sign-in, one sentence each. */
  notInExport: string[];
  /** Findings this sign-in is part of, most severe first. */
  findingIds: string[];
}

const RANK = { info: 0, low: 1, medium: 2, high: 3 } as const;
const regionNames = new Intl.DisplayNames(['en-GB'], { type: 'region' });

const OS_NAMES: Record<string, string> = {
  windows10: 'Windows',
  windows: 'Windows',
  ios: 'iOS',
  ipados: 'iPadOS',
  macos: 'macOS',
  android: 'Android',
  linux: 'Linux',
};

function osName(os: string | null): string | null {
  if (!os || /^unknown$/i.test(os)) return null;
  return OS_NAMES[os.toLowerCase().replace(/\s+/g, '')] ?? os;
}

function countryName(cc: string): string {
  try {
    return regionNames.of(cc) ?? cc;
  } catch {
    return cc;
  }
}

const lowerFirst = (s: string) => (/^[A-Z][a-z]/.test(s) ? s[0]!.toLowerCase() + s.slice(1) : s);
const stripDot = (s: string) => s.replace(/\.\s*$/, '');

export class Narrator {
  private readonly byRecord = new Map<number, Finding[]>();

  constructor(
    private readonly ctx: RuleContext,
    rules: RuleResult,
    /** How to name the person in a narrative; redaction passes pseudonyms. Default: first name. */
    private readonly nameOf: (i: number) => string = (i) => this.firstName(i),
  ) {
    for (const f of rules.findings) {
      for (const i of f.records) {
        const list = this.byRecord.get(i);
        if (list) list.push(f);
        else this.byRecord.set(i, [f]);
      }
    }
    for (const list of this.byRecord.values()) {
      list.sort((a, b) => RANK[b.severity] - RANK[a.severity] || b.score - a.score);
    }
  }

  /** "Sarah" from "Sarah Mitchell", else the part of the UPN before @. */
  firstName(i: number): string {
    const r = this.ctx.records[i]!;
    const first = r.displayName?.trim().split(/\s+/)[0];
    if (first && /^\p{L}[\p{L}'-]*$/u.test(first)) return first;
    return (r.upn ?? r.userId ?? 'This user').split('@')[0]!;
  }

  private usualCountry(i: number): string | null {
    const base = this.ctx.c.baselines.get(this.ctx.user(i));
    let best: string | null = null;
    let n = 0;
    for (const [cc, stat] of Object.entries(base?.countries ?? {})) {
      if (stat.count > n) [best, n] = [cc, stat.count];
    }
    return best;
  }

  /** "London", or "Amsterdam, Netherlands" when the country isn't the user's usual one. */
  private where(i: number): string {
    const g = this.ctx.records[i]!.geo;
    if (!g?.country) return g?.city ?? 'an unknown location';
    const country = countryName(g.country);
    if (!g.city) return country;
    if (g.city === country || g.country === this.usualCountry(i)) return g.city;
    return `${g.city}, ${country}`;
  }

  /** "BT, residential broadband" */
  private network(i: number): string {
    const net = this.ctx.enrichment[i]!.network;
    const f = this.ctx.netFacts(net);
    const name = f.name.replace(/\s*\(([^)]*)\)/g, ' / $1');
    const parts = [name];
    if (f.tor && net.tor) parts.push(`a Tor exit as of ${net.tor.asOf}`);
    else if (f.kind) parts.push(f.kind);
    if (net.allowlisted) parts.push('on your allowlist');
    return parts.join(', ');
  }

  private device(i: number): string | null {
    const r = this.ctx.records[i]!;
    const os = osName(r.os);
    const thing = os ? `${os} device` : 'device';
    if (r.managed && r.compliant) return `a managed, compliant ${thing}`;
    if (r.managed) return `a managed ${thing} that isn't marked compliant`;
    if (r.compliant) return `a compliant ${thing}`;
    if (r.managed === false || r.compliant === false)
      return `an unmanaged ${thing} (not enrolled in device management)`;
    return os ? `a ${thing}` : null;
  }

  narrate(i: number): Narrative {
    const ctx = this.ctx;
    const r = ctx.records[i]!;
    const e = ctx.enrichment[i]!;
    const name = this.nameOf(i);
    const app = ctx.appName(i).replace(/\s*\([^)]*\)\s*$/, '');
    const at =
      r.timestamp === null
        ? 'at an unknown time'
        : `at ${fmtClock(r.timestamp)} on ${fmtTime(r.timestamp).replace(/ \d\d:\d\d UTC$/, '')}`;
    const from = `from ${this.where(i)} (${this.network(i)})`;
    const device = this.device(i);
    const mfa = ctx.mfa(i);
    const sentences: string[] = [];
    const missing: string[] = [];

    // 1. What happened.
    if (r.status === 'success') {
      sentences.push(`${name} signed in to ${app} ${at} ${from}${device ? `, on ${device}` : ''}.`);
    } else {
      const err = e.error;
      const meaning = err?.plain ?? err?.microsoft ?? null;
      const code = r.errorCode !== null ? ` with error ${r.errorCode}` : '';
      const why = meaning
        ? `: ${lowerFirst(stripDot(meaning))}`
        : r.errorCode !== null
          ? ", a code Microsoft's public reference doesn't list"
          : '';
      const verb =
        r.status === 'interrupted'
          ? 'was interrupted'
          : r.status === 'failure'
            ? 'failed'
            : 'ended without a clear result';
      sentences.push(`${name}'s sign-in to ${app} ${at} ${from} ${verb}${code}${why}.`);
      if (device) sentences.push(`It came from ${device}.`);
      if (!meaning && r.failureReason && r.failureReason !== 'Other.') {
        sentences.push(`The export's failure reason says: "${stripDot(r.failureReason)}".`);
      }
    }

    // Networks whose address says little about where the person is.
    const nf = ctx.netFacts(e.network);
    if (nf.ztna)
      sentences.push(
        `That address belongs to the corporate gateway, not to where ${name} was sitting, so the location is the gateway's.`,
      );
    else if (nf.relay)
      sentences.push(
        'Privacy relays share addresses between many people, so the location is only roughly right.',
      );
    else if (nf.mobile)
      sentences.push(
        'Mobile network addresses are shared and move around, so the location is approximate.',
      );

    // 2. MFA.
    const singleFactor = /single-?factor/i.test(r.authRequirement ?? '');
    if (mfa.failed) {
      const ignored = /did not respond|didn't respond|timed? ?out|not respond/i.test(
        r.mfaResult ?? '',
      );
      sentences.push(
        `The MFA prompt${r.mfaMethod ? ` (${lowerFirst(r.mfaMethod)})` : ''} was ${ignored ? 'not answered' : 'declined'}.`,
      );
    } else if (r.status === 'success') {
      if (mfa.byClaim) {
        sentences.push(
          'There was no MFA prompt this time: MFA was satisfied by a claim already in the token from an earlier sign-in.',
        );
      } else if (mfa.performed) {
        sentences.push(
          `MFA was completed${r.mfaMethod ? ` with a ${lowerFirst(r.mfaMethod)}` : ''}.`,
        );
      } else if (singleFactor) {
        sentences.push('Only one factor was required, so there was no MFA prompt.');
      } else {
        missing.push("The export doesn't say how MFA was handled for this sign-in.");
      }
    }

    // 3. Conditional Access.
    const ca = (r.conditionalAccessStatus ?? '').toLowerCase().replace(/\s+/g, '');
    if (ca === 'success') sentences.push('Conditional Access applied and passed.');
    else if (ca === 'failure') sentences.push('Conditional Access blocked it.');
    else if (ca === 'notapplied') sentences.push('No Conditional Access policy applied.');
    if (ca)
      missing.push(
        "The export doesn't include per-policy Conditional Access detail, so we can't say which policy applied.",
      );
    else missing.push("The export doesn't show the Conditional Access result.");

    // 4. What the findings add (written after the session facts, below).
    const findings = this.byRecord.get(i) ?? [];
    const upn = r.upn;
    const contexts = [...new Set(findings.map((f) => f.context).filter((c): c is string => !!c))]
      .slice(0, 2)
      .map((c) => (upn ? c.split(upn).join(name) : c));

    // 5. What the session did afterwards (non-interactive export).
    const sessionIdx = ctx.c.sessionOf[i]!;
    const session = ctx.c.sessions[sessionIdx]!;
    const summaries = (ctx.c.bySession.get(sessionIdx) ?? []).map((k) => ctx.c.nonInteractive[k]!);
    if (!ctx.coverage.hasNonInteractive) {
      missing.push(
        "Non-interactive sign-ins weren't loaded, so we can't see how this session's tokens were used afterwards.",
      );
    } else if (summaries.length && session.records[0] === i) {
      const slices = summaries.flatMap((s) => s.slices);
      const total = slices.reduce((n, s) => n + s.count, 0);
      const away = slices.filter((s) => s.divergence && (s.divergence.asn || s.divergence.country));
      const awayCount = away.reduce((n, s) => n + s.count, 0);
      const until = Math.max(...slices.map((s) => s.last ?? 0));
      const intro = `Afterwards the session made ${plural(total, 'background token request')} (apps refreshing access without ${name}) until ${fmtClock(until)}`;
      if (!away.length) sentences.push(`${intro}, all from the same network.`);
      else {
        const where = [
          ...new Set(
            away.map((s) => {
              const f = ctx.sliceFacts(s);
              const place = s.city ?? (s.country ? countryName(s.country) : 'an unknown location');
              const country =
                s.country && s.country !== this.usualCountry(i) ? countryName(s.country) : null;
              const at = s.city
                ? country && country !== s.city
                  ? `${s.city}, ${country}`
                  : s.city
                : (country ?? place);
              return `${f.name.replace(/\s*\(([^)]*)\)/g, ' / $1')}${f.kind ? ` (${f.kind})` : ''} in ${at}`;
            }),
          ),
        ];
        sentences.push(
          `${intro}: ${awayCount === total ? 'all' : `${awayCount} of them`} from ${where.join(' and ')}${awayCount < total ? `, and ${total - awayCount} from the original network` : ''}.`,
        );
      }
    }

    sentences.push(...contexts);

    // What else the export doesn't show.
    if (r.geo && !r.geo.city)
      missing.push('The export gives only the country for this sign-in, not the city.');
    if (e.network.asnSource === 'ip-lookup')
      missing.push(
        'The export has no network (ASN) column, so the network was looked up from the IP address.',
      );
    if (r.managed === null && r.compliant === null && !r.deviceId)
      missing.push("The export doesn't include device details.");

    return {
      record: i,
      headline: `${name} · ${app} · ${r.status}`,
      text: sentences.join(' '),
      notInExport: missing,
      findingIds: findings.map((f) => f.id),
    };
  }
}
