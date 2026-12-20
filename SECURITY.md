# Security

SignInLens handles sign-in logs, which contain personal data: names, user principal names, IP
addresses and locations. Its whole design is about keeping that data in the analyst's browser
tab. This page states what it guarantees, how that is enforced, and what it can't protect against.

## Reporting a vulnerability

Please report security problems privately through GitHub's
[private vulnerability reporting](https://github.com/salman12c/signinlens/security/advisories/new)
for this repository, not in a public issue. Include the edition, the release tag (shown on the
in-app **Verify** page) and the steps to reproduce. Never attach real sign-in exports: describe
the column layout or use the synthetic fixtures in `fixtures/synthetic/`.

Supported versions: the latest release only.

## What SignInLens guarantees

| Claim                                      | How it is enforced                                                                                                                                                                                                                | How it is tested                                                                                                                                                                               |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| No sign-in data leaves the tab             | The page's Content-Security-Policy sets `connect-src 'none'`, `form-action 'none'` and `default-src 'none'`, so the browser blocks `fetch`, XHR, WebSocket, beacons and form posts. The analysis worker inherits the same policy. | Playwright records every request the page makes and fails on any, over `http://` and `file://`, for both editions. A test also calls `fetch()` from the page and checks the browser blocks it. |
| Nothing is stored                          | No code uses `localStorage`, `sessionStorage`, IndexedDB, cookies, the Cache API or service workers (ESLint forbids them).                                                                                                        | An init script traps every storage API before the page loads; tests fail if any is touched.                                                                                                    |
| No injected or remote code                 | Scripts and styles are inlined and allowed only by their SHA-256 hash; no `'unsafe-inline'` or `'unsafe-eval'` for scripts; no CDNs, web fonts or remote images.                                                                  | The CSP is asserted in tests; any CSP violation report fails the run.                                                                                                                          |
| Untrusted CSV text can't become markup     | Values are rendered as text by Svelte; `{@html}` and `innerHTML` with data are banned by lint rules.                                                                                                                              | Lint in CI.                                                                                                                                                                                    |
| Exports can't run formulas in spreadsheets | CSV cells starting with `=`, `+`, `-`, `@`, tab or carriage return are prefixed with `'`. Markdown control characters are escaped.                                                                                                | Unit tests in `src/core/report/report.test.ts`.                                                                                                                                                |
| Redacted exports contain no identifiers    | Pseudonyms are assigned inside the worker; the UI only receives redacted values.                                                                                                                                                  | A test gathers every user, IP, device, tenant and session ID from the demo data and fails if any appears in a redacted export, view or query.                                                  |
| The live site is the attested release      | Pages deploys only from `v*` tags, from the same file attached to the release with build provenance. Builds are reproducible: the lite repository rebuilds each tag and must produce identical bytes.                             | `gh attestation verify` and `sha256sum` (see the Verify page and below).                                                                                                                       |

The exact policy in every build is:

```
default-src 'none'; script-src 'sha256-…'; style-src 'sha256-…'; img-src data:; font-src data:;
worker-src blob:; connect-src 'none'; form-action 'none'; base-uri 'none'
```

plus `<meta name="referrer" content="no-referrer">`.

## Checking a build yourself

```sh
gh release download v0.1.0 --repo salman12c/signinlens --pattern 'signinlens-*.html' --pattern SHA256SUMS
gh attestation verify signinlens-full.html --repo salman12c/signinlens
sha256sum -c SHA256SUMS
curl -s https://salman12c.github.io/signinlens/ | sha256sum   # matches signinlens-full.html
```

Or open the downloaded file with the network disconnected: it works the same.

## Limits

- **A meta-tag CSP can't set `frame-ancestors`.** GitHub Pages doesn't let a site set response
  headers, so the hosted copy can be framed by another site. SignInLens has no account, session
  or button that changes anything outside the tab, so clickjacking has little to gain, but if
  you host it yourself, send the policy as a header and add `frame-ancestors 'none'`
  (see [docs/self-host.md](docs/self-host.md)).
- **Browser extensions see the page.** An extension with access to all sites can read anything a
  page shows. Use a browser profile without extensions for sensitive investigations.
- **Links open outside the sandbox.** Reference links (Microsoft Learn) open in a new tab with
  `noopener noreferrer`. Following them sends no sign-in data, only the visit itself.
- **Hosting logs.** Loading the page from GitHub Pages is a normal web request that GitHub can
  log; see [PRIVACY.md](PRIVACY.md). The downloaded file avoids even that.
- **Your own copy.** Files you export from SignInLens (reports, CSV) are saved where your browser
  saves downloads. Handle them like the source export, or turn on **Redact names and IPs** first.
- **Findings are indicators.** They say activity is _consistent with_ a pattern. They are not
  proof of compromise and can miss attacks the export doesn't show.

## Supply chain

- Runtime dependencies: Svelte and PapaParse only. Everything else is build-time.
- `pnpm install --frozen-lockfile` in CI; GitHub Actions are pinned to full commit SHAs.
- Bundled datasets are pinned by SHA-256 in `data/datasets.lock.json` and fetched from this
  repository's `data-*` releases; a mismatch fails the build. See [DATA_SOURCES.md](DATA_SOURCES.md).
- No secrets are used anywhere in the build or release.
