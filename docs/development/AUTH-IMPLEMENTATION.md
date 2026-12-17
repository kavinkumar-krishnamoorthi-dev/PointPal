# Authentication implementation tracker

17 December 2026 · Authentication, business onboarding and FR-SET-04 account settings are implemented. The owner reported [19/19 manual passes](MANUAL-UAT.md) with no observations. Both onboarding paths have verified persistence. The owner [accepted v0.2.0 for development](RELEASE-ACCEPTANCE-v0.2.0.md). [Database and outbox recovery](ATLAS-RECOVERY-REMEDIATION.md) passed 362 executions across 287 distinct cases. PP-INFRA-002, PP-INFRA-003, PP-DIAG-001 and PP-DIAG-002 are closed for development. The [final resume report](FINAL-RESUME-REPORT.md) confirms both timed-out cases passed at their original deadlines, all four synthetic fixture consumers passed and the local outage recovery test passed. Final totals are 362 application executions and seven preflight cases. Both UAT business fingerprints remained consistent. PR #1 merged on 18 December IST. The [publication record](GITHUB-PUBLICATION-v0.2.0.md) records 351/351 executions on each of the PR and initial main runs and closes all ten development blockers.

## Stages and traceability

Routes are relative to `/api/v1`.

| Stage | Requirement | API operations | Collections | Status |
|---|---|---|---|---|
| 1. Authentication infrastructure | NFR-01, NFR-06 | GET /health, GET /health/ready, shared auth API conventions | Auth/onboarding validators and indexes, _pointpalMigrations | Implemented and verified locally |
| 2. Registration and email verification | FR-AUTH-01 | POST /auth/signup, /auth/verify-email, /auth/resend-verification | users, tenants, memberships, outlets, settings, authTokens, outbox, auditLogs | Signup, verification and resend reachable and tested. Worker verified through native Mailpit. |
| 3. Sessions and tenant access | FR-AUTH-02, FR-AUTH-04 | POST /auth/login, /auth/refresh, /auth/logout | users, tenants, memberships, refreshSessions, outlets, auditLogs | Restoration, tab coordination, logout and route protection passed owner UAT. |
| 4. Password recovery | FR-AUTH-03 | POST /auth/forgot-password, /auth/reset-password | users, tenants, memberships, authTokens, refreshSessions, outbox, auditLogs | Implemented and verified locally. |
| 5. Owner onboarding and browser integration | FR-AUTH-01..04, FR-SET-01..03, UAT-01, UAT-10 | GET /auth/onboarding, POST /auth/onboarding/complete, plus stages 2–4 | tenants, users, memberships, outlets, settings, refreshSessions, auditLogs | Protected prefill and completion power the four-step wizard and its authenticated recovery flows. |
| 6. Account settings | FR-SET-04 | GET/PATCH /auth/profile, POST /auth/change-password, GET /audit | users, tenants, memberships, refreshSessions, auditLogs | Implemented with personal account scope |

## Expected file changes

- Backend bootstrap and configuration in `backend/src/main.ts`, `backend/src/app.module.ts`, `backend/.env.example`, and new files under `backend/src/config/`.
- Model registration, schemas and versioned validators under `backend/src/database/`. Auth controllers, DTOs, guards and services under `backend/src/modules/auth/`, with shared tenant context and transport error handling under `backend/src/common/`.
- Tenant, outlet, settings, email and outbox module services. Keep signup and completion orchestration within the corresponding transaction.
- Angular entry, routes, shell and auth screens under `frontend/src/`, plus core session, interceptor, guard and cross-tab coordination.
- Dependency manifests and lockfiles, Compose for Mailpit, CI workflow, and backend/frontend/browser tests. Update the API contract and traceability when implementation reveals a discrepancy requiring review.

## Security acceptance criteria

