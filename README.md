# SignInLens

> Microsoft's Sign-in diagnostic tells you why a user couldn't log in.
> SignInLens tells you whether the person who did log in should have.

An offline, zero-trust explainer for Entra ID sign-in log exports, built for SOC analysts.

**No sign-in data ever leaves your browser.** There is no backend, no telemetry and no storage.
The page forbids itself every network connection (`connect-src 'none'`), and CI proves it on
every build. You don't have to take that on trust: see [Check it yourself](#check-it-yourself).

Drop in the CSV exports from the Entra admin center and get every sign-in explained in plain
English, the odd ones flagged and scored, and a ready-to-run KQL query for each finding.

- **Full edition:** https://salman12c.github.io/signinlens/
- **Lite edition:** https://salman12c.github.io/signinlens-lite/
- **Offline file:** download `signinlens-full.html` or `signinlens-lite.html` from the
  [latest release](https://github.com/salman12c/signinlens/releases/latest) and open it from disk.

## How to use it

1. In the Microsoft Entra admin center, open **Sign-in logs** (under Monitoring & health), set the
   date range and filters you need, and choose **Download → CSV**. Keep the interactive
   sign-ins file and, if you have them, the non-interactive file and the AuthDetails files.
2. Open SignInLens and drop the files in. The interactive file is required; the non-interactive
   file adds the token-replay and session checks. Each file's header row is checked straight away,
   and a file that isn't a sign-in export says so. Add more files at any time, or remove one with
   its ×; duplicate rows across files are removed.
3. Findings appear in the middle, most severe first. Select one to see what the logs show, how the
   score was reached, what else would explain it, the sign-ins behind it (each one explained in
   plain English), and a KQL query for Sentinel or Defender XDR.
4. When the logs hold more than one person, each gets a tab. Pick one to see only that person, and
   open their **Travel map** to see where the sign-ins came from and in what order. Locations come
   from IP addresses and may be wrong.
5. To share, switch on **Redact**, or export the **Share-safe report**. Every user, IP, device,
   tenant and session ID becomes a stable pseudonym such as `user-01`. Exports follow the
   selected person.

Optional: list your **Trusted networks** (corporate VPN or proxy egress) so those sign-ins score
lower, and, in the full edition, a **range pack** of cloud and privacy-relay ranges built on
your own machine. See [docs/self-host.md](docs/self-host.md).

## Editions

|                                       | Full                     | Lite         |
| ------------------------------------- | ------------------------ | ------------ |
| Size                                  | about 4.8 MB             | under 1.5 MB |
| Network type from the export's ASN    | yes                      | yes          |
| IP → ASN lookup when the ASN is blank | yes (IPtoASN)            | no           |
| Tor exit list                         | yes, dated               | no           |
| Range pack (cloud, Private Relay)     | yes                      | no           |
| Everything else                       | same code, same findings | same         |

Both are built from the same source. The lite edition is published from
[salman12c/signinlens-lite](https://github.com/salman12c/signinlens-lite), which rebuilds each
release tag and checks the result is byte-identical to this repository's release asset.

## What it checks

| Rule    | Looks for                                               |
| ------- | ------------------------------------------------------- |
| SIL-001 | Error codes, explained in plain English                 |
| SIL-002 | Legacy authentication                                   |
| SIL-003 | Device code flow                                        |
| SIL-004 | Single-factor sign-in that succeeded                    |
| SIL-005 | Success on an unmanaged device                          |
| SIL-006 | Conditional Access not applied to a sensitive app       |
| SIL-007 | Hosting, VPN, Tor or cloud network                      |
| SIL-008 | Impossible travel                                       |
| SIL-009 | Password spray pattern                                  |
| SIL-010 | MFA fatigue                                             |
| SIL-011 | Repeated password failures, then success                |
| SIL-012 | Scripted or tooling user agent                          |
| SIL-013 | First seen for this user                                |
| SIL-014 | Token protection unbound on a native app                |
| SIL-015 | Guest or cross-tenant access to a sensitive app         |
| SIL-016 | Token replay indicator                                  |
| SIL-017 | Session seen from several networks                      |
| SIL-018 | Session continued from a new network long after sign-in |
| SIL-019 | Tooling or unusual app inside a session                 |

Details, thresholds and false positives: [docs/rules.md](docs/rules.md). How scores and
severities work: [docs/scoring.md](docs/scoring.md). A rule whose columns are missing from your
export is switched off and listed with the reason, never silently skipped.

Findings say activity is _consistent with_ a pattern. They are leads for an analyst, not proof.

## Check it yourself

- In the app, **Verify this build** (in the footer) shows the release tag, commit, build time and the SHA-256 of every
  bundled dataset.
- In your browser, open the developer tools' Network tab and load your files: no requests.
- From a terminal:

  ```sh
  gh release download v0.1.2 --repo salman12c/signinlens --pattern 'signinlens-*.html' --pattern SHA256SUMS
  gh attestation verify signinlens-full.html --repo salman12c/signinlens
  sha256sum -c SHA256SUMS
  curl -s https://salman12c.github.io/signinlens/ | sha256sum   # same as signinlens-full.html
  ```

How each guarantee is enforced and tested: [SECURITY.md](SECURITY.md). What is and isn't
collected: [PRIVACY.md](PRIVACY.md) (nothing; GitHub Pages sees the page request).

## Limitations

- Only what the export contains. For example, the CSV has no per-policy Conditional Access
  detail; each sign-in's explanation lists what the export doesn't show.
- User sign-ins only. Service principal and managed identity exports are recognised and
  refused with an explanation.
- The portal limits how many rows one download holds; export day by day for long ranges.
- Network data is a snapshot. IP-to-network mappings and the Tor list are dated, the app warns
  when its data is over 30 days old, and Tor matches say "as of" their list date.
- Lite can only classify networks when the export's ASN column is filled.
- Times are shown in UTC, as the export records them.

## Roadmap

Ideas, not promises:

- A graphical per-user timeline.
- Log Analytics / Graph API JSON as an input, alongside the portal CSV.
- Service principal and managed identity sign-ins.
- Correlation with the audit log export.

## Data sources

Bundled datasets, their licences and attribution: [DATA_SOURCES.md](DATA_SOURCES.md).
MaxMind GeoLite2 is not used. Datasets without a redistribution licence are not bundled.

## Development

```sh
pnpm install
pnpm data:pull     # pinned datasets, checked by SHA-256
pnpm dev           # local dev server
pnpm build         # dist/full/index.html and dist/lite/index.html
pnpm test          # unit, rule and golden tests
pnpm e2e           # Playwright trust tests against both built files
```

See [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request, and
[docs/self-host.md](docs/self-host.md) to host or build your own copy.

Built with [Claude Code](https://claude.com/claude-code).

Not affiliated with or endorsed by Microsoft. "Entra ID" is used descriptively only.

Licensed under the [MIT License](LICENSE).
