/**
 * Code rules over sequences of sign-ins: SIL-009 (password spray), SIL-010 (MFA fatigue),
 * SIL-011 (repeated password failures, then success). Thresholds are in SEQUENCE and documented
 * in docs/rules.md.
 */
import { fmtClock, fmtDuration, fmtRange, fmtTime, list, plural } from '../../explain/format.ts';
import type { RuleContext } from '../context.ts';
import type { CodeRule, FindingDraft } from '../engine.ts';
import { clusters, recordNetwork, timeBounds, union } from './helpers.ts';

export const SEQUENCE = {
  /** SIL-009: distinct users with wrong-password failures from one IP (or ASN) within the window. */
  SPRAY_MIN_USERS: 10,
  SPRAY_WINDOW_MS: 60 * 60_000,
  /** SIL-009: a targeted user's success this long after the last failure still counts. */
  SPRAY_SUCCESS_WITHIN_MS: 24 * 60 * 60_000,
  /** SIL-010 */
  FATIGUE_GAP_MS: 30 * 60_000,
  FATIGUE_MIN_WITH_APPROVAL: 3,
  FATIGUE_MIN_WITHOUT: 5,
  FATIGUE_APPROVAL_WITHIN_MS: 60 * 60_000,
  /** SIL-011 */
  BRUTE_GAP_MS: 30 * 60_000,
  BRUTE_MIN_FAILURES: 10,
  BRUTE_SUCCESS_WITHIN_MS: 60 * 60_000,
};

const WRONG_PASSWORD = 50126;
const CREDENTIAL_FAILURES = new Set([50126, 50053]);
const MFA_DENIED = 500121;

/** Largest number of distinct users inside any sliding window over time-sorted indexes. */
function peakUsers(
  ctx: RuleContext,
  idx: readonly number[],
  windowMs: number,
): { users: number; from: number; to: number } {
  let best = { users: 0, from: 0, to: 0 };
  const counts = new Map<string, number>();
  let lo = 0;
  for (let hi = 0; hi < idx.length; hi++) {
    const u = ctx.user(idx[hi]!);
    counts.set(u, (counts.get(u) ?? 0) + 1);
    while (ctx.records[idx[hi]!]!.timestamp! - ctx.records[idx[lo]!]!.timestamp! > windowMs) {
      const ul = ctx.user(idx[lo]!);
      const n = counts.get(ul)! - 1;
      if (n) counts.set(ul, n);
      else counts.delete(ul);
      lo++;
    }
    if (counts.size > best.users) best = { users: counts.size, from: lo, to: hi };
  }
  return best;
}

/** SIL-009: many users' wrong-password failures from one IP, or one ASN across several IPs. */
export const passwordSpray: CodeRule = {
  id: 'SIL-009',
  run(ctx, _meta, emit) {
    const failures = ctx.records
      .map((r, i) => (r.errorCode === WRONG_PASSWORD && r.timestamp !== null ? i : -1))
      .filter((i) => i >= 0);
    const byIp = new Map<string, number[]>();
    for (const i of failures) {
      const ip = ctx.records[i]!.ip ?? '';
      const g = byIp.get(ip);
      if (g) g.push(i);
      else byIp.set(ip, [i]);
    }
    const coveredIps = new Set<string>();
    for (const [ip, idx] of byIp) {
      if (!ip) continue;
      const peak = peakUsers(ctx, idx, SEQUENCE.SPRAY_WINDOW_MS);
      if (peak.users < SEQUENCE.SPRAY_MIN_USERS) continue;
      coveredIps.add(ip);
      report(ctx, `ip|${ip}`, idx, peak, (r) => r.ip === ip, `This IP (${ip})`, emit);
    }
    // Distributed across several addresses in one network.
    const byAsn = new Map<number, number[]>();
    for (const i of failures) {
      const r = ctx.records[i]!;
      const asn = ctx.enrichment[i]!.network.asn;
      if (asn === null || coveredIps.has(r.ip ?? '')) continue;
      const g = byAsn.get(asn);
      if (g) g.push(i);
      else byAsn.set(asn, [i]);
    }
    for (const [asn, idx] of byAsn) {
      const ips = new Set(idx.map((i) => ctx.records[i]!.ip));
      if (ips.size < 2) continue;
      const peak = peakUsers(ctx, idx, SEQUENCE.SPRAY_WINDOW_MS);
      if (peak.users < SEQUENCE.SPRAY_MIN_USERS) continue;
      const label = ctx.netFacts(ctx.enrichment[idx[0]!]!.network).label;
      report(
        ctx,
        `asn|${asn}`,
        idx,
        peak,
        (_r, i) => ctx.enrichment[i]!.network.asn === asn,
        `${plural(ips.size, 'address', 'addresses')} in ${label}`,
        emit,
      );
    }
  },
};

