/**
 * Severity scoring model (documented in docs/scoring.md).
 *
 *   score = base(rule severity) + Σ weights of the modifiers that hold for the activity
 *           and that the rule accepts, clamped to 0–100
 *   severity = the band the score falls in
 *
 * Every finding lists the modifiers that applied, so the analyst sees why it scored as it did.
 */
export const SEVERITIES = ['info', 'low', 'medium', 'high'] as const;
export type Severity = (typeof SEVERITIES)[number];

export const SEVERITY_BASE: Record<Severity, number> = { info: 10, low: 30, medium: 50, high: 70 };

/** Lower bound of each band, highest first. */
export const SEVERITY_BANDS: readonly [Severity, number][] = [
  ['high', 65],
  ['medium', 45],
  ['low', 25],
  ['info', 0],
];

export const MODIFIERS = {
  hostingNetwork: { weight: 15, label: 'Hosting, VPN or cloud network' },
  torExit: { weight: 20, label: 'Tor exit node' },
  mfaByClaim: { weight: 10, label: 'MFA satisfied by a claim in the token, not performed' },
  newCountry: { weight: 15, label: 'Country new for this user within the loaded data' },
  unmanagedDevice: { weight: 10, label: 'Device not managed or compliant' },
  sensitiveApp: { weight: 10, label: 'Administrative or scripting app' },
  followedBySuccess: { weight: 20, label: 'Followed by a successful sign-in' },
  mobileNetwork: { weight: -15, label: 'Mobile carrier network (addresses are shared and move)' },
  ztnaEgress: { weight: -30, label: 'Corporate secure web gateway / ZTNA egress' },
  privacyRelay: { weight: -20, label: 'Privacy relay (e.g. iCloud Private Relay)' },
  allowlisted: { weight: -40, label: 'On your allowlist' },
} as const;
export type ModifierId = keyof typeof MODIFIERS;
export const MODIFIER_IDS = Object.keys(MODIFIERS) as ModifierId[];

export interface AppliedModifier {
  id: ModifierId;
  label: string;
  weight: number;
}

export function severityFor(score: number): Severity {
  for (const [severity, min] of SEVERITY_BANDS) if (score >= min) return severity;
  return 'info';
}

export function score(
  base: Severity,
  facts: ReadonlySet<ModifierId>,
  accepted: readonly ModifierId[],
): { score: number; severity: Severity; modifiers: AppliedModifier[] } {
  const modifiers = accepted
    .filter((id) => facts.has(id))
    .map((id) => ({ id, label: MODIFIERS[id].label, weight: MODIFIERS[id].weight }));
  const raw = SEVERITY_BASE[base] + modifiers.reduce((n, m) => n + m.weight, 0);
  const clamped = Math.max(0, Math.min(100, raw));
  return { score: clamped, severity: severityFor(clamped), modifiers };
}
