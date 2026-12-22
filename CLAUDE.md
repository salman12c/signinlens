# SignInLens: working rules

Two repositories: this one (all source) and `signinlens-lite`, checked out next to it (workflow and
README only; it rebuilds this repository's release tags byte for byte).

## Always

- Never commit real sign-in data. Only header files and generated synthetic fixtures belong here.
- Findings describe what the logs show. They never recommend an action and never say "malicious"
  or "compromised".
- The page makes no network request, stores nothing and has no outbound links.
- Commits and release notes are short. No co-author lines.

## Every new version, without being asked

1. Search both repositories for every place a version number or hash is written: the Verify page,
   README.md, SECURITY.md, docs, package.json, everything. `pnpm versions` lists them.
2. Show the full list, then make every one match the version being pushed. Leave old release notes
   and dependency versions alone.
3. Hashes come from the actual build or its generators (`pnpm data:sources`, `SHA256SUMS` from the
   release workflow). Never type one by hand.
4. Run every test, and `pnpm check:size` and `pnpm check:links`, before pushing.
5. After the release, run the verify commands from both READMEs against the live sites and confirm
   that the hashes match. Report the result.