- Signup commits one user, tenant, owner membership, outlet, settings and verification event. Unknown business fields remain absent. Verification enables login while business APIs stay gated until atomic completion.
- Argon2id hashes passwords. JWTs expire after 600 seconds and are verified against current user, tenant, membership, session, and auth version. Protected APIs derive tenant and outlet server-side.
- Refresh is opaque and hash-backed. Rotation preserves the original family expiry. Replay revokes the family. Logout revokes the current family and password reset revokes all families. Cookie-backed browser calls enforce trusted Origin and the CSRF header.
- Verification and reset tokens are purpose-bound and expiring. Use generic acknowledgements for resend and forgot-password. Encrypted delivery secrets have a separate key and are removed on delivery or expiry, including failed or unclaimed jobs.
- Responses follow OpenAPI status codes. Profile reads and edits return the numeric version required by the next edit. Logs and audit payloads omit credentials and link secrets.

## Test scenarios

| Layer | Scenarios |
|---|---|
| Unit | DTO allowlists and password bounds, normalized identity, token hashing and purpose, JWT expiry and claims, cookie attributes and clearing, Origin/CSRF handling, error redaction, onboarding conditional validation. |
| Replica-set integration | Atomic signup and forced rollback, concurrent duplicate email, migrations and index checks, one winner on simultaneous verification or reset, generic resend and rate limiting, outbox lease/retry/expiry cleanup, atomic onboarding and stale version, business access before and after completion, cross-tenant requests, refresh versus refresh/logout/reset, replay revocation, absolute family expiry, profile version conflicts and change-password revocation. |
| API contract | Explicit success status, request and response shapes, cookie and CSRF rules, onboarding conflict and gate responses, version round trip and generic recovery responses. |
| Browser and Mailpit | Signup and confirm-password feedback, resend and verify from Mailpit, login into onboarding, complete setup and enter dashboard, reload and open a second tab, refresh concurrently without accidental revocation, sign out and confirm protection, reset from Mailpit and prove prior sessions are invalidated. Check keyboard operation, errors and stale onboarding recovery. |

## Pending decisions and dependencies

- The proposed local rate limits are configured. Workflow implementations select policy and identity keys and control whether a failed attempt or every request increments the counter. In-memory counters reset on restart and have no shared quota across instances. Choose atomic shared counters and cooldowns, bounded retention, trusted proxy/IP handling and consistent account normalization before horizontal deployment. Keep public recovery responses generic and avoid permanent account lockouts.
- Signup uses Main Outlet, INR, Asia/Kolkata, INV, CN and Standard A4. April to March is a global financial-year convention. The schema has no purchase-return prefix field or dedicated terms-acceptance fields. The signup audit records acceptance with its event timestamp. Confirm future purchase return numbering and additional template choices separately.
- The migration found no legacy records in the local development database. On another database, resolve ambiguous onboarding records before applying any backfill.
- Define production encryption-key rotation and nonsecret outbox retention before deployment. The initial envelope supports one configured key under key ID `v1`. Choose and test browser coordination support against the target browser matrix.
- Public-release legal terms and versioned terms metadata and production business modules remain pending.

## Prompt 003 verification

- Both apps built and type-checked. The backend passed 17 unit and 7 integration tests. The integration suite used local `pointpal_test` and exercised migration idempotency, transaction commit and rollback, onboarding record validation, liveness and readiness, and SMTP and outbox persistence.
- After the test run, migration 001 applied to `pointpal_dev`. It installed nine validators, verified existing auth indexes without replacing them, and added only the migration tracking collection and its implicit `_id` index. Snapshot comparison found all 28 existing collections unchanged at the record level.
- OpenAPI conformance passed with 83 operations, 66 paths and 106 component schemas. The two pre-existing duplicate entries were removed and the readiness response was validated.
- Compose pins Mailpit v1.34.0. Docker was unavailable on the local host, so the same release was run natively on Windows with loopback bindings. Both the integration test and standalone SMTP smoke command found their synthetic messages in the Mailpit API. CI is configured to run the tests against Compose on GitHub-hosted Linux. Its first hosted run remains pending.
- The API reports 503 when the database is unavailable. If the first connection times out before MongoDB starts, restart the API after MongoDB becomes ready. A connected driver monitors the replica set and can recover from a subsequent transient disconnect.