function report(
  ctx: RuleContext,
  key: string,
  idx: number[],
  peak: { users: number; from: number; to: number },
  samePlace: (r: RuleContext['records'][number], i: number) => boolean,
  source: string,
  emit: (d: FindingDraft) => void,
) {
  const targeted = new Set(idx.map((i) => ctx.user(i)));
  const { first, last } = timeBounds(idx.map((i) => ctx.records[i]!.timestamp));
  const successes = ctx.records
    .map((r, i) => i)
    .filter((i) => {
      const r = ctx.records[i]!;
      return (
        r.status === 'success' &&
        r.timestamp !== null &&
        r.timestamp >= first! &&
        r.timestamp <= last! + SEQUENCE.SPRAY_SUCCESS_WITHIN_MS &&
        targeted.has(ctx.user(i)) &&
        samePlace(r, i)
      );
    });
  const net = ctx.netFacts(ctx.enrichment[idx[0]!]!.network);
  const facts = union([ctx.recordFacts(idx[0]!)]);
  if (successes.length) facts.add('followedBySuccess');
  const winFrom = ctx.records[idx[peak.from]!]!.timestamp!;
  const winTo = ctx.records[idx[peak.to]!]!.timestamp!;
  const succeeded = successes.map(
    (i) => `${ctx.user(i)} at ${fmtClock(ctx.records[i]!.timestamp)}`,
  );
  const apps = [...new Set(idx.map((i) => ctx.appName(i)))];
  emit({
    key,
    user: null,
    users: [...targeted].sort(),
    records: [...idx, ...successes],
    facts,
    context:
      `${key.startsWith('ip|') ? 'This IP' : 'This network'} made ${plural(idx.length, 'similar failure')} against ${plural(targeted.size, 'different user')} in ${fmtDuration(Math.max((last ?? 0) - (first ?? 0), 60_000))}, which is consistent with a password spray.` +
      (successes.length
        ? ` ${successes.length === 1 ? `One attempt, against ${succeeded[0]!.replace(' at ', ', succeeded at ')}.` : `${successes.length} attempts succeeded: ${list(succeeded)}.`}`
        : ''),
    summary:
      `${plural(idx.length, 'wrong-password failure')} (50126) against ${plural(targeted.size, 'user')} from ${net.label}` +
      (successes.length ? `, then ${plural(successes.length, 'success', 'successes')}.` : '.'),
    explanation:
      `${source} made ${plural(idx.length, 'failed sign-in')} with error 50126 (wrong username or password) against ${plural(targeted.size, 'different user')} ` +
      `from ${fmtRange(first, last)}, with ${peak.users} users inside ${fmtDuration(Math.max(winTo - winFrom, 60_000))} at the peak, targeting ${list(apps)}. ` +
      'Few attempts per user across many users is consistent with a password spray. ' +
      (successes.length
        ? `${successes.length === 1 ? 'One attempt' : `${successes.length} attempts`} then succeeded from the same place: ${list(succeeded)}. Treat ${successes.length === 1 ? 'that account' : 'those accounts'} as a priority: reset the password, revoke sessions and review what happened next.`
        : 'No targeted user signed in successfully from the same place in the loaded data.'),
    evidence: [
      {
        label: 'Source',
        value: `${net.label}${key.startsWith('ip|') ? `, IP ${key.slice(3)}` : ''}`,
      },
      { label: 'Failures (50126)', value: String(idx.length) },
      { label: 'Users targeted', value: String(targeted.size) },
      {
        label: 'Peak',
        value: `${peak.users} users within ${fmtDuration(Math.max(winTo - winFrom, 60_000))}`,
      },
      { label: 'Time', value: fmtRange(first, last) },
      { label: 'Successes afterwards', value: list(succeeded) || 'none in the loaded data' },
    ],
    first,
    last: successes.length
      ? Math.max(last!, ...successes.map((i) => ctx.records[i]!.timestamp!))
      : last,
    network: recordNetwork(ctx, idx[0]!),
  });
}

