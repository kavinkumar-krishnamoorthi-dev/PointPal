# PointPal v0.2.0 manual acceptance checklist

17 December 2026 · **Final owner UAT — 19 passed, 0 failed, 0 pending.** The owner reported no final observations. Both onboarding paths now have persisted Sandbox evidence. Release acceptance is separate.

The dashboard is a development placeholder. This round covers access, onboarding and account management. Billing, inventory posting, GST calculations and statutory compliance are outside this round.

## Final owner results · 16 December 2026

| Owner check | Round 1 | Final |
| --- | --- | --- |
| Registration | Pass | Pass |
| Form validation | Pass | Pass |
| Email verification | Pass | Pass |
| Login | Pass | Pass |
| Business information | Pass | Pass |
| Non-GST onboarding | Pass | Pass |
| GST onboarding | Pending | Pass |
| Dashboard access | Pass | Pass |
| Session restoration | Pending | Pass |
| Multi-tab session | Pending | Pass |
| Logout and route protection | Pass | Pass |
| Profile management | Pass | Pass |
| Password change | Pass | Pass |
| Password recovery | Fail | Pass |
| Activity history | Pass | Pass |
| Desktop layout | Pass | Pass |
| Mobile layout | Pass | Pass |
| Error messages | Pass | Pass |
| Overall usability | Pass | Pass |

### GST clarification and successful retest

- **16 December.** The owner clarified that a separate GST business had been submitted to this Sandbox. The first read-only inspection found only the completed non-GST business. The GST pass was recorded as owner evidence pending verification.
- **17 December.** The owner completed regular GST onboarding with a separate test account. The [read-only verification](../VALIDATION.md) confirmed one wholesale GST business and one retail non-GST business, each with its own verified owner, active membership, outlet, settings and matching completion audit. The original configuration predates the new tenant. This resolves the persistence question. The earlier submission outcome remains unknown.

Case 06B now has independent persistence evidence. The retest confirms an existing check in the 19-case total. The numbered checklist below is a reusable procedure and groups checks differently.

## Historical owner results and retest procedure · 15–16 December

These 19 owner checks group the numbered scenarios below differently. Keep this first result intact and record retests separately.

- **15 passed** — Registration, form validation, email verification, login, business information, non-GST onboarding, dashboard access, logout and route protection, profile management, password change, activity history, desktop layout, mobile layout, error messages and overall usability.
- **1 failed** — Password recovery (PP-AUTH-001, high).
- **3 pending** — GST onboarding, session restoration and multi-tab session coordination. PP-AUTH-002 is a warning under investigation.

PP-INFRA-001 connectivity checks passed. See the [defect investigation](UAT-DEFECT-REPORT.md). Recheck both readiness URLs before testing. Use Edge and the same localhost origin. Mailpit started with a fresh inbox. Keep results separate from round 1.

