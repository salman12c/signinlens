# Correlation

How SignInLens groups sign-ins before rules run. Code: `src/core/correlate/`.

## Load order

Files are processed in a fixed order, whatever order they were dropped in:

1. interactive sign-ins
2. interactive AuthDetails
3. non-interactive AuthDetails
4. non-interactive sign-ins

When non-interactive rows stream past, the interactive sessions and tokens they may belong to
are already known, and their AuthDetails are ready to attach.

## Interactive sessions

Interactive sign-ins are kept in full (an export rarely has more than tens of thousands) and
grouped:

| Key                                   | When               |
| ------------------------------------- | ------------------ |
| Session ID                            | the export has one |
| Correlation ID                        | no Session ID      |
| user + IP, gaps of at most 30 minutes | neither            |

Failed sign-ins often have no Session ID. Patterns that span several attempts (MFA fatigue,
password spray) are therefore read from the user's timeline, not from one session.

## Non-interactive activity

Non-interactive exports can run to hundreds of thousands of rows, mostly token refreshes. They
are never kept as rows. Each one is folded into a summary keyed, in order, by:

1. its Session ID;
2. a token identifier also seen on an interactive sign-in;
3. otherwise, the user alone.

Inside a summary, activity is split by network (IP + ASN). Each network keeps counts, apps,
resources, tooling user agents, how often MFA was satisfied by a claim, unmanaged-device rows,
up to 5 device IDs, and three evidence rows: the first two seen and the latest.

Limits keep memory bounded whatever the file size (`LIMITS` in `aggregator.ts`): 64 networks per
summary (more are counted, not kept), 25 distinct apps per network, 250,000 keyed summaries
(later rows fold into the user's summary). With 500,000 rows, 47 MB stays in memory after
garbage collection, and correlation adds about 6% to load time (`pnpm stress`).

Non-interactive AuthDetails rows are kept only as bit flags (for example "Previously satisfied")
keyed by a hash of the Request ID, and are released as soon as their sign-in arrives.

## Joining and divergence

A summary keyed by Session ID or token is attached to the interactive session with that ID or
token. For each of its networks, SignInLens records whether the ASN, country or IP differs from
every network the interactive sign-ins used. A different ASN or country is what token-replay
rules look for: the same session, continued from somewhere else.

Summaries whose Session ID matches no interactive sign-in in the export are kept as **orphans**.
That is common when the interactive export covers a shorter period. Rules treat them with lower
confidence and say why.

## Baselines

For each user, successful interactive sign-ins give what is normal within this dataset:
countries, ASNs, device IDs, operating systems and apps (each with when it was first seen),
network classes, and sign-ins per UTC hour. Baselines cover only the loaded files. Findings
that depend on them say "new within the loaded data", never "new for this user".