/** SIL-010: repeated MFA denials or timeouts, optionally followed by an approval. */
export const mfaFatigue: CodeRule = {
  id: 'SIL-010',
  run(ctx, _meta, emit) {
    for (const user of ctx.users()) {
      const tl = ctx.timeline(user);
      const denials = tl.filter((i) => {
        const r = ctx.records[i]!;
        return r.status !== 'success' && (r.errorCode === MFA_DENIED || ctx.mfa(i).failed);
      });
      for (const run of clusters(
        denials,
        (i) => ctx.records[i]!.timestamp,
        SEQUENCE.FATIGUE_GAP_MS,
      )) {
        const lastDenial = ctx.records[run.at(-1)!]!.timestamp!;
        const approval = tl.find((i) => {
          const r = ctx.records[i]!;
          return (
            r.status === 'success' &&
            r.timestamp !== null &&
            r.timestamp > lastDenial &&
            r.timestamp - lastDenial <= SEQUENCE.FATIGUE_APPROVAL_WITHIN_MS &&
            ctx.mfa(i).performed
          );
        });
        const min =
          approval === undefined
            ? SEQUENCE.FATIGUE_MIN_WITHOUT
            : SEQUENCE.FATIGUE_MIN_WITH_APPROVAL;
        if (run.length < min) continue;
        const firstDenial = ctx.records[run[0]!]!.timestamp!;
        const focus = approval ?? run.at(-1)!;
        const facts = ctx.recordFacts(focus);
        if (approval !== undefined) facts.add('followedBySuccess');
        const net = ctx.netFacts(ctx.enrichment[focus]!.network);
        const methods = [
          ...new Set(run.map((i) => ctx.records[i]!.mfaMethod).filter((m): m is string => !!m)),
        ];
        emit({
          key: `${user}|${firstDenial}`,
          user,
          records: approval === undefined ? run : [...run, approval],
          facts,
          context:
            `It belongs to a run of ${plural(run.length, 'MFA denial or timeout', 'MFA denials or timeouts')} in ${fmtDuration(lastDenial - firstDenial)}` +
            (approval !== undefined
              ? ` that ended with an approval at ${fmtClock(ctx.records[approval]!.timestamp)}, which is consistent with MFA fatigue.`
              : ', which is consistent with someone who has the password pushing prompts.'),
          summary:
            `${user}: ${plural(run.length, 'MFA denial or timeout', 'MFA denials or timeouts')} in ${fmtDuration(lastDenial - firstDenial)}` +
            (approval !== undefined
              ? `, then an approval at ${fmtClock(ctx.records[approval]!.timestamp)}.`
              : '.'),
          explanation:
            `From ${fmtRange(firstDenial, lastDenial)}, ${user} declined or ignored ${plural(run.length, 'MFA prompt')}` +
            (methods.length ? ` (${list(methods)})` : '') +
            ` for sign-ins from ${net.label}. ` +
            (approval !== undefined
              ? `At ${fmtClock(ctx.records[approval]!.timestamp)} a prompt was approved and the sign-in succeeded. Repeated prompts followed by an approval are consistent with MFA fatigue: someone with the password keeps triggering prompts until the user gives in. Ask the user whether they approved that prompt on purpose.`
              : 'None was approved in the loaded data. The password behind these prompts was correct, so someone has it: ask the user whether they were signing in, and consider a password reset.'),
          evidence: [
            { label: 'Denials or timeouts', value: String(run.length) },
            { label: 'Time', value: fmtRange(firstDenial, lastDenial) },
            {
              label: 'Approved afterwards',
              value: approval !== undefined ? fmtTime(ctx.records[approval]!.timestamp) : 'no',
            },
            { label: 'Network', value: `${net.label}, ${ctx.place(focus)}` },
          ],
          first: firstDenial,
          last: approval !== undefined ? ctx.records[approval]!.timestamp : lastDenial,
          network: recordNetwork(ctx, focus),
        });
      }
    }
  },
};

