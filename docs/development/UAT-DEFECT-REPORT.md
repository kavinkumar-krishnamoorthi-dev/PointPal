# Authentication UAT investigation · 15 December 2026

**Closed · 16 December 2026.** The owner reported [19/19 passes](MANUAL-UAT.md) and no observations. The original round had 15 passes, one failure and three pending checks. These dispositions supersede the historical investigation and retest instructions.

## Recovery follow-up · 17 December 2026

[Remediation and regression evidence](ATLAS-RECOVERY-REMEDIATION.md) tracks PP-INFRA-002 (initial open recovery), PP-INFRA-003 (outbox availability), PP-DIAG-001 (driver and Mongoose classification) and PP-DIAG-002 (sanitized HTTP diagnostics). Local failure injection reproduced and verified the recovery paths. The original TLS trigger and individual HTTP 500 causes remain unknown. The earlier authentication dispositions stand.

## Closure decisions

| ID | Disposition | Evidence and remaining uncertainty |
| --- | --- | --- |
| PP-AUTH-001 | Closed after successful manual recovery | The owner confirmed recovery and login. The closure inspection found one completed reset audit event. The earlier snapshot had none. The original 500 remains unattributed. No automated password reset ran at closure. |
| PP-AUTH-002 | Closed after successful session and multi-tab retests | The owner confirmed restoration, concurrent tabs and logout protection. Normal 401 rejection signs out. With an uncertain rotation, PointPal blocks access and avoids blindly replaying the refresh cookie. The warning and explicit sign-in remain intentional. The original trigger is unknown. |
| PP-INFRA-001 | Active incident closed | Verified TLS, runtime grants, replica discovery, direct and proxied readiness and current API logs passed. The original cause of alert 80 remains unconfirmed. If it recurs, record time, readiness, member-level TLS results and sanitized diagnostics before restarting. Preserve certificate checks and restricted access. |

**Historical finding · 16 December — GST business persistence.** The owner confirmed submitting a separate GST business in this Sandbox. The [read-only counts](../VALIDATION.md) show one signup and one onboarding completion for the sole non-GST business. The submission outcome cannot be reconstructed from these records.

**17 December follow-up.** A separate GST retest and subsequent read-only checks confirmed both businesses and resolved the persistence question. The [recurring connectivity investigation](ATLAS-CONNECTIVITY-DIAGNOSTICS.md) identified a separate startup recovery defect. Neither historical HTTP 500 has an established cause. The authentication closures stand.

## Historical evidence before the successful retest

### PP-INFRA-001 · Atlas connectivity restored · 16 December 2026

The previous alert 80 occurred before authentication. Secure connectivity returned before the API restart. No specific Atlas setting, network event or local configuration change can be identified as the cause. DNS, TLS, runtime grants and the before/after inspection passed. See the [validation record](../VALIDATION.md).

The verified owner still has an active membership, a completed non-GST tenant, an active outlet and settings. Read-only Atlas evidence narrows PP-AUTH-001. On 15 December, the password change at 16:35:05 IST preceded the confirmation job completed at 16:35:08. The recovery request was audited at 16:39:02. The reset email job completed in one attempt at 16:39:07, consistent with Mailpit. There was no recorded password reset, subsequent confirmation, refresh replay or audit match for the original support reference. No reset token remains. TTL cleanup prevents inferring its earlier state. No unfinished delivery or encrypted delivery secret remained.

The evidence supports successful issuance and handoff for that request. The historical 500 still cannot be attributed to a particular route or transaction stage. Keep PP-AUTH-001 open until the owner completes recovery and signs in on the live Sandbox. PP-AUTH-002 remains pending owner confirmation. The protective warning for uncertain rotation is intentional.

The restarted API uses the tested diagnostics and a separate log directory. The original API logs retained their digests. The existing stopped Mailpit container started with a new inbox. Its earlier temporary database files remain in place and contain the verification, change and reset subject markers. No mail was imported or replayed. Use only a fresh link. On failure, correlate the new reference and IST time with the current API logs before any further restart.

## PP-AUTH-001 · High · Password recovery

The owner reported “PointPal is temporarily unavailable. Please try again.” Support reference `991d249e-b006-4d60-9016-5e8638ab2bf5` appears once in the running API's captured stderr. The original processes and mail were retained. Times below are IST on 15 December, from logs, Windows events and Mailpit metadata collected before synthetic testing.

