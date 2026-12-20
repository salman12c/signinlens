# Redaction and exports

## Redaction

Turn on **Redact names and IPs** before taking screenshots or sharing an export.

- Users, IP addresses, devices, tenants and session IDs become pseudonyms: `user-01`, `ip-07`,
  `device-02`, `tenant-01`, `session-03`, and `id-12` for other IDs (correlation, request, token).
- Pseudonyms are numbered in order of first appearance in the loaded data. The same value gets the
  same pseudonym everywhere: the screen, the Markdown report, the CSV and the KQL. A user's UPN,
  object ID and display name share one pseudonym.
- Redaction happens in the analysis worker. When it is on, the page only ever receives
  pseudonyms, so nothing on screen can leak a real value.
- Free text (finding explanations, narratives) is scanned for e-mail addresses, IPv4 and IPv6
  addresses and GUIDs. Version numbers in user agents (`Chrome/120.0.0.0`), times and error
  codes are left alone. Names in narratives are never pattern-matched: the narrator is handed
  the pseudonym directly.
- **Kept on purpose:** network names (ISPs, hosting and VPN providers), cities and countries, app
  names, error codes and times. They are what the analysis is about and identify no one on
  their own. Remove them by hand if your context needs it.
- File names are left out of redacted reports, since export file names often contain the
  tenant name.
- Pseudonyms are not stable across separate loads. They are labels for one dataset, not a
  hash, so they can't be reversed by guessing.

The test `src/core/redact/redaction.test.ts` collects every user, IP, device, tenant, session
and name in the synthetic dataset. It fails if any of them appears in a redacted finding,
narrative, report, CSV or KQL query.

## Exports

| Export          | What it holds                                                                                                                                                                                                    |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Markdown report | What was analysed, findings by severity, each finding with its score breakdown, evidence, benign explanations, a Sentinel KQL query and references, the rules that couldn't run, and what the export can't show. |
| Findings CSV    | One row per finding: rule, severity, score, modifiers, user(s), time range, summary, network.                                                                                                                    |

With redaction on, both are the share-safe versions (file names end in `-redacted`).

- **CSV formula injection.** Any cell starting with `=`, `+`, `-`, `@`, tab or carriage return
  gets a leading `'`, so spreadsheet apps show it as text rather than running it. Every string
  cell is guarded, because exports carry attacker-controlled text such as user agents.
- **Markdown.** Values from the export are escaped, so a crafted user agent or name can't add
  links, HTML or table breaks to the report.
- Downloads are made from a local Blob URL. Nothing is uploaded.

## KQL pivots

Each finding has a hunting query built from the users, IPs, session IDs and correlation IDs it
rests on, padded one hour either side of its time range.

- **Microsoft Sentinel / Log Analytics:** `SigninLogs` and `AADNonInteractiveUserSignInLogs`,
  joined with `union`.
- **Microsoft Defender XDR advanced hunting:** `EntraIdSignInEvents` (preview), which replaced
  `AADSignInEventsBeta` on 19 October 2026.

Table and column names were checked against the Microsoft Learn table references on
2026-12-20. With redaction on, values appear as `"<user-01>"` placeholders, and the query starts
with a comment saying to replace them.