## Prompt 004 verification

- Signup and onboarding tests run only against guarded `pointpal_test`. No migration, index change or data write was made to `pointpal_dev`.
- Signup returns 200 for valid new and duplicate requests, never issues credentials, and queues one encrypted verification token for the committed registration. The outbox contains the recipient and encrypted token. Prompt 005 adds an optional token reference and builds links from `PUBLIC_FRONTEND_URL` at delivery time.
- Onboarding completion supports the shipped Standard A4 template, optional business phone, optional six-digit PIN per address and conditional GSTIN format/state validation. Composition and attachment-backed templates remain unsupported. The API does not verify GST registration with an authority.
- In Prompt 004, both onboarding HTTP operations returned 401 before authorization was integrated. Tests exercise application ownership, scope and transaction checks directly.

## Prompt 005 verification and rollout

- Verification and resend are public POST operations with trusted-Origin checks when the header is supplied, no-store responses and no session issuance. Verification activates the pending user and tenant while onboarding stays incomplete. Resend returns a generic acknowledgement and atomically replaces prior links using a persisted cooldown and fenced job cancellation.
- The worker uses at-least-once SMTP attempts with one active send per process, a per-claim lease identifier, a bounded SMTP deadline and terminal secret cleanup. SMTP acceptance confirms handoff only. An in-flight obsolete message may arrive, but its token cannot activate the owner.
- Migration 002 was applied and rerun against guarded test databases. The development dry-run was clear. Migration 002 was subsequently applied in Prompt 006.
- Both synthetic Mailpit flows were exercised with explicit worker polls for deterministic tests. The timer and shutdown are covered separately. The email token is carried in a URL fragment. Prompt 009 owns the Angular capture, history cleanup and POST submission.
- Public-release follow-ups remain open. The PIN was previously specified as mandatory and is optional in the current onboarding contract. Terms acceptance needs a versioned metadata record. Purchase return numbering remains in the purchase module scope.
- The frontend `tar@7.5.24` tooling advisory remains open. The audit fixed-version floor is 8.0.2. Backend test tooling still has 18 moderate findings. No packages changed in Prompt 005. See the validation notes for advisory identifiers.

## Prompt 006 verification and session policy

- Login authenticates verified active owners and returns the current onboarding status. Ineligible accounts and incorrect credentials receive the same 401. Unknown accounts perform dummy Argon2id verification. Successful login clears process-local account failures while leaving IP quota intact.
- Each login creates one refresh family. Its original row uses the family ID as its primary key and stable JWT session claim. Rotated rows retain issuance authVersion, family ID and absolute expiry. Related eligibility writes are fenced during issuance. The protected-route primitive checks current eligibility and family state after validating the token.
- Concurrent refresh and lost-response replay revoke the affected family once the presented predecessor is recognized. There is no reuse grace period. Logout supports repeat requests with a recognized, unexpired cookie and does not require an access JWT. All three session routes enforce Origin and CSRF.
- Migration 002 and migration 003 are applied to the development replica set. Migration 003 extends the refreshSessions validator and reuses the existing unique, family, and TTL indexes. A versionless legacy row cannot authenticate.
- The Mailpit signup-to-logout flow, two-device isolation, replay, rate limits, and concurrency checks ran against guarded test databases. Existing CI commands include the new suites. A hosted CI run remains pending.

## Prompt 007 recovery verification and rollout

