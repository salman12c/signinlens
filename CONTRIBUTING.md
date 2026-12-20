# Contributing

Thanks for helping. A few rules keep SignInLens trustworthy; please read them before opening a
pull request.

## Ground rules

1. **Never commit real sign-in data.** Only header files (`fixtures/headers/`) and generated
   synthetic fixtures (`fixtures/synthetic/`) belong in the repository. A pre-commit hook and CI
   (`pnpm check:fixtures`) reject any other CSV under `fixtures/`. To test with your own exports,
   keep them outside the repo and point `SIL_SAMPLES_DIR` at them.
2. **No network, no storage, no remote code.** Don't add `fetch`, analytics, web fonts, CDNs,
   `localStorage` and the like. The CSP and the end-to-end tests will fail if you do.
3. **No `{@html}` or `innerHTML` with data.** CSV values are attacker-controlled text.
4. **Don't invent facts.** Column names, ASNs, error code meanings and dataset licences must be
   verified against a source and cited. Curated ASNs are re-checked against RIPEstat
   (`pnpm data:verify`).
5. **Careful wording.** Findings say activity is "consistent with" a pattern. Never "compromised"
   or "malicious".
6. **Describe, never advise.** Findings, narratives and error notes say what the logs show and
   what could explain it. They never tell the reader what to do (revoke, reset, ask the user,
   check something): every environment is different, so that is the analyst's call.
   `src/core/explain/no-advice.test.ts` enforces this.
7. **No LLM anywhere** in the product. Explanations are deterministic templates.
8. **New datasets need a licence that allows redistribution** in an open-source web app. Record it
   in `scripts/data/` so it appears in [DATA_SOURCES.md](DATA_SOURCES.md). Anything without one
   belongs in the user-built range pack instead.

## Setup

```sh
pnpm install
pnpm data:pull      # fetch the pinned datasets (checked by SHA-256)
pnpm dev            # dev server
```

## Checks (all run in CI)

```sh
pnpm lint
pnpm typecheck
pnpm test           # unit, rule and golden tests
pnpm build          # dist/full/index.html and dist/lite/index.html
pnpm check:size     # size budgets; lite must contain no IP datasets
pnpm e2e            # Playwright: zero egress, CSP, no storage, both editions, http and file
pnpm check:fixtures
```

## Adding or changing a rule

- Declarative rules live in `rules/SIL-0NN.yaml`; code rules in `src/core/rules/code/`.
- Declare every column the rule needs (`requires` / `requiresAny`) so it is switched off, with a
  reason, when an export lacks them.
- Add a scenario to the fixture generator (`scripts/generate-fixtures.ts`) where the rule must
  fire and one where it must stay silent, then run `pnpm golden` and review the diff in
  `fixtures/golden/`.
- Regenerate the rules reference with `pnpm rules:docs`.
- Scoring is documented in [docs/scoring.md](docs/scoring.md).

## Commits and releases

- Small, focused pull requests with a clear description.
- Releases are cut by the maintainer by pushing a `v*` tag; the release workflow builds, attests
  and deploys. The lite edition is rebuilt from that tag by
  [salman12c/signinlens-lite](https://github.com/salman12c/signinlens-lite).

By contributing you agree your contribution is licensed under the [MIT License](LICENSE).
