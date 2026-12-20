# SignInLens report

Generated 2026-12-20 00:00 UTC by SignInLens 0.0.0 (full edition, commit 000000000000), offline in the browser.

> **Redacted.** Users, IP addresses, devices, tenants and session IDs are replaced with pseudonyms (user-01, ip-07…). The same pseudonym means the same value throughout this report.

## What was analysed

- Time covered: 2026-11-02 07:04 UTC to 2026-11-06 20:06 UTC
- Interactive sign-ins: 334
- Background (non-interactive) token requests: 396
- Users: 60

## Findings

| Severity | Findings |
|---|---:|
| High | 15 |
| Medium | 8 |
| Low | 6 |
| Info | 36 |

### 1. High 100: SIL-016 Token replay indicator

**User:** user-12 · **When:** 2026-11-03 08:23 UTC to 2026-11-03 11:58 UTC · **Confidence:** high

user-12: session signed in on BT (residential broadband), then used from M247 (VPN provider).

user-12 signed in interactively at 3 Nov 2026 08:23 UTC from BT (residential broadband) in London, GB. The same session then made 5 requests from M247 (VPN provider) in Amsterdam, NL (IP ip-89), 3 Nov 2026 10:14 to 11:58 UTC. That is a different network and country, in a country this user has not signed in from before in the loaded data. MFA for all of those requests was satisfied by a claim already in the token, not performed again. None of them came from a managed or compliant device. This is consistent with a token copied from the user's device and replayed elsewhere. It is also what a laptop moving onto a VPN looks like, so ask the user first. If it was not them, revoke the user's sessions and refresh tokens and review activity from the other network.

**Why this score**

| | Points |
|---|---:|
| Base (medium) | 50 |
| Hosting, VPN or cloud network | +15 |
| Country new for this user within the loaded data | +15 |
| MFA satisfied by a claim in the token, not performed | +10 |
| Device not managed or compliant | +10 |
| **Score (0–100)** | **100** |

**Evidence**

| | |
|---|---|
| Session ID | session-31 |
| Interactive sign-in | 3 Nov 2026 08:23 UTC, BT (residential broadband) in London, GB |
| Different network | M247 (VPN provider), Amsterdam, NL, IP ip-89: 5 requests, 3 Nov 2026 10:14 to 11:58 UTC, MFA by claim on 5, 5 from an unmanaged device |

**Could also be**

- A laptop that moves from home to the office, or onto a corporate VPN, during a session.
- Phones switching between Wi-Fi and a mobile network.

**Investigate (Microsoft Sentinel)**

```kql
// SIL-016 Token replay indicator
// Generated offline by SignInLens. Review before running.
// Redacted: replace each <user-NN>, <ip-NN>, <session-NN>, <id-NN> with the real value first.
let start = datetime(2026-11-03T07:23:36Z);
let end = datetime(2026-11-03T12:58:40Z);
let users = dynamic(["<user-12>"]);
let ips = dynamic(["<ip-31>", "<ip-89>"]);
let sessions = dynamic(["<session-31>"]);
let correlations = dynamic(["<id-91>"]);
union withsource=Table SigninLogs, AADNonInteractiveUserSignInLogs
| where TimeGenerated between (start .. end)
| where UserPrincipalName in~ (users)
    or IPAddress in (ips)
    or SessionId in~ (sessions)
    or CorrelationId in~ (correlations)
| project TimeGenerated, Table, UserPrincipalName, IPAddress, AutonomousSystemNumber, Location, AppDisplayName, ResourceDisplayName, ClientAppUsed, UserAgent, ResultType, ResultDescription, AuthenticationRequirement, ConditionalAccessStatus, SessionId, CorrelationId, UniqueTokenIdentifier
| order by TimeGenerated asc
```

**References**

