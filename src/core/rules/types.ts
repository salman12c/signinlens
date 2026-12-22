/** Rule and finding types. Findings are plain data so they can be posted to the UI thread. */
import type { SigninField } from '../schema/fields.ts';
import type { AppliedModifier, ModifierId, Severity } from './scoring.ts';

export type Confidence = 'high' | 'medium' | 'low';

export interface Reference {
  title: string;
  url: string;
}

/** Rule metadata, from rules/<id>.yaml. */
export interface RuleMeta {
  id: string;
  title: string;
  kind: 'declarative' | 'code';
  severity: Severity;
  confidence: Confidence;
  /** Every one of these columns must be present. */
  requires: SigninField[];
  /** At least one of these columns must be present (when given). */
  requiresAny?: SigninField[];
  needsNonInteractive: boolean;
  /** Modifiers this rule's score responds to (see scoring.ts). */
  modifiers: ModifierId[];
  description: string;
  falsePositives: string[];
  /** In the rule file and docs/rules.md only; the built page carries no links. */
  references?: Reference[];
  /** Declarative rules only. */
  match?: Condition;
  groupBy?: string[];
  /** Template for the one-line summary. */
  summary?: string;
  /** Template for the explanation. */
  explain?: string;
  /** Template for the sentence a sign-in's narrative card uses for this finding. */
  context?: string;
  /** Canonical fields listed as evidence, with their values. */
  evidenceFields?: string[];
}

export type Condition =
  | { all: Condition[] }
  | { any: Condition[] }
  | { not: Condition }
  | {
      field: string;
      equals?: string | number | boolean | null;
      in?: (string | number)[];
      matches?: string;
      present?: boolean;
      differsFrom?: string;
    };

export interface EvidenceField {
  label: string;
  value: string;
}

/** Identifiers to pivot on in Sentinel / Log Analytics (KQL generation, phase 10). */
export interface Pivot {
  users: string[];
  ips: string[];
  sessionIds: string[];
  correlationIds: string[];
  tokenIds: string[];
  requestIds: string[];
  from: number | null;
  to: number | null;
  nonInteractive: boolean;
}

export interface Finding {
  /** Stable within a dataset: rule ID + hash of the grouping key. */
  id: string;
  ruleId: string;
  title: string;
  severity: Severity;
  score: number;
  baseSeverity: Severity;
  modifiers: AppliedModifier[];
  confidence: Confidence;
  /** Why confidence is not high, when it isn't. */
  confidenceNote: string | null;
  /** Main user, or null when the finding spans many (password spray). */
  user: string | null;
  users: string[];
  first: number | null;
  last: number | null;
  /** One or two sentences, plain English, "consistent with…" language. */
  summary: string;
  /** Longer explanation: what happened, why it matters, what the export can't tell us. */
  explanation: string;
  /** One sentence for the narrative card of a sign-in this finding rests on (null: nothing to add). */
  context: string | null;
  evidence: EvidenceField[];
  /** Interactive record indexes (time-sorted array) this finding rests on. */
  records: number[];
  /** Non-interactive summaries (and slice indexes within each) this finding rests on. */
  nonInteractive: { summary: number; slices: number[] }[];
  network: {
    ip: string | null;
    asn: number | null;
    name: string | null;
    class: string | null;
    country: string | null;
  } | null;
  falsePositives: string[];
  pivot: Pivot;
}

export interface DisabledRule {
  ruleId: string;
  title: string;
  reason: string;
}

export interface RuleResult {
  findings: Finding[];
  disabled: DisabledRule[];
  counts: Record<Severity, number>;
}
