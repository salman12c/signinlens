# Entra admin center CSV export format

What SignInLens expects, based on real exports downloaded from the Entra admin center
(**Monitoring & health → Sign-in logs → Download → CSV**) in December 2026. The header files are
in [`fixtures/headers/`](../fixtures/headers/). Invented example rows in the same format are in
[`fixtures/shapes/`](../fixtures/shapes/).

## Files in one download

| File name pattern                                   | Kind                            | Used by SignInLens v1                    |
| --------------------------------------------------- | ------------------------------- | ---------------------------------------- |
| `InteractiveSignIns_<from>_<to>.csv`                | User sign-ins (interactive)     | Slot 1 (required)                        |
| `InteractiveSignIns_AuthDetails_<from>_<to>.csv`    | Per-step authentication details | Optional companion, joined on Request ID |
| `NonInteractiveSignIns_<from>_<to>.csv`             | User sign-ins (non-interactive) | Slot 2 (optional)                        |
| `NonInteractiveSignIns_AuthDetails_<from>_<to>.csv` | Per-step authentication details | Optional companion                       |
| `ApplicationSignIns_<from>_<to>.csv`                | Service principal sign-ins      | Out of scope: recognised and refused     |
| `MSISignIns_<from>_<to>.csv`                        | Managed identity sign-ins       | Out of scope: recognised and refused     |

## File-level facts

- UTF-8 **with a BOM**, LF line endings, comma-separated, RFC 4180 quoting.
- **Interactive and non-interactive exports have byte-identical headers** (57 columns). The app
  can't tell them apart from content, so it uses the slot the file was dropped in and warns when
  the file name suggests the other slot.
- Header quirks the parser must tolerate (all present in the real export):
  - trailing spaces: `"Application ID "`, `"Resource ID "`
  - a double space: `"Autonomous system  number"`
  - a **duplicated column**: `"Incoming token type"` appears twice (positions 10 and 50, 1-based).
    The first copy uses lowercase values (`none`), the second title case (`None`). Columns are
    mapped by position, so neither copy is lost: the first is `incomingTokenType`, the second
    `incomingTokenTypeAlt`.
- Service principal and managed identity exports share a different, 22-column header.

## Value formats

Values marked _observed_ appeared in the real sample. Values marked _expected_ come from
Microsoft's documentation of the same fields and were not yet seen in a sample; the parser
accepts them, and tests use them, but they should be confirmed as real exports turn up.

| Field                                         | Format                                                                                                                             |
| --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Date (UTC), Date                              | ISO 8601, second precision, `Z` suffix: `2026-12-20T01:45:22Z` (observed)                                                          |
| Status                                        | `Success`, `Interrupted` (observed); `Failure` (expected)                                                                          |
| Sign-in error code                            | Integer such as `50055` (observed); **blank on success** (observed), not `0`                                                       |
| Failure reason                                | Free text. **Successful sign-ins show `Other.`** (observed), which means nothing                                                   |
| Booleans                                      | Lowercase `true` / `false` (observed): Compliant, Managed, Flagged for review, Through Global Secure Access, AuthDetails Succeeded |
| User type                                     | `member` (observed); `guest` (expected)                                                                                            |
| Authentication requirement                    | `Single-factor authentication`, `Multifactor authentication` (observed)                                                            |
| Multifactor authentication result             | Free text, e.g. `MFA requirement skipped during registration` (observed). Can contain long sentences with URLs                     |
| Conditional Access                            | `Not Applied` (observed); `Success`, `Failure` (expected)                                                                          |
| Location                                      | `City, State/Region, CC` with an ISO 3166-1 alpha-2 country code (observed)                                                        |
| Autonomous system number                      | Bare integer, no `AS` prefix (observed)                                                                                            |
| IP address                                    | IPv4 or IPv6 text (IPv6 observed)                                                                                                  |
| Browser                                       | Entra's parsed name: `Edge 159.0.0`, `Rich Client 4.90.0.0` (observed)                                                             |
| Operating System                              | `Windows10`, `Windows`, `Linux` (observed)                                                                                         |
| Client app                                    | `Browser` (observed); legacy protocol names (expected)                                                                             |
| Enum-like token columns                       | `none` when unused (observed), e.g. Authentication Protocol, Original transfer method, Cross tenant access type                    |
| Token Protection - Sign In Session StatusCode | Integer, e.g. `1002` (observed)                                                                                                    |
| Unique token identifier                       | Base64url string, e.g. 22 characters (observed)                                                                                    |
| Latency                                       | Integer milliseconds (observed)                                                                                                    |
| User agent, Sign-in identifier                | Often **blank on non-interactive** rows (observed)                                                                                 |
| AuthDetails Authentication method             | `Previously satisfied` (observed) means MFA was satisfied by a claim already in the token                                          |

## Values used in synthetic data but not yet seen in a real export

The fixture generator uses these strings from Microsoft's documentation of the same fields.
Replace any that turn out to differ once a real export shows them:

- Client app: `Mobile Apps and Desktop clients`, `IMAP4`
- Join Type: `Microsoft Entra joined`
- Multifactor authentication result: `MFA successfully completed`, `MFA requirement satisfied by claim in the token`, `MFA denied; user declined the authentication`, `MFA denied; user did not respond to mobile app notification`
- Failure reasons for 50126 and 500121, and AuthDetails result details for password steps
- Authentication Protocol `deviceCode` / `ropc`, Original transfer method `deviceCodeFlow`

## Adding a column alias

When Microsoft renames a column:

1. Add the new header line as a header-only file in `fixtures/headers/` (header row only, no data).
2. Add the exact header text to the field's alias list in
   [`src/core/schema/columns.ts`](../src/core/schema/columns.ts). Case, spaces and punctuation
   don't matter.
3. If it is a new field, add it to [`src/core/schema/fields.ts`](../src/core/schema/fields.ts)
   with a short, factual description (it becomes the field's tooltip).
4. Run `pnpm test`. The header tests check that every column in every header file is mapped.