- Forgot-password and reset-password are reachable. Recovery requires the verified active owner eligibility used by login, with incomplete onboarding allowed. Generic responses share a minimum delay of 150 ms, and account and IP throttles apply before eligibility changes the outcome. Production requires shared rate-limit counters.
- Recovery links use a 256-bit, 15-minute reset-purpose token bound to the issuance authVersion. MongoDB serializes replacement cooldown and invalidation. Reset hashes the new password outside the transaction after preliminary eligibility, then repeats eligibility and token checks inside the transaction.
- The user write fence serializes the reset against login, refresh, rehash, account disablement and replacement. Reset increments authVersion and revokes all family rows, including the roots used to coordinate refresh and logout. A committed reset queues a link-free confirmation which cannot roll back the password if delivery fails.
- The unified worker routes auth.verify, auth.reset and auth.reset.confirmed jobs. Existing lease fencing, deadlines, retries and at-least-once semantics still apply. Reset tokens live in URL fragments and Prompt 009 owns browser capture and history cleanup. Prompt 008 owns full protected-route authorization.
- Migration 004 was applied to pointpal_dev after successful guarded test validation and a clean development dry-run. It extends two validators and reuses existing indexes. The frontend tar and backend test-tool advisories remain tracked.

## Prompt 008 authorization verification

- Actual Bearer requests use live session and identity validation. Owner permissions and the separate onboarding gate protect operation scope. Onboarding status and completion are now available through the HTTP contract.
- Scoped repository, related-record, bulk and join behavior is tested with isolated synthetic models and a test-only controller. No production business endpoints were added. Sensitive onboarding writes revalidate and fence their live security state in the MongoDB transaction.
- Verified logout and recovery invalidation through the actual protected-route guard. No new migration or production collection was required. Migrations 001?004 remain applied.
- The frontend tar advisory remains open. Current Angular 20 tooling parents require tar 7.x. The fixed floor is 8.0.2. npm suggests a newer major CLI and build tool requiring coordinated Angular and TypeScript updates. Keep that upgrade in a separate reviewed branch and re-run the lockfile audit and build. Backend test-tool advisories remain tracked.

## Prompt 009 frontend authentication

- Implemented the standalone authentication layout and seven lazy pages, typed API integration, protected-shell and onboarding-status navigation, browser session restoration and transactional cookie coordination via Web Locks. Keep JWTs in memory and use nonsecret state notices across tabs.
- Native Chrome and local Mailpit verified registration, verification, recovery, onboarding gates, same-tab read retries and real multi-tab session races against the guarded browser test database. The isolated test build contains the concurrent-read probe and production excludes it.
- Retain Angular 20. The compatible Karma and Jasmine toolchain replaced an initial Vitest trial with critical development advisories. The existing frontend tar remediation remains a separate coordinated upgrade before release.
- Approved legal terms and versioned terms metadata are public-release blockers. Prompt 010 addresses the PIN requirement and delivers the onboarding wizard.

### Prompt 010 business onboarding

FR-AUTH-01 and AC-AUTH-01 now have a four-step Angular wizard using GET /api/v1/auth/onboarding and POST /api/v1/auth/onboarding/complete. The backend retains its tenant, settings, outlet and audit transaction and session and membership fences. Migration 005 checks PIN format and preflights completed tenants. Account settings and audit history remain next. See the [business onboarding guide](BUSINESS-ONBOARDING-GUIDE.md).

### Prompt 010A dependency remediation

The backend driver security stage precedes FR-SET-04. See the [dependency security guide](DEPENDENCY-SECURITY.md) for compatibility, advisory closure and remaining test-tool risk.

### Prompt 011 account settings

FR-SET-04 account profile, authenticated password change and personal activity are implemented. See the [account settings guide](ACCOUNT-SETTINGS-GUIDE.md).

### Prompt 012 release hardening

The [release readiness record](RELEASE-READINESS.md) tracks the frontend archive-tooling blocker and verification status. Prompt 013 remains gated on release review.

## Prompt 012A isolated upgrade (2026-12-12)