1. For PP-AUTH-001, request one fresh link at [Forgot password](http://localhost:4200/auth/forgot-password) for the existing owner. Check the generic acknowledgement. Open the newest matching reset email in [Mailpit](http://localhost:8025). Follow the link within 15 minutes and confirm that the fragment disappears. Enter and confirm the new password, submit once and verify the success notice, confirmation email, rejection of previous sessions and fresh login. Stop on a server error.
2. For PP-AUTH-002, reload the dashboard during the valid session. Open a second tab in the same profile, reload both together and confirm continued access. Log out in one tab and confirm both lose access, including after reload. Record the exact step if a restoration warning appears. Avoid clearing site data before recording evidence.
3. Record IST time, Edge version, step, tab count, HTTP method, path without query or fragment, status and support reference if available. Never share network exports, headers, payloads, links or credentials. Leave GST onboarding pending until an approved separate fixture is available.
4. For GST case 06B use a separate approved synthetic owner and browser profile. Verify the email, select regular GST and wholesale, enter the approved matching state and GSTIN fixture, review both addresses, complete onboarding and check dashboard access. Preserve the existing non-GST business.

## Before testing

- [ ] Record the date, browser version, viewport and tester initials. Mark each case Pass, Fail or Blocked. For a failure, record the case number, steps, expected and observed behavior, and any safe support reference. Exclude passwords, cookies, tokens, full email links and personal data from evidence.
- [ ] Check [API readiness](http://localhost:3000/api/v1/health/ready) and [proxied readiness](http://localhost:4200/api/v1/health/ready). Both should return HTTP 200. Keep [PointPal](http://localhost:4200/auth/login) and [Mailpit](http://localhost:8025) open. Use the Angular origin for all browser workflows. [Swagger](http://localhost:3000/api/docs/) is read-only.
- [ ] Use two distinct synthetic businesses and unused addresses ending in `@example.test`. Use a separate browser profile for each business so logout and refresh tests share cookies only within the intended profile. Use approved fictional address and GSTIN fixtures. Never use live business data, external email delivery or real customer identifiers.
- [ ] Use case A for unregistered retail and B for regular GST wholesale. Repeat cases 01–06 for each. Onboarding completes once per tenant. If no approved synthetic GSTIN is available, mark the successful regular GST branch blocked and record the validation results separately.

## Manual cases

| Done | ID | Action | Expected result |
| --- | --- | --- | --- |
| [ ] | 01 | Signed out, open `/dashboard`, `/onboarding` and `/settings/account` directly. Use Back and reload. | Login appears without protected data or a flash of business content. |
| [ ] | 02 | Open [signup](http://localhost:4200/auth/signup). Leave fields blank, use whitespace for names, an invalid email, an 11-character password, mismatched confirmation and unchecked terms. Correct each error. | Field messages identify the problem. Focus and keyboard navigation work. Invalid submission stays on the form. New passwords accept 12–128 characters. |
| [ ] | 03 | Submit valid business name, owner name, email, password, matching confirmation and terms. Retry the same email. Try signing in before verification. | Check-email acknowledgement is generic, including the duplicate. One owner and business are created. Unverified login grants no session. |
| [ ] | 04 | Locate the verification email in Mailpit. For one business, request a replacement before verifying. Try the old link, then confirm with the newest link. Reuse the confirmed link. | Resend is generic and rate limited. A superseded or consumed link cannot activate the account. The latest valid link works once within 24 hours. The business remains incomplete. |
| [ ] | 05 | Try one incorrect password, then sign in with the verified account. Open the dashboard directly before completing setup. | Invalid credentials show a generic error. Valid login and attempts to enter the business shell route to onboarding. Owner details are read-only. |
| [ ] | 06 | Enter business address, city, State/UT and PIN. Try an invalid PIN and a leading zero. Follow A or B below. Confirm Main Outlet and its address, invoice and credit prefixes, and price tier. Review, edit a field and complete once. | Both addresses need valid six-digit PINs. Review preserves edits. Setup finishes at the dashboard. No invoices, counters, stock or payments are created. |
| [ ] | 06A | Choose unregistered and retail. Switch from regular GST after entering a draft GSTIN. Explicitly reuse the business address. | GSTIN is omitted for the unregistered business. Review shows the selected tier and matching addresses. |
| [ ] | 06B | Choose regular GST and wholesale. Try a blank GSTIN, a malformed value and a mismatched state prefix. Then use the approved matching fixture and a separate outlet address. | Invalid values block progression. The valid GSTIN is normalized to uppercase. Review shows both addresses and the wholesale tier. |
| [ ] | 07 | Reload `/dashboard`. Revisit `/onboarding`. Navigate to My profile. | The signed-in shell and dashboard placeholder load. Completed setup cannot be submitted again. Profile shows the correct owner and business. |
| [ ] | 08 | Reload a protected page and open it in a second tab of the same profile. Leave both open beyond the 10-minute access lifetime, then navigate in both tabs together. | Session restoration and rotation succeed without a redirect loop, false replay warning or cross-business data. The 14-day family lifetime is absolute. |
| [ ] | 09 | Sign out in one tab. Revisit protected routes in both tabs and use Back. Check the other business in its separate browser profile. | Both tabs sharing the session lose access. The other business is unaffected. Signing in again works. |
| [ ] | 10 | At `/settings/account`, save an unchanged name, try a blank name and then save a new synthetic Unicode name with surrounding spaces. Reload and check another tab. | The name is trimmed and persists. Email and business identity remain unchanged. A no-op creates no profile event. A stale save must not silently overwrite a newer version. |
| [ ] | 11 | At `/settings/account/security`, try a wrong current password, reuse of the current password and mismatched confirmation. Then change to a valid new password. | Invalid attempts show actionable errors. Success signs out existing sessions. Mailpit receives a link-free confirmation. The old password fails and the new password works. |
| [ ] | 12 | From [Forgot password](http://localhost:4200/auth/forgot-password), request recovery for an unknown synthetic address and then the verified owner. Follow the latest Mailpit link, reset within 15 minutes and try the link again. | Both requests give generic responses. Only the eligible owner receives a reset link. Reset works once, invalidates prior sessions and sends a confirmation. Sign in with the replacement password. |
| [ ] | 13 | Open `/settings/account/activity`. Inspect newest events, reload, and load more if offered. Compare the other owner in the separate profile. | Personal events appear newest first in India time. No secrets, unrelated users, repeated pages or routine refresh events appear. |
| [ ] | 14 | Repeat navigation, field errors, review and account screens at desktop, tablet and phone widths. Use keyboard only and check password visibility controls. | Labels, errors, buttons and focus remain visible. No clipped controls, unintended horizontal scrolling or obscured actions. |

## Expected Atlas changes after approval

Use this map to interpret observations. Manual testers need no database credentials. Any later inspection should be read-only. Rows below describe successful, eligible operations. Invalid requests should not create business records.

| Workflow | New records | Updates to existing records |
| --- | --- | --- |
| Registration | One each in `users`, `tenants`, `memberships`, `outlets`, `settings`, `authTokens`, `outbox` and `auditLogs` | User and tenant start pending with incomplete onboarding. Duplicate signup adds nothing. |
| Verification resend | Replacement `authTokens`, `outbox` and `auditLogs` | `users` resend time, earlier verification tokens and queued messages as applicable. |
| Confirm email | `auditLogs` | `users` and `tenants` activate. `authTokens` is consumed and superseded tokens invalidated. Pending verification mail in `outbox` is cancelled. |
| Login | Root `refreshSessions` record and `auditLogs` | Identity timestamps described below. |
| Restore or rotate | Successor `refreshSessions` record when refresh is needed | Prior token points to its replacement in the same family. Normal refresh adds no activity event. Replay revokes the family and adds `auditLogs`. |
| Complete setup | `auditLogs` | `settings`, `outlets` and `tenants` change together, including versions and completed status. |
| Sign out | `auditLogs` for a newly revoked family | Relevant `refreshSessions` are revoked. |
| Edit profile | `auditLogs` for a meaningful edit | `users` name and version. |
| Change password | Confirmation in `outbox` and event in `auditLogs` | `users` credential and versions, all `refreshSessions`, outstanding reset `authTokens` and pending recovery mail as applicable. |
| Eligible recovery request | Reset `authTokens`, `outbox` and `auditLogs` | `users` cooldown, prior reset tokens and queued reset mail. |
| Complete reset | Confirmation in `outbox` and event in `auditLogs` | `users` credential and versions, consumed or invalidated `authTokens`, revoked `refreshSessions` and obsolete queued mail. |
| Dashboard, profile or activity reads | None for the read itself | A separate background session refresh can rotate credentials. |

Login, refresh, recovery and authorized account mutations can also update timestamps on `users`, `memberships` and `tenants` to recheck access transactionally. Protected mutations can advance the root `refreshSessions` version. The worker updates `outbox` delivery state and clears encrypted delivery secrets after delivery or expiry. TTL cleanup can remove expired token or session records. Activity history shows selected personal events.

The five entries in `_pointpalMigrations` should remain unchanged. The other 19 application collections must remain empty until their business modules install and test versioned server validators. Report discrepancies without deleting or repairing data.

## Evidence for future runs

Record passed, failed and blocked case IDs, the date and a sanitized issue reference. Treat unexpected cross-tenant access, exposed secrets or external email as stop conditions. Leave the Sandbox intact for review.