| Time | Observation | Limit |
| --- | --- | --- |
| 16:02:18 and 16:35:08 | Mailpit received verification and password-change messages. | Message types alone do not identify an account. |
| 16:39:07 | Mailpit received a password-reset email. | A request progressed through issuance, outbox creation, decryption and SMTP delivery. No support-reference link to this message was recorded. |
| 16:39:34 and 16:40:01 | NetworkProfile event 4004. | Cannot establish a change in public IP or an Atlas access decision. |
| 16:39:42 onward | The authentication email worker began repeatedly reporting poll failures about eight seconds apart. Earlier isolated warnings were also present. | Consistent with a five-second poll plus three-second server selection timeout. No historical exception detail. |
| 16:39:49 and 16:40:01 | Two additional HTTP 500s. | Request identities unknown. |
| 16:41:18 | NestJS ApiErrorFilter recorded HTTP 500, INTERNAL_ERROR, with the reported reference. Poll failures also occurred at 16:41:11 and 16:41:19. | No subsequent password confirmation was visible in the initial mail snapshot. That cannot prove rollback. |

**Finding.** The Angular form displays this text for transport failure or 5xx. The reference establishes an API 500. A reset submission during a database outage is plausible. An additional forgot request or another failed operation cannot be excluded. The 131 seconds from SMTP receipt to the error do not by themselves suggest ordinary 15-minute expiry. Opening the fragment alone makes no password-change request.

The old filter logged status, generic code and message, and correlation ID. It omitted method, route, duration, exception, stack, MongoDB code and labels, transaction attempts, abort or commit result, and outbox linkage. There is no matching browser trace. **The exact step, whether credentials changed, and the historical root cause remain unconfirmed.**

### Historical connectivity failure · 15 December

