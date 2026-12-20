# How findings are scored

SignInLens uses one small, documented model for every rule instead of a separate set of `if`
statements in each. Code: [`src/core/rules/scoring.ts`](../src/core/rules/scoring.ts). The numbers
are listed in [rules.md](rules.md#severity-bands), which is generated from the code.

## The model

```
score    = base score of the rule's severity
         + the weights of the modifiers that hold for this activity and that the rule accepts
           (clamped to 0–100)
severity = the band the score falls in
```

| Severity | Base | Band   |
| -------- | ---- | ------ |
| info     | 10   | 0–24   |
| low      | 30   | 25–44  |
| medium   | 50   | 45–64  |
| high     | 70   | 65–100 |

**Modifiers** are facts about the activity: the network class, whether MFA was performed or only
satisfied by a claim, whether the country is new for this user, whether the device is managed,
whether the app is an administrative tool, and whether a success followed a failure pattern.
Things that point towards misuse add to the score. Things that explain the activity away take
from it: corporate secure web gateways (ZTNA), privacy relays, mobile carriers and your
allowlist.

Each rule lists the modifiers it accepts. A rule never takes a bonus for the very thing it
detects: SIL-007 (hosting network) does not add the hosting modifier. A rule also does not take
bonuses that belong to another rule's question: SIL-005 (unmanaged device) ignores network and
country, which SIL-007 and SIL-013 already score.

Every finding shows the modifiers that applied and their weights, so the analyst can see why it
scored as it did and disagree with a specific step.

## Worked examples (from the synthetic data)

| Finding                                                 | Base      | Modifiers                                                     | Score | Severity |
| ------------------------------------------------------- | --------- | ------------------------------------------------------------- | ----- | -------- |
| SIL-016 token replay: BT session reused from M247 in NL | medium 50 | hosting +15, new country +15, MFA by claim +10, unmanaged +10 | 100   | high     |
| SIL-007 network: Zscaler node, allowlist loaded         | low 30    | ZTNA −30, allowlisted −40                                     | 0     | info     |
| SIL-007 network: iCloud Private Relay                   | low 30    | privacy relay −20, unmanaged +10                              | 20    | info     |
| SIL-009 password spray, then one success                | medium 50 | followed by success +20, hosting +15                          | 85    | high     |
| SIL-005 unmanaged phone on a mobile network             | low 30    | mobile −15                                                    | 15    | info     |

## Confidence

Severity says how much the activity matters if it is what it looks like. **Confidence** says how
sure SignInLens is about the facts behind it. It is lowered, with the reason shown, when:

- the network came from the bundled IP lookup because the export had no ASN;
- a non-interactive row was matched to its session by token rather than session ID;
- a location resolved only to a country, so a distance is approximate;
- the Tor exit list is more than a week away from the sign-in date;
- an error code is not in Microsoft's public reference;
- the rule depends on something the export can't show, such as per-policy Conditional Access
  detail or the scope of a token protection policy.

## What the model does not do

- It does not combine findings into a per-user risk score. Several findings about the same user
  are listed together in the user view instead, so each one can be checked on its own.
- It does not learn. Weights change only by editing `scoring.ts`, with a test and a note in the
  changelog.
- Baselines cover only the loaded files. "New country" means new within that data.
