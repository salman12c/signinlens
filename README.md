# SignInLens

> Microsoft's Sign-in diagnostic tells you why a user couldn't log in.
> SignInLens tells you whether the person who did log in should have.

An offline, zero-trust explainer for Entra ID sign-in log exports, built for SOC analysts.
Drop in the CSV exports from the Entra admin center and get plain-English explanations,
token-replay and password-spray indicators, and ready-to-run KQL pivots.

**No sign-in data ever leaves your browser.** There is no backend, no telemetry and no storage.
The page ships with a Content-Security-Policy of `connect-src 'none'`, so the browser itself
blocks every network request, and CI proves it on every build.

> **Status: under construction (pre-v0.1.0).** Full documentation, the trust model and
> verification steps arrive with the first release.

## Development

```sh
pnpm install
pnpm dev           # local dev server
pnpm build         # dist/full/index.html and dist/lite/index.html
pnpm test          # unit and rule tests
pnpm e2e           # Playwright trust tests against both built files
```

Not affiliated with or endorsed by Microsoft. "Entra ID" is used descriptively only.

Licensed under the [MIT License](LICENSE).