- Direct and proxied liveness succeed while readiness returns 503. The running API had no established database socket. A separate runtime-only, guarded read failed with MongoServerSelectionError and a network error on each member.
- SRV returned three members. All three accepted TCP and returned TLS internal-error alert 80 before authentication. Certificate verification remained enabled. This prevents live permission, index, BSON, validator, ledger, audit, session, outbox and user checks. No finding of bad credentials, duplicate keys or an Atlas write rejection follows from this failure.
- Check the approved network against the existing restricted project access list and confirm Sandbox availability with the owner. See [MongoDB Atlas connection troubleshooting](https://www.mongodb.com/docs/atlas/troubleshoot-connection/). The alert does not establish the cause. Do not widen access, disable TLS verification or rotate credentials based on this signal.

### Code review and isolated reproduction

1. For an onboarded local fixture, change the password, request recovery, follow the latest Mailpit fragment, submit matching replacement fields, sign in and reload. Expect a generic request acknowledgement and a single successful reset. Angular removes the fragment from the URL and keeps confirmation out of the payload.
2. In the guarded recovery integration fixture, inject a driver network failure into the first reset token lookup. Expect a private failure, no confirmation job and a still-eligible link. The API returned the same generic 500 class as the incident. A subsequent explicit submission and login succeeded. This simulates a pre-transaction outage only. A commit with a lost response would have different effects.
3. Review covered `recovery.controller.ts`, `recovery.service.ts`, DTO limits, `account.service.ts`, recovery mail and worker code, the transaction coordinator, Mongoose definitions, migration validators and indexes, and Angular `auth-form.ts`. Unknown, ineligible and cooldown-suppressed requests share the generic acknowledgement and timing floor. IP and account controls remain active. Replacement invalidates prior reset links and cancels obsolete mail. Delivery secrets are encrypted separately from token hashes and scrubbed after delivery or expiry.
4. Eligibility requires reset purpose, unconsumed, uninvalidated, unexpired state, current identity and integer auth version. The service checks again inside a primary snapshot transaction after Argon2id hashing. Consumption, credential and version update, revocation, audit and a link-free confirmation job commit together with majority writes. Driver transaction retries apply. SMTP runs separately. Change and reset confirmations have distinct deduplication keys. No incompatible write was identified against the local migrated models. A bad or stale link normally gives 400, throttling gives 429.
5. The API retains no-store, framing, MIME and referrer protections. Reset only clears a presented refresh cookie belonging to the affected account. Recovery uses the public or single-use token contract. No additional automatic reset attempt was added.

## PP-AUTH-002 · Session warning

**Expected safety behavior when rotation is uncertain.** The historical trigger remains unknown. A shared cause with PP-AUTH-001 has not been established.

| Condition | Expected handling |
| --- | --- |
| No cookie, expired, revoked or invalid session, stale auth version, or detected reuse returning 401 | Sign out quietly. Reuse revokes the family before rejection. A successful logout or password change signs out. Reset prompts revalidation of active sessions. None independently implies this warning. |
| Lost response, non-401 refresh failure including 500 or Origin/CSRF rejection, or invalid successful response | Mark rotation uncertain. Show the reported warning, block protected access and require explicit login. A rejected request may never have rotated a cookie, but replaying an uncertain one is unsafe. |
| Pending marker still unresolved after coordination, or existing uncertain marker | Fail closed even on reload without another rotation. |
| Web Locks or storage unavailable, or sign-out unconfirmed | Separate coordination or sign-out notice. |

The Angular session store, interceptor and cookie coordinator share in-flight refresh and serialize cookie operations under the same-origin Web Lock. Storage notices coordinate tabs. The interceptor limits retries to eligible reads. NestJS validates trusted Origin and CSRF on cookie operations and rotates hashes in a transaction with a fixed family expiry. A missing cookie due to attributes alone would ordinarily take the 401 path. No original Edge cookie, marker, replay audit or refresh response was inspected. Do not infer a browser-specific bug or discard site data to hide the warning.

### Narrow correction and security

The confirmed defect in **diagnostic coverage** was that different failures produced indistinguishable logs. The backend now logs method, an allowlisted route, elapsed milliseconds and a bounded failure category for forgot, reset and refresh 5xx responses. Worker poll warnings use the same classifier. Only numeric MongoDB codes and selected driver labels are included when available. A label alone does not prove a retry. Messages from exceptions, stack traces, arbitrary labels, query strings, headers, bodies and personal data are excluded. Unknown failures stay unclassified. Historical detail cannot be reconstructed.

Changes are confined to `backend/src/common/http.ts`, `backend/src/common/failure-diagnostics.ts`, `backend/src/modules/auth/auth-email-worker.ts`, `backend/test/recovery.integration.test.cjs`, `frontend/test/browser/auth.spec.cjs` and the listed UAT records. No authentication policy, API response, dependency, schema, migration or user interface changed.

## Original validation and recovery plan · 15 December

The [validation record](../VALIDATION.md) details 120 backend unit, 95 integration, 35 Angular and 100 browser executions, all passing. Each of Edge, Chromium, Firefox and WebKit completed 25 cases. Local password change followed by recovery, Mailpit delivery, login and reload succeeded. A synthetic refresh 500 reproduced the warning and suppressed automatic replay after reload. Explicit login recovered. A missing cookie produced 401 without that warning. The existing lost-response, parallel-tab, logout and revocation tests also passed.

The running API and Angular server were left in place. The TLS failure was independent of the API process, and a cold start could lose the running client's opportunity to reconnect. The new diagnostics are built but **not active in that process**. Mailpit was healthy. The original 39 messages were still present. Synthetic tests used local test collections and local mail only. Development database record and schema digests matched the saved baseline. No command targeted Atlas for writes, changed credentials or applied Sandbox migrations. Remote preservation cannot be independently attested while disconnected.

1. Confirm network and Sandbox availability. Verify TLS and retry the guarded runtime-only read. Confirm scope, 28 application collections plus the ledger, 86 indexes, nine validators and migrations 001–005. Review only redacted recovery request, reset, revocation, replay and mail event metadata. Expired token rows may already have been removed by TTL. Keep a protected comparison baseline.
2. Once connected, restart only the PointPal API using the supported start command. Check both readiness URLs, runtime connections, sanitized logs and unchanged owner, business and schema state. Keep the 19 deferred validators gated.
3. Follow the [Edge retest procedure](MANUAL-UAT.md) with the owner. Request a fresh link. Record the action and safe support reference on recurrence. A new persistent Atlas fixture or automated Atlas write reproduction needs separate approval.