The framework migration covers the existing FR-AUTH and FR-SET-04 implementation. Angular 21 and 22 use separate frontend dependencies from NestJS. No new business operation, permission, API contract or data migration was required. See the [upgrade report and integration gate](ANGULAR-UPGRADE-REPORT.md).

## Prompt 012B local integration (2026-12-12)

The auth, onboarding and account-management regression suite passed in the original Angular 22 workspace. All-device revocation, cross-tab rotation, lost responses, profile conflicts and account-scoped activity were included. See [integration verification](ANGULAR-INTEGRATION-REPORT.md).

## Proposed v0.2.0 development release

The [release preparation record](GITHUB-RELEASE-PREPARATION.md) tracks manual owner UAT, residual-risk decisions and hosted verification for the authentication milestone.

## 013-ATLAS-INIT (2026-12-14)

Sandbox migrations 001–005 were applied and verified in order using the reconciled `pointpal-migration-user` identity. No accounts were registered. Retire temporary access before startup.

The separate [Atlas initialization runner](ATLAS-INITIALIZATION-REPORT.md) consumes the original 001–005 validators and indexes for signup, verification, sessions, recovery and onboarding. It checks nine strict server validators and the five ordered ledger entries before enabling UAT. The runtime excludes the temporary credential. No authentication endpoint or onboarding rule changed. The 19 deferred validators are mandatory before their corresponding business writes. Application startup and synthetic account testing require separate approval.

## 013-ATLAS-UAT-FIX (2026-12-15)

[Investigation and test evidence](UAT-DEFECT-REPORT.md) · [Owner results and retest steps](MANUAL-UAT.md)

- PP-AUTH-001 remains open. A historical recovery complaint correlated to a 500. Safe failure classification and timing now cover POST forgot-password, reset-password and refresh. Outbox polling shares the classifier. Added a local reset lookup outage and recovery test, plus browser coverage of password change followed by recovery. No password or token policy change.
- PP-AUTH-002 remains open for owner confirmation. Added missing-cookie and refresh 500 browser cases. The uncertain marker deliberately prevents another rotation. Explicit login is the recovery path. No change to coordination, replay, revocation or CSRF enforcement.
- Runtime-only Sandbox inspection is blocked at TLS. Diagnostics are built locally and await an API restart after connectivity and preservation checks. No Atlas data changes, migration or permission changes were requested by this investigation.

## 013-ATLAS-UAT-RECOVERY · 16 December 2026

PP-INFRA-001 connectivity restored. Runtime TLS, scoped authentication and the read-only inventory passed. The API now runs the recovery, refresh and outbox diagnostics. Startup logs remained clean and readiness passed directly and through Angular. The existing owner and all document digests were preserved. See [validation](../VALIDATION.md).

PP-AUTH-001 remains open pending successful manual recovery and login. The historical request and mail delivery were confirmed. No completed reset was recorded. PP-AUTH-002 awaits the [Edge retest](MANUAL-UAT.md). Uncertain refresh responses still prevent automatic replay.

## 013-UAT-CLOSE · 16 December 2026

PP-AUTH-001 and PP-AUTH-002 closed on owner retest. A completed reset audit event corroborates recovery. Uncertain refresh still fails closed. PP-INFRA-001 closed with the original TLS interruption cause unknown. See the [dispositions](UAT-DEFECT-REPORT.md). Prior automation passed 350/350 executions. Closure used read-only service and Atlas checks, with no new authentication workflow or test account. Only the non-GST business was visible in Sandbox.

## 013-GST-VERIFY · 17 December 2026

The owner completed regular GST onboarding with a separate test account. The [read-only snapshot](../VALIDATION.md) resolved the prior discrepancy. One wholesale GST tenant and one retail non-GST tenant each had a verified owner, active owner membership, active outlet, settings and a matching completion event. The original settings and outlet retained their onboarding versions and predate the new registration. Final owner UAT remains 19/19. No application, contract or migration change was required.