/** SIL-011: a burst of wrong-password or lockout failures for one user, then a success. */
export const bruteForce: CodeRule = {
  id: 'SIL-011',
  run(ctx, _meta, emit) {
    for (const user of ctx.users()) {
      const tl = ctx.timeline(user);
      const fails = tl.filter((i) => CREDENTIAL_FAILURES.has(ctx.records[i]!.errorCode ?? 0));
      for (const run of clusters(fails, (i) => ctx.records[i]!.timestamp, SEQUENCE.BRUTE_GAP_MS)) {
        if (run.length < SEQUENCE.BRUTE_MIN_FAILURES) continue;
        const lastFail = ctx.records[run.at(-1)!]!.timestamp!;
        const success = tl.find((i) => {
          const r = ctx.records[i]!;
          return (
            r.status === 'success' &&
            r.timestamp !== null &&
            r.timestamp > lastFail &&
            r.timestamp - lastFail <= SEQUENCE.BRUTE_SUCCESS_WITHIN_MS
          );
        });
        if (success === undefined) continue;
        const firstFail = ctx.records[run[0]!]!.timestamp!;
        const ips = [
          ...new Set(run.map((i) => ctx.records[i]!.ip).filter((x): x is string => !!x)),
        ];
        const net = ctx.netFacts(ctx.enrichment[success]!.network);
        emit({
          key: `${user}|${firstFail}`,
          user,
          records: [...run, success],
          facts: ctx.recordFacts(success),
          context: `It comes after ${plural(run.length, 'password failure')} in ${fmtDuration(lastFail - firstFail)} that ended in a success, which is consistent with password guessing that worked, or a forgotten new password.`,
          summary: `${user}: ${plural(run.length, 'password failure')} in ${fmtDuration(lastFail - firstFail)}, then a successful sign-in.`,
          explanation:
            `${user} had ${plural(run.length, 'wrong-password or locked-account failure')} from ${fmtRange(firstFail, lastFail)}, from ${plural(ips.length, 'IP address', 'IP addresses')}, ` +
            `then signed in successfully at ${fmtClock(ctx.records[success]!.timestamp)} from ${net.label}. ` +
            "This is consistent with password guessing that eventually worked, and also with a user who forgot a new password. Check whether the successful sign-in came from the user's usual device and network.",
          evidence: [
            { label: 'Failures', value: `${run.length} (50126 / 50053)` },
            { label: 'Failure IPs', value: list(ips, 5) || '(blank)' },
            {
              label: 'Success',
              value: `${fmtTime(ctx.records[success]!.timestamp)}, ${net.label}, ${ctx.appName(success)}`,
            },
          ],
          first: firstFail,
          last: ctx.records[success]!.timestamp,
          network: recordNetwork(ctx, success),
        });
      }
    }
  },
};