- [Token theft playbook (Microsoft)](https://learn.microsoft.com/en-us/security/zero-trust/security-operations-playbook-token-theft)
- [MITRE ATT&CK T1550.001: Application Access Token](https://attack.mitre.org/techniques/T1550/001/)
- [Continuous access evaluation in Microsoft Entra](https://learn.microsoft.com/en-us/entra/identity/conditional-access/concept-continuous-access-evaluation)

### 2. High 90: SIL-006 Conditional Access not applied to a sensitive app

**User:** user-09 · **When:** 2026-11-04 03:12 UTC · **Confidence:** medium

user-09 signed in to Azure CLI with no Conditional Access policy applied.

user-09 signed in to Azure CLI, an administrative tool, at 4 Nov 2026 03:12 UTC (1 sign-in) and the export shows Conditional Access as "Not Applied". The export doesn't include per-policy Conditional Access detail, so we can't say which policies were checked or why none applied. Review the policies that should cover Azure CLI.

**Why this score**

| | Points |
|---|---:|
| Base (medium) | 50 |
| Device not managed or compliant | +10 |
| Hosting, VPN or cloud network | +15 |
| Country new for this user within the loaded data | +15 |
| **Score (0–100)** | **90** |

**Evidence**

| | |
|---|---|
| Sign-ins | 1 (1 success) |
| Time | 4 Nov 2026 03:12 UTC |
| Network | Datacamp (CDN77), VPN provider |
| Conditional Access | Not Applied |
| Authentication requirement | Single-factor authentication |

**Could also be**

- Policies scoped to other apps on purpose.
- Report-only policies, which do not show as applied.

**Investigate (Microsoft Sentinel)**

```kql
// SIL-006 Conditional Access not applied to a sensitive app
// Generated offline by SignInLens. Review before running.
// Redacted: replace each <user-NN>, <ip-NN>, <session-NN>, <id-NN> with the real value first.
let start = datetime(2026-11-04T02:12:41Z);
let end = datetime(2026-11-04T04:12:41Z);
let users = dynamic(["<user-09>"]);
let ips = dynamic(["<ip-42>"]);
let sessions = dynamic(["<session-43>"]);
let correlations = dynamic(["<id-769>"]);
union withsource=Table SigninLogs, AADNonInteractiveUserSignInLogs
| where TimeGenerated between (start .. end)
| where UserPrincipalName in~ (users)
    or IPAddress in (ips)
    or SessionId in~ (sessions)
    or CorrelationId in~ (correlations)
| project TimeGenerated, Table, UserPrincipalName, IPAddress, AutonomousSystemNumber, Location, AppDisplayName, ResourceDisplayName, ClientAppUsed, UserAgent, ResultType, ResultDescription, AuthenticationRequirement, ConditionalAccessStatus, SessionId, CorrelationId, UniqueTokenIdentifier
| order by TimeGenerated asc
```

**References**

- [Conditional Access policy insights: monitoring and evaluation](https://learn.microsoft.com/en-us/entra/identity/conditional-access/concept-conditional-access-report-only)
- [Require MFA for Azure management with Conditional Access](https://learn.microsoft.com/en-us/entra/identity/conditional-access/policy-old-require-mfa-azure-mgmt)

### 3. High 90: SIL-003 Device code flow

**User:** user-10 · **When:** 2026-11-04 14:20 UTC · **Confidence:** high

user-10 signed in with device code flow from DigitalOcean (hosting provider).

user-10 completed 1 sign-in using the device code flow at 4 Nov 2026 14:20 UTC, to Microsoft Office (desktop and mobile apps), from DigitalOcean (hosting provider): 1 success. In device code phishing, the person enters a code that someone else requested, and that party receives the tokens. Confirm with the user that they started this sign-in on a device without a browser; if they did not, treat the tokens as exposed.

**Why this score**

| | Points |
|---|---:|
| Base (medium) | 50 |
| Device not managed or compliant | +10 |
| Hosting, VPN or cloud network | +15 |
| Country new for this user within the loaded data | +15 |
| **Score (0–100)** | **90** |

**Evidence**

| | |
|---|---|
| Sign-ins | 1 (1 success) |
| Time | 4 Nov 2026 14:20 UTC |
| Network | DigitalOcean (hosting provider) |
| Authentication Protocol | deviceCode |
| Original transfer method | deviceCodeFlow |
| Client app | Mobile Apps and Desktop clients |
| Managed | false |
| Compliant | false |

**Could also be**

- Signing in on TVs, conference room devices, IoT devices or command-line tools that have no browser.

**Investigate (Microsoft Sentinel)**

```kql
// SIL-003 Device code flow
// Generated offline by SignInLens. Review before running.
// Redacted: replace each <user-NN>, <ip-NN>, <session-NN>, <id-NN> with the real value first.
let start = datetime(2026-11-04T13:20:56Z);
let end = datetime(2026-11-04T15:20:56Z);
let users = dynamic(["<user-10>"]);
let ips = dynamic(["<ip-56>"]);
let sessions = dynamic(["<session-62>"]);
let correlations = dynamic(["<id-826>"]);
union withsource=Table SigninLogs, AADNonInteractiveUserSignInLogs
| where TimeGenerated between (start .. end)
| where UserPrincipalName in~ (users)
    or IPAddress in (ips)
    or SessionId in~ (sessions)
    or CorrelationId in~ (correlations)
| project TimeGenerated, Table, UserPrincipalName, IPAddress, AutonomousSystemNumber, Location, AppDisplayName, ResourceDisplayName, ClientAppUsed, UserAgent, ResultType, ResultDescription, AuthenticationRequirement, ConditionalAccessStatus, SessionId, CorrelationId, UniqueTokenIdentifier
| order by TimeGenerated asc
```

**References**

- [Authentication flows as a condition in Conditional Access policy](https://learn.microsoft.com/en-us/entra/identity/conditional-access/concept-authentication-flows)
- [MITRE ATT&CK T1566.002: Spearphishing Link](https://attack.mitre.org/techniques/T1566/002/)
- [MITRE ATT&CK T1528: Steal Application Access Token](https://attack.mitre.org/techniques/T1528/)

### 4. High 90: SIL-010 MFA fatigue

**User:** user-08 · **When:** 2026-11-05 23:40 UTC to 2026-11-06 00:06 UTC · **Confidence:** medium

user-08: 8 MFA denials or timeouts in 21 minutes, then an approval at 00:06 UTC.

From 5 Nov 2026 23:40 UTC to 6 Nov 2026 00:01 UTC, user-08 declined or ignored 8 MFA prompts (Mobile app notification) for sign-ins from OVHcloud (hosting provider). At 00:06 UTC a prompt was approved and the sign-in succeeded. Repeated prompts followed by an approval are consistent with MFA fatigue: someone with the password keeps triggering prompts until the user gives in. Ask the user whether they approved that prompt on purpose.

**Why this score**

| | Points |
|---|---:|
| Base (low) | 30 |
| Followed by a successful sign-in | +20 |
| Hosting, VPN or cloud network | +15 |
| Country new for this user within the loaded data | +15 |
| Device not managed or compliant | +10 |
| **Score (0–100)** | **90** |

**Evidence**

| | |
|---|---|
| Denials or timeouts | 8 |
| Time | 5 Nov 2026 23:40 UTC to 6 Nov 2026 00:01 UTC |
| Approved afterwards | 6 Nov 2026 00:06 UTC |
| Network | OVHcloud (hosting provider), Paris, FR |

**Could also be**

- A user fumbling with a new phone or authenticator app.
- Push notifications arriving late on a poor connection.

**Investigate (Microsoft Sentinel)**

```kql
// SIL-010 MFA fatigue
// Generated offline by SignInLens. Review before running.
// Redacted: replace each <user-NN>, <ip-NN>, <session-NN>, <id-NN> with the real value first.
let start = datetime(2026-11-05T22:40:00Z);
let end = datetime(2026-11-06T01:06:00Z);
let users = dynamic(["<user-08>"]);
let ips = dynamic(["<ip-76>"]);
let sessions = dynamic(["<session-91>"]);
let correlations = dynamic(["<id-913>", "<id-916>", "<id-919>", "<id-922>", "<id-925>", "<id-928>", "<id-931>", "<id-934>", "<id-937>"]);
union withsource=Table SigninLogs, AADNonInteractiveUserSignInLogs
| where TimeGenerated between (start .. end)
| where UserPrincipalName in~ (users)
    or IPAddress in (ips)
    or SessionId in~ (sessions)
    or CorrelationId in~ (correlations)
| project TimeGenerated, Table, UserPrincipalName, IPAddress, AutonomousSystemNumber, Location, AppDisplayName, ResourceDisplayName, ClientAppUsed, UserAgent, ResultType, ResultDescription, AuthenticationRequirement, ConditionalAccessStatus, SessionId, CorrelationId, UniqueTokenIdentifier
| order by TimeGenerated asc
```

**References**

- [How number matching works in MFA push notifications](https://learn.microsoft.com/en-us/entra/identity/authentication/how-to-mfa-number-match)
- [MITRE ATT&CK T1621: Multi-Factor Authentication Request Generation](https://attack.mitre.org/techniques/T1621/)

### 5. High 85: SIL-009 Password spray pattern

**User:** 60 users · **When:** 2026-11-04 02:32 UTC to 2026-11-04 03:12 UTC · **Confidence:** high

214 wrong-password failures (50126) against 60 users from Datacamp (CDN77), VPN provider, then 1 success.

This IP (ip-42) made 214 failed sign-ins with error 50126 (wrong username or password) against 60 different users from 4 Nov 2026 02:32 to 03:11 UTC, with 60 users inside 11 minutes at the peak, targeting Azure CLI. Few attempts per user across many users is consistent with a password spray. One attempt then succeeded from the same place: user-09 at 03:12 UTC. Treat that account as a priority: reset the password, revoke sessions and review what happened next.

**Why this score**

| | Points |
|---|---:|
| Base (medium) | 50 |
| Followed by a successful sign-in | +20 |
| Hosting, VPN or cloud network | +15 |
| **Score (0–100)** | **85** |

**Evidence**

| | |
|---|---|
| Source | Datacamp (CDN77), VPN provider, IP ip-42 |
| Failures (50126) | 214 |
| Users targeted | 60 |
| Peak | 60 users within 11 minutes |
| Time | 4 Nov 2026 02:32 to 03:11 UTC |
| Successes afterwards | user-09 at 03:12 UTC |

**Could also be**

- A shared egress address (corporate proxy, school) where many users mistype passwords after a password change.
- An application with a stale stored password retrying for several service accounts.

**Investigate (Microsoft Sentinel)**

```kql
// SIL-009 Password spray pattern
// Generated offline by SignInLens. Review before running.
// Redacted: replace each <user-NN>, <ip-NN>, <session-NN>, <id-NN> with the real value first.
let start = datetime(2026-11-04T01:32:03Z);
let end = datetime(2026-11-04T04:12:41Z);
let users = dynamic(["<user-17>", "<user-29>", "<user-41>", "<user-53>", "<user-18>", "<user-30>", "<user-42>", "<user-54>", "<user-13>", "<user-19>", "<user-31>", "<user-43>", "<user-55>", "<user-15>", "<user-16>", "<user-20>", "<user-32>", "<user-44>", "<user-56>", "<user-21>", "<user-33>", "<user-45>", "<user-57>", "<user-11>", "<user-22>", "<user-34>", "<user-46>", "<user-58>", "<user-05>", "<user-23>", "<user-35>", "<user-47>", "<user-59>", "<user-06>", "<user-24>", "<user-36>", "<user-48>", "<user-60>", "<user-25>", "<user-37>", "<user-49>", "<user-09>", "<user-26>", "<user-38>", "<user-50>", "<user-02>", "<user-27>", "<user-39>", "<user-51>", "<user-04>"]);
let ips = dynamic(["<ip-42>"]);
let sessions = dynamic(["<session-43>"]);
let correlations = dynamic(["<id-127>", "<id-130>", "<id-133>", "<id-136>", "<id-139>", "<id-142>", "<id-145>", "<id-148>", "<id-151>", "<id-154>", "<id-157>", "<id-160>", "<id-163>", "<id-166>", "<id-169>", "<id-172>", "<id-175>", "<id-178>", "<id-181>", "<id-184>", "<id-187>", "<id-190>", "<id-193>", "<id-196>", "<id-199>", "<id-202>", "<id-205>", "<id-208>", "<id-211>", "<id-214>", "<id-217>", "<id-220>", "<id-223>", "<id-226>", "<id-229>", "<id-232>", "<id-235>", "<id-238>", "<id-241>", "<id-244>", "<id-247>", "<id-250>", "<id-253>", "<id-256>", "<id-259>", "<id-262>", "<id-265>", "<id-268>", "<id-271>", "<id-274>"]);
union withsource=Table SigninLogs, AADNonInteractiveUserSignInLogs
| where TimeGenerated between (start .. end)
| where UserPrincipalName in~ (users)
    or IPAddress in (ips)
    or SessionId in~ (sessions)
    or CorrelationId in~ (correlations)
| project TimeGenerated, Table, UserPrincipalName, IPAddress, AutonomousSystemNumber, Location, AppDisplayName, ResourceDisplayName, ClientAppUsed, UserAgent, ResultType, ResultDescription, AuthenticationRequirement, ConditionalAccessStatus, SessionId, CorrelationId, UniqueTokenIdentifier
| order by TimeGenerated asc
```

**References**

- [Password spray investigation (Microsoft playbook)](https://learn.microsoft.com/en-us/security/zero-trust/security-operations-playbook-password-spray)
- [Prevent attacks using smart lockout](https://learn.microsoft.com/en-us/entra/identity/authentication/howto-password-smart-lockout)
- [MITRE ATT&CK T1110.003: Password Spraying](https://attack.mitre.org/techniques/T1110/003/)

### 6. High 80: SIL-018 Session continued from a new network long after sign-in

**User:** user-12 · **When:** 2026-11-03 08:23 UTC to 2026-11-03 11:58 UTC · **Confidence:** medium

user-12: session kept going from M247 (VPN provider) 1 hour 50 minutes after the last interactive sign-in.

The last interactive sign-in in this session was at 3 Nov 2026 08:23 UTC from BT (residential broadband) in London, GB. 1 hour 50 minutes later, non-interactive activity started from M247 (VPN provider) in Amsterdam, NL, a network the interactive sign-ins never used, and continued until 3 Nov 2026 11:58 UTC. Refresh tokens keep a session alive without the user, so activity that starts later from somewhere new is consistent with a token used away from the original device. A laptop resumed on another network looks similar; check the device details.

**Why this score**

| | Points |
|---|---:|
| Base (low) | 30 |
| Hosting, VPN or cloud network | +15 |
| Country new for this user within the loaded data | +15 |
| MFA satisfied by a claim in the token, not performed | +10 |
| Device not managed or compliant | +10 |
| **Score (0–100)** | **80** |

**Evidence**

| | |
|---|---|
| Session ID | session-31 |
| Interactive sign-in | 3 Nov 2026 08:23 UTC, BT (residential broadband) in London, GB |
| Different network | M247 (VPN provider), Amsterdam, NL, IP ip-89: 5 requests, 3 Nov 2026 10:14 to 11:58 UTC, MFA by claim on 5, 5 from an unmanaged device |

**Could also be**

- Laptops resumed from sleep on a different network.
- Long-running desktop apps refreshing tokens after the user moves.

**Investigate (Microsoft Sentinel)**

```kql
// SIL-018 Session continued from a new network long after sign-in
// Generated offline by SignInLens. Review before running.
// Redacted: replace each <user-NN>, <ip-NN>, <session-NN>, <id-NN> with the real value first.
let start = datetime(2026-11-03T07:23:36Z);
let end = datetime(2026-11-03T12:58:40Z);
let users = dynamic(["<user-12>"]);
let ips = dynamic(["<ip-31>", "<ip-89>"]);
let sessions = dynamic(["<session-31>"]);
let correlations = dynamic(["<id-91>"]);
union withsource=Table SigninLogs, AADNonInteractiveUserSignInLogs
| where TimeGenerated between (start .. end)
| where UserPrincipalName in~ (users)
    or IPAddress in (ips)
    or SessionId in~ (sessions)
    or CorrelationId in~ (correlations)
| project TimeGenerated, Table, UserPrincipalName, IPAddress, AutonomousSystemNumber, Location, AppDisplayName, ResourceDisplayName, ClientAppUsed, UserAgent, ResultType, ResultDescription, AuthenticationRequirement, ConditionalAccessStatus, SessionId, CorrelationId, UniqueTokenIdentifier
| order by TimeGenerated asc
```

**References**

- [Configure adaptive session lifetime policies](https://learn.microsoft.com/en-us/entra/identity/conditional-access/howto-conditional-access-session-lifetime)
- [Continuous access evaluation in Microsoft Entra](https://learn.microsoft.com/en-us/entra/identity/conditional-access/concept-continuous-access-evaluation)
- [MITRE ATT&CK T1550.001: Application Access Token](https://attack.mitre.org/techniques/T1550/001/)

### 7. High 80: SIL-004 Single-factor sign-in succeeded

**User:** user-09 · **When:** 2026-11-04 03:12 UTC · **Confidence:** high

user-09 signed in to Azure CLI with a single factor from Datacamp (CDN77), VPN provider.

user-09 signed in to Azure CLI at 4 Nov 2026 03:12 UTC with only one factor required (1 sign-in). Anyone with the password could have done the same. The export doesn't include per-policy Conditional Access detail, so we can't tell which policy, if any, chose not to require MFA. Check why MFA was not required here, especially for administrative tools.

**Why this score**

| | Points |
|---|---:|
| Base (low) | 30 |
| Administrative or scripting app | +10 |
| Device not managed or compliant | +10 |
| Hosting, VPN or cloud network | +15 |
| Country new for this user within the loaded data | +15 |
| **Score (0–100)** | **80** |

**Evidence**

| | |
|---|---|
| Sign-ins | 1 (1 success) |
| Time | 4 Nov 2026 03:12 UTC |
| Network | Datacamp (CDN77), VPN provider |
| Authentication requirement | Single-factor authentication |
| Multifactor authentication result | (blank) |
| Conditional Access | Not Applied |

**Could also be**

- Sign-ins from trusted named locations where your policies deliberately do not require MFA.
- Accounts excluded from MFA on purpose (break-glass accounts should be documented).

**Investigate (Microsoft Sentinel)**

```kql
// SIL-004 Single-factor sign-in succeeded
// Generated offline by SignInLens. Review before running.
// Redacted: replace each <user-NN>, <ip-NN>, <session-NN>, <id-NN> with the real value first.
let start = datetime(2026-11-04T02:12:41Z);
let end = datetime(2026-11-04T04:12:41Z);
let users = dynamic(["<user-09>"]);
let ips = dynamic(["<ip-42>"]);
let sessions = dynamic(["<session-43>"]);
let correlations = dynamic(["<id-769>"]);
union withsource=Table SigninLogs, AADNonInteractiveUserSignInLogs
| where TimeGenerated between (start .. end)
| where UserPrincipalName in~ (users)
    or IPAddress in (ips)
    or SessionId in~ (sessions)
    or CorrelationId in~ (correlations)
| project TimeGenerated, Table, UserPrincipalName, IPAddress, AutonomousSystemNumber, Location, AppDisplayName, ResourceDisplayName, ClientAppUsed, UserAgent, ResultType, ResultDescription, AuthenticationRequirement, ConditionalAccessStatus, SessionId, CorrelationId, UniqueTokenIdentifier
| order by TimeGenerated asc
```

**References**

- [Require MFA for all users with Conditional Access](https://learn.microsoft.com/en-us/entra/identity/conditional-access/policy-all-users-mfa-strength)
- [Require MFA for Azure management with Conditional Access](https://learn.microsoft.com/en-us/entra/identity/conditional-access/policy-old-require-mfa-azure-mgmt)

### 8. High 80: SIL-012 Scripted or tooling user agent

**User:** user-09 · **When:** 2026-11-04 03:12 UTC · **Confidence:** high

user-09 signed in with Python requests from Datacamp (CDN77), VPN provider.

user-09 signed in to Azure CLI at 4 Nov 2026 03:12 UTC with the user agent of Python requests, which is a script or tool rather than a person's browser (1 sign-in). This is consistent with automation or an administrator's script, and also with someone replaying stolen credentials from a tool. Confirm who runs this and from where.

**Why this score**

| | Points |
|---|---:|
| Base (low) | 30 |
| Administrative or scripting app | +10 |
| Device not managed or compliant | +10 |
| Hosting, VPN or cloud network | +15 |
| Country new for this user within the loaded data | +15 |
| **Score (0–100)** | **80** |

**Evidence**

| | |
|---|---|
| Sign-ins | 1 (1 success) |
| Time | 4 Nov 2026 03:12 UTC |
| Network | Datacamp (CDN77), VPN provider |
| User agent | python-requests/2.32.3 |
| Client app | Mobile Apps and Desktop clients |
| Browser | Python Requests 2.32 |

**Could also be**

- Administrators and developers who script against Microsoft Graph or Azure.
- Automation running under a user account (better moved to a service principal).

**Investigate (Microsoft Sentinel)**

```kql
// SIL-012 Scripted or tooling user agent
// Generated offline by SignInLens. Review before running.
// Redacted: replace each <user-NN>, <ip-NN>, <session-NN>, <id-NN> with the real value first.
let start = datetime(2026-11-04T02:12:41Z);
let end = datetime(2026-11-04T04:12:41Z);
let users = dynamic(["<user-09>"]);
let ips = dynamic(["<ip-42>"]);
let sessions = dynamic(["<session-43>"]);
let correlations = dynamic(["<id-769>"]);
union withsource=Table SigninLogs, AADNonInteractiveUserSignInLogs
| where TimeGenerated between (start .. end)
| where UserPrincipalName in~ (users)
    or IPAddress in (ips)
    or SessionId in~ (sessions)
    or CorrelationId in~ (correlations)
| project TimeGenerated, Table, UserPrincipalName, IPAddress, AutonomousSystemNumber, Location, AppDisplayName, ResourceDisplayName, ClientAppUsed, UserAgent, ResultType, ResultDescription, AuthenticationRequirement, ConditionalAccessStatus, SessionId, CorrelationId, UniqueTokenIdentifier
| order by TimeGenerated asc
```

**References**

- [MITRE ATT&CK T1059: Command and Scripting Interpreter](https://attack.mitre.org/techniques/T1059/)
- [MITRE ATT&CK T1078.004: Cloud Accounts](https://attack.mitre.org/techniques/T1078/004/)

### 9. High 80: SIL-002 Legacy authentication

**User:** user-05 · **When:** 2026-11-06 06:10 UTC to 2026-11-06 06:50 UTC · **Confidence:** high

user-05: 3 sign-ins with legacy authentication (IMAP4) from Hetzner (hosting provider).

user-05 used IMAP4 from 6 Nov 2026 06:10 to 06:50 UTC (40 minutes): 3 successes. Legacy protocols send the password itself and cannot ask for MFA, so a stolen or guessed password is enough. This is consistent with an old mail client or device, and also with password-based attacks. Check whether this account still needs legacy access; Microsoft recommends blocking it with Conditional Access.

**Why this score**

| | Points |
|---|---:|
| Base (medium) | 50 |
| Hosting, VPN or cloud network | +15 |
| Country new for this user within the loaded data | +15 |
| **Score (0–100)** | **80** |

**Evidence**

| | |
|---|---|
| Sign-ins | 3 (3 successes) |
| Time | 6 Nov 2026 06:10 to 06:50 UTC |
| Network | Hetzner (hosting provider) |
| Client app | IMAP4 |
| User agent | BAV2ROPC |
| Authentication Protocol | ropc |
| Authentication requirement | Single-factor authentication |

**Could also be**

- Old multifunction printers, scanners and line-of-business apps that send email with SMTP AUTH.
- Exchange ActiveSync on older mobile mail clients.

**Investigate (Microsoft Sentinel)**

```kql
// SIL-002 Legacy authentication
// Generated offline by SignInLens. Review before running.
// Redacted: replace each <user-NN>, <ip-NN>, <session-NN>, <id-NN> with the real value first.
let start = datetime(2026-11-06T05:10:58Z);
let end = datetime(2026-11-06T07:50:40Z);
let users = dynamic(["<user-05>"]);
let ips = dynamic(["<ip-77>"]);
let sessions = dynamic(["<session-92>", "<session-93>", "<session-94>"]);
let correlations = dynamic(["<id-940>", "<id-943>", "<id-946>"]);
union withsource=Table SigninLogs, AADNonInteractiveUserSignInLogs
| where TimeGenerated between (start .. end)
| where UserPrincipalName in~ (users)
    or IPAddress in (ips)
    or SessionId in~ (sessions)
    or CorrelationId in~ (correlations)
| project TimeGenerated, Table, UserPrincipalName, IPAddress, AutonomousSystemNumber, Location, AppDisplayName, ResourceDisplayName, ClientAppUsed, UserAgent, ResultType, ResultDescription, AuthenticationRequirement, ConditionalAccessStatus, SessionId, CorrelationId, UniqueTokenIdentifier
| order by TimeGenerated asc
```

**References**

- [Block legacy authentication with Conditional Access](https://learn.microsoft.com/en-us/entra/identity/conditional-access/policy-block-legacy-authentication)
- [signIn resource type (Microsoft Graph)](https://learn.microsoft.com/en-us/graph/api/resources/signin?view=graph-rest-1.0)
- [MITRE ATT&CK T1078.004: Cloud Accounts](https://attack.mitre.org/techniques/T1078/004/)

### 10. High 75: SIL-019 Tooling or unusual app inside a session

**User:** user-09 · **When:** 2026-11-04 03:21 UTC to 2026-11-04 03:39 UTC · **Confidence:** high

user-09: session tokens used with the user agent of Python requests.

user-09 signed in interactively at 4 Nov 2026 03:12 UTC from Datacamp (CDN77), VPN provider in Prague, CZ. Inside that session, non-interactive requests used the user agent of Python requests (3 requests with a script or tool user agent), from Datacamp (CDN77), VPN provider. People don't usually refresh tokens from scripts, so this is consistent with someone using the session's tokens from their own tooling. Administrators who script with their own account look similar; confirm with the user.

**Why this score**

| | Points |
|---|---:|
| Base (medium) | 50 |
| Hosting, VPN or cloud network | +15 |
| Device not managed or compliant | +10 |
| **Score (0–100)** | **75** |

**Evidence**

| | |
|---|---|
| Session ID | session-43 |
| Tooling user agents | Python requests |
| From | Datacamp (CDN77), VPN provider, Prague, CZ, IP ip-42 |

**Could also be**

- Administrators whose scripts reuse their own session.
- Microsoft apps that call administrative APIs in the background.

**Investigate (Microsoft Sentinel)**

```kql
// SIL-019 Tooling or unusual app inside a session
// Generated offline by SignInLens. Review before running.
// Redacted: replace each <user-NN>, <ip-NN>, <session-NN>, <id-NN> with the real value first.
let start = datetime(2026-11-04T02:21:41Z);
let end = datetime(2026-11-04T04:39:41Z);
let users = dynamic(["<user-09>"]);
let ips = dynamic(["<ip-42>"]);
let sessions = dynamic(["<session-43>"]);
let correlations = dynamic(["<id-769>"]);
union withsource=Table SigninLogs, AADNonInteractiveUserSignInLogs
| where TimeGenerated between (start .. end)
| where UserPrincipalName in~ (users)
    or IPAddress in (ips)
    or SessionId in~ (sessions)
    or CorrelationId in~ (correlations)
| project TimeGenerated, Table, UserPrincipalName, IPAddress, AutonomousSystemNumber, Location, AppDisplayName, ResourceDisplayName, ClientAppUsed, UserAgent, ResultType, ResultDescription, AuthenticationRequirement, ConditionalAccessStatus, SessionId, CorrelationId, UniqueTokenIdentifier
| order by TimeGenerated asc
```

**References**

- [Token theft playbook (Microsoft)](https://learn.microsoft.com/en-us/security/zero-trust/security-operations-playbook-token-theft)
- [MITRE ATT&CK T1528: Steal Application Access Token](https://attack.mitre.org/techniques/T1528/)
- [MITRE ATT&CK T1059: Command and Scripting Interpreter](https://attack.mitre.org/techniques/T1059/)

### 11. High 75: SIL-019 Tooling or unusual app inside a session

**User:** user-10 · **When:** 2026-11-04 14:35 UTC to 2026-11-04 15:35 UTC · **Confidence:** high

user-10: session tokens used with the user agent of Python requests.

user-10 signed in interactively at 4 Nov 2026 14:20 UTC from DigitalOcean (hosting provider) in Frankfurt am Main, DE. Inside that session, non-interactive requests used the user agent of Python requests (2 requests with a script or tool user agent), from DigitalOcean (hosting provider). People don't usually refresh tokens from scripts, so this is consistent with someone using the session's tokens from their own tooling. Administrators who script with their own account look similar; confirm with the user.

**Why this score**

| | Points |
|---|---:|
| Base (medium) | 50 |
| Hosting, VPN or cloud network | +15 |
| Device not managed or compliant | +10 |
| **Score (0–100)** | **75** |

**Evidence**

| | |
|---|---|
| Session ID | session-62 |
| Tooling user agents | Python requests |
| From | DigitalOcean (hosting provider), Frankfurt am Main, DE, IP ip-56 |

**Could also be**

- Administrators whose scripts reuse their own session.
- Microsoft apps that call administrative APIs in the background.

**Investigate (Microsoft Sentinel)**

```kql
// SIL-019 Tooling or unusual app inside a session
// Generated offline by SignInLens. Review before running.
// Redacted: replace each <user-NN>, <ip-NN>, <session-NN>, <id-NN> with the real value first.
let start = datetime(2026-11-04T13:35:56Z);
let end = datetime(2026-11-04T16:35:56Z);
let users = dynamic(["<user-10>"]);
let ips = dynamic(["<ip-56>"]);
let sessions = dynamic(["<session-62>"]);
let correlations = dynamic(["<id-826>"]);
union withsource=Table SigninLogs, AADNonInteractiveUserSignInLogs
| where TimeGenerated between (start .. end)
| where UserPrincipalName in~ (users)
    or IPAddress in (ips)
    or SessionId in~ (sessions)
    or CorrelationId in~ (correlations)
| project TimeGenerated, Table, UserPrincipalName, IPAddress, AutonomousSystemNumber, Location, AppDisplayName, ResourceDisplayName, ClientAppUsed, UserAgent, ResultType, ResultDescription, AuthenticationRequirement, ConditionalAccessStatus, SessionId, CorrelationId, UniqueTokenIdentifier
| order by TimeGenerated asc
```

**References**

- [Token theft playbook (Microsoft)](https://learn.microsoft.com/en-us/security/zero-trust/security-operations-playbook-token-theft)
- [MITRE ATT&CK T1528: Steal Application Access Token](https://attack.mitre.org/techniques/T1528/)
- [MITRE ATT&CK T1059: Command and Scripting Interpreter](https://attack.mitre.org/techniques/T1059/)

### 12. High 75: SIL-008 Impossible travel

**User:** user-06 · **When:** 2026-11-05 08:12 UTC to 2026-11-05 09:47 UTC · **Confidence:** high

user-06 signed in from London, GB, then from Singapore, SG 1 hour 35 minutes later (10,855 km).

user-06 signed in successfully from London, GB on Virgin Media (residential broadband) at 5 Nov 2026 08:12 UTC, then from Singapore, SG on SingNet (residential broadband) at 09:47 UTC: 10,855 km apart in 1 hour 35 minutes. Allowing ±50 km at each end for city-level geolocation, they are still at least 10,755 km apart, which needs about 6,793 km/h; airliners cruise at about 900 km/h. This is consistent with two different people using the account, or with a VPN or proxy switched on between the sign-ins. Check which device and app each sign-in used.

**Why this score**

| | Points |
|---|---:|
| Base (medium) | 50 |
| Country new for this user within the loaded data | +15 |
| Device not managed or compliant | +10 |
| **Score (0–100)** | **75** |

**Evidence**

| | |
|---|---|
| First sign-in | 5 Nov 2026 08:12 UTC, London, GB, Virgin Media (residential broadband), IP ip-65 |
| Second sign-in | 5 Nov 2026 09:47 UTC, Singapore, SG, SingNet (residential broadband), IP ip-71 |
| Distance | 10,855 km (at least 10,755 km allowing for geolocation) |
| Time between | 1 hour 35 minutes |
| Implied speed | 6,793 km/h |

**Could also be**

- A VPN or proxy the user switched on between sign-ins.
- Geolocation errors for newly allocated address ranges.

**Investigate (Microsoft Sentinel)**

```kql
// SIL-008 Impossible travel
// Generated offline by SignInLens. Review before running.
// Redacted: replace each <user-NN>, <ip-NN>, <session-NN>, <id-NN> with the real value first.
let start = datetime(2026-11-05T07:12:11Z);
let end = datetime(2026-11-05T10:47:11Z);
let users = dynamic(["<user-06>"]);
let ips = dynamic(["<ip-65>", "<ip-71>"]);
let sessions = dynamic(["<session-77>", "<session-85>"]);
let correlations = dynamic(["<id-871>", "<id-895>"]);
union withsource=Table SigninLogs, AADNonInteractiveUserSignInLogs
| where TimeGenerated between (start .. end)
| where UserPrincipalName in~ (users)
    or IPAddress in (ips)
    or SessionId in~ (sessions)
    or CorrelationId in~ (correlations)
| project TimeGenerated, Table, UserPrincipalName, IPAddress, AutonomousSystemNumber, Location, AppDisplayName, ResourceDisplayName, ClientAppUsed, UserAgent, ResultType, ResultDescription, AuthenticationRequirement, ConditionalAccessStatus, SessionId, CorrelationId, UniqueTokenIdentifier
| order by TimeGenerated asc
```

**References**

- [Conditional Access: using network signals](https://learn.microsoft.com/en-us/entra/identity/conditional-access/concept-assignment-network)
- [MITRE ATT&CK T1078.004: Cloud Accounts](https://attack.mitre.org/techniques/T1078/004/)

### 13. High 70: SIL-004 Single-factor sign-in succeeded

**User:** user-05 · **When:** 2026-11-06 06:10 UTC to 2026-11-06 06:50 UTC · **Confidence:** high

user-05 signed in to Exchange Online with a single factor from Hetzner (hosting provider).

user-05 signed in to Exchange Online from 6 Nov 2026 06:10 to 06:50 UTC (40 minutes) with only one factor required (3 sign-ins). Anyone with the password could have done the same. The export doesn't include per-policy Conditional Access detail, so we can't tell which policy, if any, chose not to require MFA. Check why MFA was not required here, especially for administrative tools.

**Why this score**

| | Points |
|---|---:|
| Base (low) | 30 |
| Device not managed or compliant | +10 |
| Hosting, VPN or cloud network | +15 |
| Country new for this user within the loaded data | +15 |
| **Score (0–100)** | **70** |

**Evidence**

| | |
|---|---|
| Sign-ins | 3 (3 successes) |
| Time | 6 Nov 2026 06:10 to 06:50 UTC |
| Network | Hetzner (hosting provider) |
| Authentication requirement | Single-factor authentication |
| Multifactor authentication result | (blank) |
| Conditional Access | Not Applied |

**Could also be**

- Sign-ins from trusted named locations where your policies deliberately do not require MFA.
- Accounts excluded from MFA on purpose (break-glass accounts should be documented).

**Investigate (Microsoft Sentinel)**

```kql
// SIL-004 Single-factor sign-in succeeded
// Generated offline by SignInLens. Review before running.
// Redacted: replace each <user-NN>, <ip-NN>, <session-NN>, <id-NN> with the real value first.
let start = datetime(2026-11-06T05:10:58Z);
let end = datetime(2026-11-06T07:50:40Z);
let users = dynamic(["<user-05>"]);
let ips = dynamic(["<ip-77>"]);
let sessions = dynamic(["<session-92>", "<session-93>", "<session-94>"]);
let correlations = dynamic(["<id-940>", "<id-943>", "<id-946>"]);
union withsource=Table SigninLogs, AADNonInteractiveUserSignInLogs
| where TimeGenerated between (start .. end)
| where UserPrincipalName in~ (users)
    or IPAddress in (ips)
    or SessionId in~ (sessions)
    or CorrelationId in~ (correlations)
| project TimeGenerated, Table, UserPrincipalName, IPAddress, AutonomousSystemNumber, Location, AppDisplayName, ResourceDisplayName, ClientAppUsed, UserAgent, ResultType, ResultDescription, AuthenticationRequirement, ConditionalAccessStatus, SessionId, CorrelationId, UniqueTokenIdentifier
| order by TimeGenerated asc
```

**References**

- [Require MFA for all users with Conditional Access](https://learn.microsoft.com/en-us/entra/identity/conditional-access/policy-all-users-mfa-strength)
- [Require MFA for Azure management with Conditional Access](https://learn.microsoft.com/en-us/entra/identity/conditional-access/policy-old-require-mfa-azure-mgmt)

### 14. High 70: SIL-012 Scripted or tooling user agent

**User:** user-05 · **When:** 2026-11-06 06:10 UTC to 2026-11-06 06:50 UTC · **Confidence:** high

user-05 signed in with BAV2ROPC (legacy basic-auth to OAuth bridge) from Hetzner (hosting provider).

user-05 signed in to Exchange Online from 6 Nov 2026 06:10 to 06:50 UTC (40 minutes) with the user agent of BAV2ROPC (legacy basic-auth to OAuth bridge), which is a script or tool rather than a person's browser (3 sign-ins). This is consistent with automation or an administrator's script, and also with someone replaying stolen credentials from a tool. Confirm who runs this and from where.

**Why this score**

| | Points |
|---|---:|
| Base (low) | 30 |
| Device not managed or compliant | +10 |
| Hosting, VPN or cloud network | +15 |
| Country new for this user within the loaded data | +15 |
| **Score (0–100)** | **70** |

**Evidence**

| | |
|---|---|
| Sign-ins | 3 (3 successes) |
| Time | 6 Nov 2026 06:10 to 06:50 UTC |
| Network | Hetzner (hosting provider) |
| User agent | BAV2ROPC |
| Client app | IMAP4 |
| Browser | Unknown |

**Could also be**

- Administrators and developers who script against Microsoft Graph or Azure.
- Automation running under a user account (better moved to a service principal).

**Investigate (Microsoft Sentinel)**

```kql
// SIL-012 Scripted or tooling user agent
// Generated offline by SignInLens. Review before running.
// Redacted: replace each <user-NN>, <ip-NN>, <session-NN>, <id-NN> with the real value first.
let start = datetime(2026-11-06T05:10:58Z);
let end = datetime(2026-11-06T07:50:40Z);
let users = dynamic(["<user-05>"]);
let ips = dynamic(["<ip-77>"]);
let sessions = dynamic(["<session-92>", "<session-93>", "<session-94>"]);
let correlations = dynamic(["<id-940>", "<id-943>", "<id-946>"]);
union withsource=Table SigninLogs, AADNonInteractiveUserSignInLogs
| where TimeGenerated between (start .. end)
| where UserPrincipalName in~ (users)
    or IPAddress in (ips)
    or SessionId in~ (sessions)
    or CorrelationId in~ (correlations)
| project TimeGenerated, Table, UserPrincipalName, IPAddress, AutonomousSystemNumber, Location, AppDisplayName, ResourceDisplayName, ClientAppUsed, UserAgent, ResultType, ResultDescription, AuthenticationRequirement, ConditionalAccessStatus, SessionId, CorrelationId, UniqueTokenIdentifier
| order by TimeGenerated asc
```

**References**

- [MITRE ATT&CK T1059: Command and Scripting Interpreter](https://attack.mitre.org/techniques/T1059/)
- [MITRE ATT&CK T1078.004: Cloud Accounts](https://attack.mitre.org/techniques/T1078/004/)

### 15. High 65: SIL-007 Hosting, VPN, Tor or cloud network

**User:** user-09 · **When:** 2026-11-04 02:43 UTC to 2026-11-04 03:12 UTC · **Confidence:** high

user-09 signed in from Datacamp (CDN77), VPN provider, Prague, CZ.

user-09 made 4 interactive sign-ins (1 successful) from 4 Nov 2026 02:43 to 03:12 UTC from Datacamp (CDN77), VPN provider at IP ip-42, which is infrastructure people do not normally sit on. This is consistent with a VPN or proxy service, and also with someone using the account from rented infrastructure. Ask whether the user uses a VPN. 

**Why this score**

| | Points |
|---|---:|
| Base (low) | 30 |
| Country new for this user within the loaded data | +15 |
| Administrative or scripting app | +10 |
| Device not managed or compliant | +10 |
| **Score (0–100)** | **65** |

**Evidence**

| | |
|---|---|
| Network | Datacamp (CDN77), VPN provider, AS60068 |
| IP address | ip-42 |
| Location in the export | Prague, CZ |
| Sign-ins | 4 (1 successful) |

**Could also be**

- Corporate VPNs and egress hosted in a cloud (load your egress ranges into the allowlist).
- Staff who use a personal VPN service.

**Investigate (Microsoft Sentinel)**

```kql
// SIL-007 Hosting, VPN, Tor or cloud network
// Generated offline by SignInLens. Review before running.
// Redacted: replace each <user-NN>, <ip-NN>, <session-NN>, <id-NN> with the real value first.
let start = datetime(2026-11-04T01:43:10Z);
let end = datetime(2026-11-04T04:12:41Z);
let users = dynamic(["<user-09>"]);
let ips = dynamic(["<ip-42>"]);
let sessions = dynamic(["<session-43>"]);
let correlations = dynamic(["<id-304>", "<id-484>", "<id-664>", "<id-769>"]);
union withsource=Table SigninLogs, AADNonInteractiveUserSignInLogs
| where TimeGenerated between (start .. end)
| where UserPrincipalName in~ (users)
    or IPAddress in (ips)
    or SessionId in~ (sessions)
    or CorrelationId in~ (correlations)
| project TimeGenerated, Table, UserPrincipalName, IPAddress, AutonomousSystemNumber, Location, AppDisplayName, ResourceDisplayName, ClientAppUsed, UserAgent, ResultType, ResultDescription, AuthenticationRequirement, ConditionalAccessStatus, SessionId, CorrelationId, UniqueTokenIdentifier
| order by TimeGenerated asc
```

**References**

- [Conditional Access: using network signals](https://learn.microsoft.com/en-us/entra/identity/conditional-access/concept-assignment-network)
- [MITRE ATT&CK T1090: Proxy](https://attack.mitre.org/techniques/T1090/)
- [MITRE ATT&CK T1090.003: Multi-hop Proxy](https://attack.mitre.org/techniques/T1090/003/)

### 16. Medium 60: SIL-017 Session seen from several networks

**User:** user-12 · **When:** 2026-11-03 08:23 UTC to 2026-11-03 11:58 UTC · **Confidence:** high

user-12: one session active from 2 networks (BT (residential broadband) and M247 (VPN provider)).

Session session-31 for user-12 was active from BT (residential broadband) and M247 (VPN provider) across GB and NL. Activity from BT (residential broadband) (GB) ran 3 Nov 2026 09:56 to 11:38 UTC, and from M247 (VPN provider) (NL) 3 Nov 2026 10:14 to 11:58 UTC: the two overlap. A session moving between networks this quickly is consistent with the token being used in two places at once, and also with Wi-Fi to mobile roaming or a VPN being switched on. Compare the devices and user agents on each side.

**Why this score**

| | Points |
|---|---:|
| Base (low) | 30 |
| Hosting, VPN or cloud network | +15 |
| Country new for this user within the loaded data | +15 |
| **Score (0–100)** | **60** |

**Evidence**

| | |
|---|---|
| Session ID | session-31 |
| Networks | BT (residential broadband) and M247 (VPN provider) |
| Countries | GB and NL |
| Closest switch | BT (residential broadband) → M247 (VPN provider), overlapping |

**Could also be**

- Roaming between Wi-Fi and a mobile network.
- Split-tunnel VPNs that send some traffic through the corporate egress.

**Investigate (Microsoft Sentinel)**

```kql
// SIL-017 Session seen from several networks
// Generated offline by SignInLens. Review before running.
// Redacted: replace each <user-NN>, <ip-NN>, <session-NN>, <id-NN> with the real value first.
let start = datetime(2026-11-03T07:23:36Z);
let end = datetime(2026-11-03T12:58:40Z);
let users = dynamic(["<user-12>"]);
let ips = dynamic(["<ip-31>", "<ip-89>"]);
let sessions = dynamic(["<session-31>"]);
let correlations = dynamic(["<id-91>"]);
union withsource=Table SigninLogs, AADNonInteractiveUserSignInLogs
| where TimeGenerated between (start .. end)
| where UserPrincipalName in~ (users)
    or IPAddress in (ips)
    or SessionId in~ (sessions)
    or CorrelationId in~ (correlations)
| project TimeGenerated, Table, UserPrincipalName, IPAddress, AutonomousSystemNumber, Location, AppDisplayName, ResourceDisplayName, ClientAppUsed, UserAgent, ResultType, ResultDescription, AuthenticationRequirement, ConditionalAccessStatus, SessionId, CorrelationId, UniqueTokenIdentifier
| order by TimeGenerated asc
```

**References**

- [Token theft playbook (Microsoft)](https://learn.microsoft.com/en-us/security/zero-trust/security-operations-playbook-token-theft)
- [MITRE ATT&CK T1550.001: Application Access Token](https://attack.mitre.org/techniques/T1550/001/)

### 17. Medium 60: SIL-013 First seen for this user

**User:** user-09 · **When:** 2026-11-04 03:12 UTC · **Confidence:** medium

user-09: first sign-in from country CZ, network Datacamp (CDN77), VPN provider and operating system Linux in the loaded data.

At 4 Nov 2026 03:12 UTC user-09 signed in to Azure CLI from Prague, CZ. New for this user: country CZ, network Datacamp (CDN77), VPN provider and operating system Linux. None of these appear in their 2 earlier successful sign-ins in the loaded data. New is not the same as wrong: travel, a new laptop or a broadband change all look like this. The baseline only covers the files you loaded.

**Why this score**

| | Points |
|---|---:|
| Base (info) | 10 |
| Country new for this user within the loaded data | +15 |
| Hosting, VPN or cloud network | +15 |
| Device not managed or compliant | +10 |
| Administrative or scripting app | +10 |
| **Score (0–100)** | **60** |

**Evidence**

| | |
|---|---|
| New | country CZ, network Datacamp (CDN77), VPN provider and operating system Linux |
| Earlier successful sign-ins in the data | 2 |
| Usual countries | GB |

**Could also be**

- Travel, a new phone or laptop, or home broadband changes.
- Short exports: the less history loaded, the more is "new".

**Investigate (Microsoft Sentinel)**

```kql
// SIL-013 First seen for this user
// Generated offline by SignInLens. Review before running.
// Redacted: replace each <user-NN>, <ip-NN>, <session-NN>, <id-NN> with the real value first.
let start = datetime(2026-11-04T02:12:41Z);
let end = datetime(2026-11-04T04:12:41Z);
let users = dynamic(["<user-09>"]);
let ips = dynamic(["<ip-42>"]);
let sessions = dynamic(["<session-43>"]);
let correlations = dynamic(["<id-769>"]);
union withsource=Table SigninLogs, AADNonInteractiveUserSignInLogs
| where TimeGenerated between (start .. end)
| where UserPrincipalName in~ (users)
    or IPAddress in (ips)
    or SessionId in~ (sessions)
    or CorrelationId in~ (correlations)
| project TimeGenerated, Table, UserPrincipalName, IPAddress, AutonomousSystemNumber, Location, AppDisplayName, ResourceDisplayName, ClientAppUsed, UserAgent, ResultType, ResultDescription, AuthenticationRequirement, ConditionalAccessStatus, SessionId, CorrelationId, UniqueTokenIdentifier
| order by TimeGenerated asc
```

**References**

- [Sign-in logs in Microsoft Entra ID](https://learn.microsoft.com/en-us/entra/identity/monitoring-health/concept-sign-ins)

### 18. Medium 55: SIL-007 Hosting, VPN, Tor or cloud network

**User:** user-10 · **When:** 2026-11-04 14:20 UTC · **Confidence:** high

user-10 signed in from DigitalOcean (hosting provider), Frankfurt am Main, DE.

user-10 made 1 interactive sign-in (1 successful) at 4 Nov 2026 14:20 UTC from DigitalOcean (hosting provider) at IP ip-56, which is infrastructure people do not normally sit on. This is consistent with a VPN or proxy service, and also with someone using the account from rented infrastructure. Ask whether the user uses a VPN. 

**Why this score**

| | Points |
|---|---:|
| Base (low) | 30 |
| Country new for this user within the loaded data | +15 |
| Device not managed or compliant | +10 |
| **Score (0–100)** | **55** |

**Evidence**

| | |
|---|---|
| Network | DigitalOcean (hosting provider), AS14061 |
| IP address | ip-56 |
| Location in the export | Frankfurt am Main, DE |
| Sign-ins | 1 (1 successful) |

**Could also be**

- Corporate VPNs and egress hosted in a cloud (load your egress ranges into the allowlist).
- Staff who use a personal VPN service.

**Investigate (Microsoft Sentinel)**

```kql
// SIL-007 Hosting, VPN, Tor or cloud network
// Generated offline by SignInLens. Review before running.
// Redacted: replace each <user-NN>, <ip-NN>, <session-NN>, <id-NN> with the real value first.
let start = datetime(2026-11-04T13:20:56Z);
let end = datetime(2026-11-04T15:20:56Z);
let users = dynamic(["<user-10>"]);
let ips = dynamic(["<ip-56>"]);
let sessions = dynamic(["<session-62>"]);
let correlations = dynamic(["<id-826>"]);
union withsource=Table SigninLogs, AADNonInteractiveUserSignInLogs
| where TimeGenerated between (start .. end)
| where UserPrincipalName in~ (users)
    or IPAddress in (ips)
    or SessionId in~ (sessions)
    or CorrelationId in~ (correlations)
| project TimeGenerated, Table, UserPrincipalName, IPAddress, AutonomousSystemNumber, Location, AppDisplayName, ResourceDisplayName, ClientAppUsed, UserAgent, ResultType, ResultDescription, AuthenticationRequirement, ConditionalAccessStatus, SessionId, CorrelationId, UniqueTokenIdentifier
| order by TimeGenerated asc
```

**References**

- [Conditional Access: using network signals](https://learn.microsoft.com/en-us/entra/identity/conditional-access/concept-assignment-network)
- [MITRE ATT&CK T1090: Proxy](https://attack.mitre.org/techniques/T1090/)
- [MITRE ATT&CK T1090.003: Multi-hop Proxy](https://attack.mitre.org/techniques/T1090/003/)

### 19. Medium 55: SIL-007 Hosting, VPN, Tor or cloud network

**User:** user-08 · **When:** 2026-11-05 23:40 UTC to 2026-11-06 00:06 UTC · **Confidence:** high

user-08 signed in from OVHcloud (hosting provider), Paris, FR.

user-08 made 9 interactive sign-ins (1 successful) from 5 Nov 2026 23:40 UTC to 6 Nov 2026 00:06 UTC from OVHcloud (hosting provider) at IP ip-76, which is infrastructure people do not normally sit on. This is consistent with a VPN or proxy service, and also with someone using the account from rented infrastructure. Ask whether the user uses a VPN. 

**Why this score**

| | Points |
|---|---:|
| Base (low) | 30 |
| Country new for this user within the loaded data | +15 |
| Device not managed or compliant | +10 |
| **Score (0–100)** | **55** |

**Evidence**

| | |
|---|---|
| Network | OVHcloud (hosting provider), AS16276 |
| IP address | ip-76 |
| Location in the export | Paris, FR |
| Sign-ins | 9 (1 successful) |

**Could also be**

- Corporate VPNs and egress hosted in a cloud (load your egress ranges into the allowlist).
- Staff who use a personal VPN service.

**Investigate (Microsoft Sentinel)**

```kql
// SIL-007 Hosting, VPN, Tor or cloud network
// Generated offline by SignInLens. Review before running.
// Redacted: replace each <user-NN>, <ip-NN>, <session-NN>, <id-NN> with the real value first.
let start = datetime(2026-11-05T22:40:00Z);
let end = datetime(2026-11-06T01:06:00Z);
let users = dynamic(["<user-08>"]);
let ips = dynamic(["<ip-76>"]);
let sessions = dynamic(["<session-91>"]);
let correlations = dynamic(["<id-913>", "<id-916>", "<id-919>", "<id-922>", "<id-925>", "<id-928>", "<id-931>", "<id-934>", "<id-937>"]);
union withsource=Table SigninLogs, AADNonInteractiveUserSignInLogs
| where TimeGenerated between (start .. end)
| where UserPrincipalName in~ (users)
    or IPAddress in (ips)
    or SessionId in~ (sessions)
    or CorrelationId in~ (correlations)
| project TimeGenerated, Table, UserPrincipalName, IPAddress, AutonomousSystemNumber, Location, AppDisplayName, ResourceDisplayName, ClientAppUsed, UserAgent, ResultType, ResultDescription, AuthenticationRequirement, ConditionalAccessStatus, SessionId, CorrelationId, UniqueTokenIdentifier
| order by TimeGenerated asc
```

**References**

- [Conditional Access: using network signals](https://learn.microsoft.com/en-us/entra/identity/conditional-access/concept-assignment-network)
- [MITRE ATT&CK T1090: Proxy](https://attack.mitre.org/techniques/T1090/)
- [MITRE ATT&CK T1090.003: Multi-hop Proxy](https://attack.mitre.org/techniques/T1090/003/)

### 20. Medium 55: SIL-007 Hosting, VPN, Tor or cloud network

**User:** user-05 · **When:** 2026-11-06 06:10 UTC to 2026-11-06 06:50 UTC · **Confidence:** high

user-05 signed in from Hetzner (hosting provider), Nuremberg, DE.

user-05 made 3 interactive sign-ins (3 successful) from 6 Nov 2026 06:10 to 06:50 UTC from Hetzner (hosting provider) at IP ip-77, which is infrastructure people do not normally sit on. This is consistent with a VPN or proxy service, and also with someone using the account from rented infrastructure. Ask whether the user uses a VPN. 

**Why this score**

| | Points |
|---|---:|
| Base (low) | 30 |
| Country new for this user within the loaded data | +15 |
| Device not managed or compliant | +10 |
| **Score (0–100)** | **55** |

**Evidence**

| | |
|---|---|
| Network | Hetzner (hosting provider), AS24940 |
| IP address | ip-77 |
| Location in the export | Nuremberg, DE |
| Sign-ins | 3 (3 successful) |

**Could also be**

- Corporate VPNs and egress hosted in a cloud (load your egress ranges into the allowlist).
- Staff who use a personal VPN service.

**Investigate (Microsoft Sentinel)**

```kql
// SIL-007 Hosting, VPN, Tor or cloud network
// Generated offline by SignInLens. Review before running.
// Redacted: replace each <user-NN>, <ip-NN>, <session-NN>, <id-NN> with the real value first.
let start = datetime(2026-11-06T05:10:58Z);
let end = datetime(2026-11-06T07:50:40Z);
let users = dynamic(["<user-05>"]);
let ips = dynamic(["<ip-77>"]);
let sessions = dynamic(["<session-92>", "<session-93>", "<session-94>"]);
let correlations = dynamic(["<id-940>", "<id-943>", "<id-946>"]);
union withsource=Table SigninLogs, AADNonInteractiveUserSignInLogs
| where TimeGenerated between (start .. end)
| where UserPrincipalName in~ (users)
    or IPAddress in (ips)
    or SessionId in~ (sessions)
    or CorrelationId in~ (correlations)
| project TimeGenerated, Table, UserPrincipalName, IPAddress, AutonomousSystemNumber, Location, AppDisplayName, ResourceDisplayName, ClientAppUsed, UserAgent, ResultType, ResultDescription, AuthenticationRequirement, ConditionalAccessStatus, SessionId, CorrelationId, UniqueTokenIdentifier
| order by TimeGenerated asc
```

**References**

- [Conditional Access: using network signals](https://learn.microsoft.com/en-us/entra/identity/conditional-access/concept-assignment-network)
- [MITRE ATT&CK T1090: Proxy](https://attack.mitre.org/techniques/T1090/)
- [MITRE ATT&CK T1090.003: Multi-hop Proxy](https://attack.mitre.org/techniques/T1090/003/)

### 21. Medium 50: SIL-013 First seen for this user

**User:** user-10 · **When:** 2026-11-04 14:20 UTC · **Confidence:** medium

user-10: first sign-in from country DE and network DigitalOcean (hosting provider) in the loaded data.

At 4 Nov 2026 14:20 UTC user-10 signed in to Microsoft Office (desktop and mobile apps) from Frankfurt am Main, DE. New for this user: country DE and network DigitalOcean (hosting provider). None of these appear in their 4 earlier successful sign-ins in the loaded data. New is not the same as wrong: travel, a new laptop or a broadband change all look like this. The baseline only covers the files you loaded.

**Why this score**

| | Points |
|---|---:|
| Base (info) | 10 |
| Country new for this user within the loaded data | +15 |
| Hosting, VPN or cloud network | +15 |
| Device not managed or compliant | +10 |
| **Score (0–100)** | **50** |

**Evidence**

| | |
|---|---|
| New | country DE and network DigitalOcean (hosting provider) |
| Earlier successful sign-ins in the data | 4 |
| Usual countries | GB |

**Could also be**

- Travel, a new phone or laptop, or home broadband changes.
- Short exports: the less history loaded, the more is "new".

**Investigate (Microsoft Sentinel)**

```kql
// SIL-013 First seen for this user
// Generated offline by SignInLens. Review before running.
// Redacted: replace each <user-NN>, <ip-NN>, <session-NN>, <id-NN> with the real value first.
let start = datetime(2026-11-04T13:20:56Z);
let end = datetime(2026-11-04T15:20:56Z);
let users = dynamic(["<user-10>"]);
let ips = dynamic(["<ip-56>"]);
let sessions = dynamic(["<session-62>"]);
let correlations = dynamic(["<id-826>"]);
union withsource=Table SigninLogs, AADNonInteractiveUserSignInLogs
| where TimeGenerated between (start .. end)
| where UserPrincipalName in~ (users)
    or IPAddress in (ips)
    or SessionId in~ (sessions)
    or CorrelationId in~ (correlations)
| project TimeGenerated, Table, UserPrincipalName, IPAddress, AutonomousSystemNumber, Location, AppDisplayName, ResourceDisplayName, ClientAppUsed, UserAgent, ResultType, ResultDescription, AuthenticationRequirement, ConditionalAccessStatus, SessionId, CorrelationId, UniqueTokenIdentifier
| order by TimeGenerated asc
```

**References**

- [Sign-in logs in Microsoft Entra ID](https://learn.microsoft.com/en-us/entra/identity/monitoring-health/concept-sign-ins)

### 22. Medium 50: SIL-013 First seen for this user

**User:** user-08 · **When:** 2026-11-06 00:06 UTC · **Confidence:** medium

user-08: first sign-in from country FR and network OVHcloud (hosting provider) in the loaded data.

At 6 Nov 2026 00:06 UTC user-08 signed in to OfficeHome (Microsoft 365 web) from Paris, FR. New for this user: country FR and network OVHcloud (hosting provider). None of these appear in their 4 earlier successful sign-ins in the loaded data. New is not the same as wrong: travel, a new laptop or a broadband change all look like this. The baseline only covers the files you loaded.

**Why this score**

| | Points |
|---|---:|
| Base (info) | 10 |
| Country new for this user within the loaded data | +15 |
| Hosting, VPN or cloud network | +15 |
| Device not managed or compliant | +10 |
| **Score (0–100)** | **50** |

**Evidence**

| | |
|---|---|
| New | country FR and network OVHcloud (hosting provider) |
| Earlier successful sign-ins in the data | 4 |
| Usual countries | GB |

**Could also be**

- Travel, a new phone or laptop, or home broadband changes.
- Short exports: the less history loaded, the more is "new".

**Investigate (Microsoft Sentinel)**

```kql
// SIL-013 First seen for this user
// Generated offline by SignInLens. Review before running.
// Redacted: replace each <user-NN>, <ip-NN>, <session-NN>, <id-NN> with the real value first.
let start = datetime(2026-11-05T23:06:00Z);
let end = datetime(2026-11-06T01:06:00Z);
let users = dynamic(["<user-08>"]);
let ips = dynamic(["<ip-76>"]);
let sessions = dynamic(["<session-91>"]);
let correlations = dynamic(["<id-937>"]);
union withsource=Table SigninLogs, AADNonInteractiveUserSignInLogs
| where TimeGenerated between (start .. end)
| where UserPrincipalName in~ (users)
    or IPAddress in (ips)
    or SessionId in~ (sessions)
    or CorrelationId in~ (correlations)
| project TimeGenerated, Table, UserPrincipalName, IPAddress, AutonomousSystemNumber, Location, AppDisplayName, ResourceDisplayName, ClientAppUsed, UserAgent, ResultType, ResultDescription, AuthenticationRequirement, ConditionalAccessStatus, SessionId, CorrelationId, UniqueTokenIdentifier
| order by TimeGenerated asc
```

**References**

- [Sign-in logs in Microsoft Entra ID](https://learn.microsoft.com/en-us/entra/identity/monitoring-health/concept-sign-ins)

### 23. Medium 50: SIL-013 First seen for this user

**User:** user-05 · **When:** 2026-11-06 06:10 UTC · **Confidence:** medium

user-05: first sign-in from country DE, network Hetzner (hosting provider) and operating system Unknown in the loaded data.

At 6 Nov 2026 06:10 UTC user-05 signed in to Exchange Online from Nuremberg, DE. New for this user: country DE, network Hetzner (hosting provider) and operating system Unknown. None of these appear in their 5 earlier successful sign-ins in the loaded data. New is not the same as wrong: travel, a new laptop or a broadband change all look like this. The baseline only covers the files you loaded.

**Why this score**

| | Points |
|---|---:|
| Base (info) | 10 |
| Country new for this user within the loaded data | +15 |
| Hosting, VPN or cloud network | +15 |
| Device not managed or compliant | +10 |
| **Score (0–100)** | **50** |

**Evidence**

| | |
|---|---|
| New | country DE, network Hetzner (hosting provider) and operating system Unknown |
| Earlier successful sign-ins in the data | 5 |
| Usual countries | GB |

**Could also be**

- Travel, a new phone or laptop, or home broadband changes.
- Short exports: the less history loaded, the more is "new".

**Investigate (Microsoft Sentinel)**

```kql
// SIL-013 First seen for this user
// Generated offline by SignInLens. Review before running.
// Redacted: replace each <user-NN>, <ip-NN>, <session-NN>, <id-NN> with the real value first.
let start = datetime(2026-11-06T05:10:58Z);
let end = datetime(2026-11-06T07:10:58Z);
let users = dynamic(["<user-05>"]);
let ips = dynamic(["<ip-77>"]);
let sessions = dynamic(["<session-92>"]);
let correlations = dynamic(["<id-940>"]);
union withsource=Table SigninLogs, AADNonInteractiveUserSignInLogs
| where TimeGenerated between (start .. end)
| where UserPrincipalName in~ (users)
    or IPAddress in (ips)
    or SessionId in~ (sessions)
    or CorrelationId in~ (correlations)
| project TimeGenerated, Table, UserPrincipalName, IPAddress, AutonomousSystemNumber, Location, AppDisplayName, ResourceDisplayName, ClientAppUsed, UserAgent, ResultType, ResultDescription, AuthenticationRequirement, ConditionalAccessStatus, SessionId, CorrelationId, UniqueTokenIdentifier
| order by TimeGenerated asc
```

**References**

- [Sign-in logs in Microsoft Entra ID](https://learn.microsoft.com/en-us/entra/identity/monitoring-health/concept-sign-ins)

### 24. Low 40: SIL-005 Success on an unmanaged device

**User:** user-09 · **When:** 2026-11-04 03:12 UTC · **Confidence:** medium

user-09 signed in to Azure CLI from an unmanaged Linux device.

user-09 signed in to Azure CLI from a device that is neither managed nor compliant (Linux), 1 sign-in at 4 Nov 2026 03:12 UTC. If your Conditional Access policies require compliant devices for this app, this sign-in shows a gap. Confirm whether unmanaged devices are allowed here.

**Why this score**

| | Points |
|---|---:|
| Base (low) | 30 |
| Administrative or scripting app | +10 |
| **Score (0–100)** | **40** |

**Evidence**

| | |
|---|---|
| Sign-ins | 1 (1 success) |
| Time | 4 Nov 2026 03:12 UTC |
| Network | Datacamp (CDN77), VPN provider |
| Operating System | Linux |
| Browser | Python Requests 2.32 |
| Managed | false |
| Compliant | false |
| Join Type | (blank) |

**Could also be**

- Personal phones allowed under a bring-your-own-device policy.
- Guest and contractor devices.

**Investigate (Microsoft Sentinel)**

```kql
// SIL-005 Success on an unmanaged device
// Generated offline by SignInLens. Review before running.
// Redacted: replace each <user-NN>, <ip-NN>, <session-NN>, <id-NN> with the real value first.
let start = datetime(2026-11-04T02:12:41Z);
let end = datetime(2026-11-04T04:12:41Z);
let users = dynamic(["<user-09>"]);
let ips = dynamic(["<ip-42>"]);
let sessions = dynamic(["<session-43>"]);
let correlations = dynamic(["<id-769>"]);
union withsource=Table SigninLogs, AADNonInteractiveUserSignInLogs
| where TimeGenerated between (start .. end)
| where UserPrincipalName in~ (users)
    or IPAddress in (ips)
    or SessionId in~ (sessions)
    or CorrelationId in~ (correlations)
| project TimeGenerated, Table, UserPrincipalName, IPAddress, AutonomousSystemNumber, Location, AppDisplayName, ResourceDisplayName, ClientAppUsed, UserAgent, ResultType, ResultDescription, AuthenticationRequirement, ConditionalAccessStatus, SessionId, CorrelationId, UniqueTokenIdentifier
| order by TimeGenerated asc
```

**References**

- [Require device compliance with Conditional Access](https://learn.microsoft.com/en-us/entra/identity/conditional-access/policy-all-users-device-compliance)
- [What is device identity in Microsoft Entra ID?](https://learn.microsoft.com/en-us/entra/identity/devices/overview)

### 25. Low 35: SIL-013 First seen for this user

**User:** user-06 · **When:** 2026-11-05 09:47 UTC · **Confidence:** medium

user-06: first sign-in from country SG and network SingNet (residential broadband) in the loaded data.

At 5 Nov 2026 09:47 UTC user-06 signed in to OfficeHome (Microsoft 365 web) from Singapore, SG. New for this user: country SG and network SingNet (residential broadband). None of these appear in their 7 earlier successful sign-ins in the loaded data. New is not the same as wrong: travel, a new laptop or a broadband change all look like this. The baseline only covers the files you loaded.

**Why this score**

| | Points |
|---|---:|
| Base (info) | 10 |
| Country new for this user within the loaded data | +15 |
| Device not managed or compliant | +10 |
| **Score (0–100)** | **35** |

**Evidence**

| | |
|---|---|
| New | country SG and network SingNet (residential broadband) |
| Earlier successful sign-ins in the data | 7 |
| Usual countries | GB |

**Could also be**

- Travel, a new phone or laptop, or home broadband changes.
- Short exports: the less history loaded, the more is "new".

**Investigate (Microsoft Sentinel)**

```kql
// SIL-013 First seen for this user
// Generated offline by SignInLens. Review before running.
// Redacted: replace each <user-NN>, <ip-NN>, <session-NN>, <id-NN> with the real value first.
let start = datetime(2026-11-05T08:47:11Z);
let end = datetime(2026-11-05T10:47:11Z);
let users = dynamic(["<user-06>"]);
let ips = dynamic(["<ip-71>"]);
let sessions = dynamic(["<session-85>"]);
let correlations = dynamic(["<id-895>"]);
union withsource=Table SigninLogs, AADNonInteractiveUserSignInLogs
| where TimeGenerated between (start .. end)
| where UserPrincipalName in~ (users)
    or IPAddress in (ips)
    or SessionId in~ (sessions)
    or CorrelationId in~ (correlations)
| project TimeGenerated, Table, UserPrincipalName, IPAddress, AutonomousSystemNumber, Location, AppDisplayName, ResourceDisplayName, ClientAppUsed, UserAgent, ResultType, ResultDescription, AuthenticationRequirement, ConditionalAccessStatus, SessionId, CorrelationId, UniqueTokenIdentifier
| order by TimeGenerated asc
```

**References**

- [Sign-in logs in Microsoft Entra ID](https://learn.microsoft.com/en-us/entra/identity/monitoring-health/concept-sign-ins)

### 26. Low 30: SIL-005 Success on an unmanaged device

**User:** user-10 · **When:** 2026-11-04 14:20 UTC · **Confidence:** medium

user-10 signed in to Microsoft Office (desktop and mobile apps) from an unmanaged Windows10 device.

user-10 signed in to Microsoft Office (desktop and mobile apps) from a device that is neither managed nor compliant (Windows10), 1 sign-in at 4 Nov 2026 14:20 UTC. If your Conditional Access policies require compliant devices for this app, this sign-in shows a gap. Confirm whether unmanaged devices are allowed here.

**Why this score**

| | Points |
|---|---:|
| Base (low) | 30 |
| **Score (0–100)** | **30** |

**Evidence**

| | |
|---|---|
| Sign-ins | 1 (1 success) |
| Time | 4 Nov 2026 14:20 UTC |
| Network | DigitalOcean (hosting provider) |
| Operating System | Windows10 |
| Browser | Rich Client ip-90 |
| Managed | false |
| Compliant | false |
| Join Type | (blank) |

**Could also be**

- Personal phones allowed under a bring-your-own-device policy.
- Guest and contractor devices.

**Investigate (Microsoft Sentinel)**

```kql
// SIL-005 Success on an unmanaged device
// Generated offline by SignInLens. Review before running.
// Redacted: replace each <user-NN>, <ip-NN>, <session-NN>, <id-NN> with the real value first.
let start = datetime(2026-11-04T13:20:56Z);
let end = datetime(2026-11-04T15:20:56Z);
let users = dynamic(["<user-10>"]);
let ips = dynamic(["<ip-56>"]);
let sessions = dynamic(["<session-62>"]);
let correlations = dynamic(["<id-826>"]);
union withsource=Table SigninLogs, AADNonInteractiveUserSignInLogs
| where TimeGenerated between (start .. end)
| where UserPrincipalName in~ (users)
    or IPAddress in (ips)
    or SessionId in~ (sessions)
    or CorrelationId in~ (correlations)
| project TimeGenerated, Table, UserPrincipalName, IPAddress, AutonomousSystemNumber, Location, AppDisplayName, ResourceDisplayName, ClientAppUsed, UserAgent, ResultType, ResultDescription, AuthenticationRequirement, ConditionalAccessStatus, SessionId, CorrelationId, UniqueTokenIdentifier
| order by TimeGenerated asc
```

**References**

- [Require device compliance with Conditional Access](https://learn.microsoft.com/en-us/entra/identity/conditional-access/policy-all-users-device-compliance)
- [What is device identity in Microsoft Entra ID?](https://learn.microsoft.com/en-us/entra/identity/devices/overview)

### 27. Low 30: SIL-005 Success on an unmanaged device

**User:** user-06 · **When:** 2026-11-05 09:47 UTC · **Confidence:** medium

user-06 signed in to OfficeHome (Microsoft 365 web) from an unmanaged Ios device.

user-06 signed in to OfficeHome (Microsoft 365 web) from a device that is neither managed nor compliant (Ios), 1 sign-in at 5 Nov 2026 09:47 UTC. If your Conditional Access policies require compliant devices for this app, this sign-in shows a gap. Confirm whether unmanaged devices are allowed here.

**Why this score**

| | Points |
|---|---:|
| Base (low) | 30 |
| **Score (0–100)** | **30** |

**Evidence**

| | |
|---|---|
| Sign-ins | 1 (1 success) |
| Time | 5 Nov 2026 09:47 UTC |
| Network | SingNet (residential broadband) |
| Operating System | Ios |
| Browser | Mobile Safari 18.1 |
| Managed | false |
| Compliant | false |
| Join Type | (blank) |

**Could also be**

- Personal phones allowed under a bring-your-own-device policy.
- Guest and contractor devices.

**Investigate (Microsoft Sentinel)**

```kql
// SIL-005 Success on an unmanaged device
// Generated offline by SignInLens. Review before running.
// Redacted: replace each <user-NN>, <ip-NN>, <session-NN>, <id-NN> with the real value first.
let start = datetime(2026-11-05T08:47:11Z);
let end = datetime(2026-11-05T10:47:11Z);
let users = dynamic(["<user-06>"]);
let ips = dynamic(["<ip-71>"]);
let sessions = dynamic(["<session-85>"]);
let correlations = dynamic(["<id-895>"]);
union withsource=Table SigninLogs, AADNonInteractiveUserSignInLogs
| where TimeGenerated between (start .. end)
| where UserPrincipalName in~ (users)
    or IPAddress in (ips)
    or SessionId in~ (sessions)
    or CorrelationId in~ (correlations)
| project TimeGenerated, Table, UserPrincipalName, IPAddress, AutonomousSystemNumber, Location, AppDisplayName, ResourceDisplayName, ClientAppUsed, UserAgent, ResultType, ResultDescription, AuthenticationRequirement, ConditionalAccessStatus, SessionId, CorrelationId, UniqueTokenIdentifier
| order by TimeGenerated asc
```

**References**

- [Require device compliance with Conditional Access](https://learn.microsoft.com/en-us/entra/identity/conditional-access/policy-all-users-device-compliance)
- [What is device identity in Microsoft Entra ID?](https://learn.microsoft.com/en-us/entra/identity/devices/overview)

### 28. Low 30: SIL-005 Success on an unmanaged device

**User:** user-08 · **When:** 2026-11-06 00:06 UTC · **Confidence:** medium

user-08 signed in to OfficeHome (Microsoft 365 web) from an unmanaged Windows10 device.

user-08 signed in to OfficeHome (Microsoft 365 web) from a device that is neither managed nor compliant (Windows10), 1 sign-in at 6 Nov 2026 00:06 UTC. If your Conditional Access policies require compliant devices for this app, this sign-in shows a gap. Confirm whether unmanaged devices are allowed here.

**Why this score**

| | Points |
|---|---:|
| Base (low) | 30 |
| **Score (0–100)** | **30** |

**Evidence**

| | |
|---|---|
| Sign-ins | 1 (1 success) |
| Time | 6 Nov 2026 00:06 UTC |
| Network | OVHcloud (hosting provider) |
| Operating System | Windows10 |
| Browser | Chrome 140.0.0 |
| Managed | false |
| Compliant | false |
| Join Type | (blank) |

**Could also be**

- Personal phones allowed under a bring-your-own-device policy.
- Guest and contractor devices.

**Investigate (Microsoft Sentinel)**

```kql
// SIL-005 Success on an unmanaged device
// Generated offline by SignInLens. Review before running.
// Redacted: replace each <user-NN>, <ip-NN>, <session-NN>, <id-NN> with the real value first.
let start = datetime(2026-11-05T23:06:00Z);
let end = datetime(2026-11-06T01:06:00Z);
let users = dynamic(["<user-08>"]);
let ips = dynamic(["<ip-76>"]);
let sessions = dynamic(["<session-91>"]);
let correlations = dynamic(["<id-937>"]);
union withsource=Table SigninLogs, AADNonInteractiveUserSignInLogs
| where TimeGenerated between (start .. end)
| where UserPrincipalName in~ (users)
    or IPAddress in (ips)
    or SessionId in~ (sessions)
    or CorrelationId in~ (correlations)
| project TimeGenerated, Table, UserPrincipalName, IPAddress, AutonomousSystemNumber, Location, AppDisplayName, ResourceDisplayName, ClientAppUsed, UserAgent, ResultType, ResultDescription, AuthenticationRequirement, ConditionalAccessStatus, SessionId, CorrelationId, UniqueTokenIdentifier
| order by TimeGenerated asc
```

**References**

- [Require device compliance with Conditional Access](https://learn.microsoft.com/en-us/entra/identity/conditional-access/policy-all-users-device-compliance)
- [What is device identity in Microsoft Entra ID?](https://learn.microsoft.com/en-us/entra/identity/devices/overview)

### 29. Low 30: SIL-005 Success on an unmanaged device

**User:** user-05 · **When:** 2026-11-06 06:10 UTC to 2026-11-06 06:50 UTC · **Confidence:** medium

user-05 signed in to Exchange Online from an unmanaged Unknown device.

user-05 signed in to Exchange Online from a device that is neither managed nor compliant (Unknown), 3 sign-ins from 6 Nov 2026 06:10 to 06:50 UTC (40 minutes). If your Conditional Access policies require compliant devices for this app, this sign-in shows a gap. Confirm whether unmanaged devices are allowed here.

**Why this score**

| | Points |
|---|---:|
| Base (low) | 30 |
| **Score (0–100)** | **30** |

**Evidence**

| | |
|---|---|
| Sign-ins | 3 (3 successes) |
| Time | 6 Nov 2026 06:10 to 06:50 UTC |
| Network | Hetzner (hosting provider) |
| Operating System | Unknown |
| Browser | Unknown |
| Managed | false |
| Compliant | false |
| Join Type | (blank) |

**Could also be**

- Personal phones allowed under a bring-your-own-device policy.
- Guest and contractor devices.

**Investigate (Microsoft Sentinel)**

```kql
// SIL-005 Success on an unmanaged device
// Generated offline by SignInLens. Review before running.
// Redacted: replace each <user-NN>, <ip-NN>, <session-NN>, <id-NN> with the real value first.
let start = datetime(2026-11-06T05:10:58Z);
let end = datetime(2026-11-06T07:50:40Z);
let users = dynamic(["<user-05>"]);
let ips = dynamic(["<ip-77>"]);
let sessions = dynamic(["<session-92>", "<session-93>", "<session-94>"]);
let correlations = dynamic(["<id-940>", "<id-943>", "<id-946>"]);
union withsource=Table SigninLogs, AADNonInteractiveUserSignInLogs
| where TimeGenerated between (start .. end)
| where UserPrincipalName in~ (users)
    or IPAddress in (ips)
    or SessionId in~ (sessions)
    or CorrelationId in~ (correlations)
| project TimeGenerated, Table, UserPrincipalName, IPAddress, AutonomousSystemNumber, Location, AppDisplayName, ResourceDisplayName, ClientAppUsed, UserAgent, ResultType, ResultDescription, AuthenticationRequirement, ConditionalAccessStatus, SessionId, CorrelationId, UniqueTokenIdentifier
| order by TimeGenerated asc
```

**References**

- [Require device compliance with Conditional Access](https://learn.microsoft.com/en-us/entra/identity/conditional-access/policy-all-users-device-compliance)
- [What is device identity in Microsoft Entra ID?](https://learn.microsoft.com/en-us/entra/identity/devices/overview)

## Informational

| Rule | User | When | Summary |
|---|---|---|---|
| SIL-007 | user-16 | 2026-11-02 10:20 UTC | user-16 signed in from Akamai (Private Relay), privacy relay, London, GB. |
| SIL-007 | user-16 | 2026-11-03 10:59 UTC | user-16 signed in from Akamai (Private Relay), privacy relay, London, GB. |
| SIL-007 | user-16 | 2026-11-04 10:08 UTC | user-16 signed in from Akamai (Private Relay), privacy relay, London, GB. |
| SIL-007 | user-16 | 2026-11-05 10:43 UTC | user-16 signed in from Akamai (Private Relay), privacy relay, London, GB. |
| SIL-007 | user-16 | 2026-11-06 09:58 UTC | user-16 signed in from Akamai (Private Relay), privacy relay, London, GB. |
| SIL-005 | user-07 | 2026-11-02 18:05 UTC | user-07 signed in to Microsoft Teams (desktop and mobile) from an unmanaged Ios device. |
| SIL-005 | user-10 | 2026-11-02 18:35 UTC | user-10 signed in to Microsoft Teams (desktop and mobile) from an unmanaged Ios device. |
| SIL-005 | user-04 | 2026-11-02 18:42 UTC | user-04 signed in to Microsoft Teams (desktop and mobile) from an unmanaged Ios device. |
| SIL-005 | user-11 | 2026-11-02 19:07 UTC | user-11 signed in to Microsoft Teams (desktop and mobile) from an unmanaged Ios device. |
| SIL-005 | user-06 | 2026-11-02 19:38 UTC | user-06 signed in to Microsoft Teams (desktop and mobile) from an unmanaged Ios device. |
| SIL-005 | user-01 | 2026-11-02 20:29 UTC | user-01 signed in to Microsoft Teams (desktop and mobile) from an unmanaged Ios device. |
| SIL-005 | user-05 | 2026-11-03 18:57 UTC | user-05 signed in to Microsoft Teams (desktop and mobile) from an unmanaged Ios device. |
| SIL-005 | user-14 | 2026-11-04 17:18 UTC | user-14 signed in to Microsoft Teams (desktop and mobile) from an unmanaged Ios device. |
| SIL-005 | user-03 | 2026-11-05 19:27 UTC | user-03 signed in to Microsoft Teams (desktop and mobile) from an unmanaged Ios device. |
| SIL-005 | user-02 | 2026-11-05 19:44 UTC | user-02 signed in to Microsoft Teams (desktop and mobile) from an unmanaged Ios device. |
| SIL-005 | user-08 | 2026-11-06 20:06 UTC | user-08 signed in to Microsoft Teams (desktop and mobile) from an unmanaged Ios device. |
| SIL-005 | user-16 | 2026-11-02 10:20 UTC | user-16 signed in to OfficeHome (Microsoft 365 web) from an unmanaged Ios device. |
| SIL-001 | 60 users | 2026-11-04 02:32 UTC | Error 50126: Wrong username or password. Seen 214 times for 60 users from Datacamp (CDN77), VPN provider. |
| SIL-001 | user-08 | 2026-11-05 23:40 UTC | Error 500121: The user didn't complete the MFA prompt (strong authentication failed). Seen 8 times for user-08 from OVHcloud (hosting provider). |
| SIL-013 | user-05 | 2026-11-03 18:57 UTC | user-05: first sign-in from network Vodafone UK (mobile network) and operating system Ios in the loaded data. |
| SIL-013 | user-14 | 2026-11-04 17:18 UTC | user-14: first sign-in from network Vodafone UK (mobile network) and operating system Ios in the loaded data. |
| SIL-013 | user-03 | 2026-11-05 19:27 UTC | user-03: first sign-in from network Vodafone UK (mobile network) and operating system Ios in the loaded data. |
| SIL-013 | user-02 | 2026-11-05 19:44 UTC | user-02: first sign-in from network Vodafone UK (mobile network) and operating system Ios in the loaded data. |
| SIL-013 | user-08 | 2026-11-06 20:06 UTC | user-08: first sign-in from network Vodafone UK (mobile network) and operating system Ios in the loaded data. |
| SIL-007 | user-13 | 2026-11-02 09:19 UTC | user-13 signed in from Zscaler (secure web gateway / zero-trust egress), London, GB. |
| SIL-007 | user-15 | 2026-11-02 09:43 UTC | user-15 signed in from Zscaler (secure web gateway / zero-trust egress), London, GB. |
| SIL-007 | user-13 | 2026-11-03 08:10 UTC | user-13 signed in from Zscaler (secure web gateway / zero-trust egress), London, GB. |
| SIL-007 | user-15 | 2026-11-03 08:37 UTC | user-15 signed in from Zscaler (secure web gateway / zero-trust egress), London, GB. |
| SIL-007 | user-15 | 2026-11-04 08:33 UTC | user-15 signed in from Zscaler (secure web gateway / zero-trust egress), London, GB. |
| SIL-007 | user-13 | 2026-11-04 13:13 UTC | user-13 signed in from Zscaler (secure web gateway / zero-trust egress), Amsterdam, NL. |
| SIL-013 | user-13 | 2026-11-04 13:13 UTC | user-13: first sign-in from country NL in the loaded data. |
| SIL-007 | user-15 | 2026-11-04 13:33 UTC | user-15 signed in from Zscaler (secure web gateway / zero-trust egress), Amsterdam, NL. |
| SIL-013 | user-15 | 2026-11-04 13:33 UTC | user-15: first sign-in from country NL in the loaded data. |
| SIL-007 | user-15 | 2026-11-05 09:19 UTC | user-15 signed in from Zscaler (secure web gateway / zero-trust egress), London, GB. |
| SIL-007 | user-13 | 2026-11-05 09:32 UTC | user-13 signed in from Zscaler (secure web gateway / zero-trust egress), London, GB. |
| SIL-007 | user-13 | 2026-11-06 08:27 UTC | user-13 signed in from Zscaler (secure web gateway / zero-trust egress), London, GB. |

## What the export can’t show

- Which Conditional Access policy applied: the export has the overall result only.
- Anything outside the loaded time range, or from logs that weren’t loaded.
- Whether the person behind a sign-in was the account owner. Findings describe patterns that are *consistent with* an attack; confirm with the user and other telemetry.

---

Not affiliated with or endorsed by Microsoft.
