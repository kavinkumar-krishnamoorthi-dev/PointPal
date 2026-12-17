# Validation

## 013-FINAL-MERGE · 18 December 2026 IST

[PR #1](https://github.com/kavinkumar-krishnamoorthi-dev/PointPal/pull/1) merged as `c28e6c884cbd36a472fe6f252c4c4ee04e58819d` with the feature tree unchanged. Both the PR and the [initial main run](https://github.com/kavinkumar-krishnamoorthi-dev/PointPal/actions/runs/50126774676) passed 351/351 executions each. The [publication record](development/GITHUB-PUBLICATION-v0.2.0.md) separates these runs from the local 369/369 and manual 19/19. All three npm installations in each hosted run passed preflight. PP-CI-001 is closed. The final documentation revision still requires its own hosted run before tagging.

## 013-FINAL-RESUME · 17 December 2026

**Local candidate passed.** The [resume report](development/FINAL-RESUME-REPORT.md) records 369/369 executions across 294 distinct cases. Both focused retries and post-cleanup repeats are excluded. All builds, type checks, 83 operations, 66 paths, 109 schemas, 96 distinct local references, traceability and migration dry run passed. Production audits remained clean. The same 23 moderate development findings remain accepted. Atlas matched the private UAT baseline and services returned to readiness. The publication inventory contains 181 files. PP-ENV-001 and PP-SEC-001 are closed. PP-CI-001 passed locally. Actual hosted verification awaits publication.

## 013-FINAL-UNBLOCK · 17 December 2026

**Blocked on sustained commit headroom.** [Resource and publication review](development/FINAL-VALIDATION-UNBLOCK-REPORT.md) records seven passing npm preflight tests, two successful check-only invocations, workflow structure checks and the complete GSTIN exclusion scan. The earlier 362 executions and 19/19 owner UAT remain historical evidence. The seven additional tests alone cannot establish a new candidate total. The two earlier integration timeouts remain under investigation. No test deadline was changed.

## 013-ATLAS-REMEDIATION · 17 December 2026

**Passed for development.** [Recovery and diagnostic evidence](development/ATLAS-RECOVERY-REMEDIATION.md) supersedes the remediation hold below. The guarded loopback fault test verified unavailable startup, 503 to 200 readiness recovery without restart, independent liveness, two further outages, interrupted lease recovery, stale settlement rejection and no replay of the failed signup.

- 131 backend unit, 96 local replica-set integration and 35 Angular unit tests passed. All 25 browser workflows passed on Chromium, Firefox, WebKit and Edge. The final matrix totals 287 distinct tests and 362 passing executions, up from 350. This excludes interrupted and repeated runs. The report preserves the Windows memory interruption and Firefox timeout history.
- Both builds, backend and frontend type checks, OpenAPI and exact traceability passed. The contract has 83 operations, 66 paths, 109 schemas and 96 distinct local references. The local migration dry run found zero blockers. Production dependency audits returned zero findings. Full audits still report five frontend and 18 backend moderate findings.
- After the controlled development restart, liveness and both readiness paths returned 200. Mailpit HTTP and SMTP passed. All three members passed TLS and discovery. Runtime scope, projected records and approved schema matched across the restart. There were no pending initialization operations or unexpected worker failures. No Atlas fault injection, schema change or synthetic registration ran.
- The earlier owner UAT remains 19/19. No clean dependency installation, hosted run, publication or deployment occurred.

## 013-ATLAS-DIAGNOSTICS · Final release investigation · 17 December 2026

**Remediation required.** See the [incident timeline, evidence and recovery tests](development/ATLAS-CONNECTIVITY-DIAGNOSTICS.md). The API previously remained disconnected after fresh clients could reach Atlas. Source and build inspection confirmed the missing initial retry. An isolated disconnected Mongoose read reproduced the worker’s `unclassified` category. The historical HTTP route, exception, transaction outcome and relationship to the poll remain unknown.

Fresh liveness, readiness and Angular proxy checks passed. Mailpit HTTP and SMTP responded. Three members passed DNS discovery, TCP, TLS and replica-set checks. The runtime identity and scope matched. The probe returned all 57 checkouts. Both tenant configurations, their owners and completion events matched the GST verification below. The schema matched all 29 collections including the ledger, 86 indexes, nine validators and migrations 001–005 with zero pending operations.

No service was restarted or database record changed during this review. The owner’s 19/19 UAT and prior 350/350 regression are existing evidence. Candidate tests, builds, audits and hosted checks were not rerun. The [development acceptance](development/RELEASE-ACCEPTANCE-v0.2.0.md) records the approval scope.

## 013-GST-VERIFY · 17 December 2026

**Passed.** The owner completed a separate GST retest. The [final result](development/MANUAL-UAT.md) remains 19/19. This supersedes the 16 December persistence discrepancy while retaining that snapshot below. No test account, application write, migration or schema change was made by the verifier.

| Read-only check | Result |
| --- | --- |
| Application | Backend liveness, direct readiness and Angular proxy readiness returned 200. The active API had connections to all three Atlas members. Mailpit HTTP returned 200 and SMTP greeted with 220. |
| Runtime | The permanent identity authenticated against the pinned Sandbox with database-scoped grants. All three TLS 1.3 certificate chains and hostnames verified. SRV, TXT, replica set and primary matched. |
| Snapshot | An explicitly aborted read-only snapshot counted two users, two active completed tenants, two owner memberships, two active outlets, two settings documents and two onboarding completion audits. The two owners were distinct, verified and active. Each tenant ID linked exactly one owner membership, outlet and settings document. Both signup and completion actors and targets matched the owner and tenant. Each audit showed the transition to complete and matched the saved version. |
| GST retest | One regular registration, wholesale tier, valid 15-character GSTIN structure and matching business State/UT code. Both business and outlet had required Indian address fields, recognized State/UT codes and valid six-digit PIN format. These are PointPal format checks only. No external GST registration or postal lookup was performed. |
| Original business | One unregistered retail tenant with GSTIN absent. Its distinct settings and outlet remain at version 2. Their last-update timestamps coincide with its original onboarding and precede creation of the GST tenant. This supports preservation without a previous field-by-field snapshot. |
| Shared settings | Both businesses passed the completion validator with required PINs. Each stores INV and CN prefixes, INR, Asia/Kolkata and Standard A4. April–March is fixed by the [onboarding design](development/BUSINESS-ONBOARDING-GUIDE.md) and shown in the wizard. There is no per-tenant financial year field. |
| Inventory | Compared live namespaces, collection options, validators, ordered index keys and constraints, and ordered ledger entries with the approved plan in memory. Found 28 application collections, one ledger, 29 automatic plus 57 secondary indexes (86 total), nine strict validators, migrations 001–005 applied and zero pending operations. The 19 deferred validators remain prerequisites for writes in their modules. |

The earlier submission outcome is unknown. The current GST signup and completion occurred after service recovery. The previous 350 passing regression executions and dependency audits were not rerun for this read-only review. See the [release acceptance report](development/RELEASE-ACCEPTANCE-v0.2.0.md).

Git whitespace checks and the eight-document link and formatting review passed. The scan found no configured secrets or selected credential patterns in 169 working files or 523 local Git objects, and no full GSTIN patterns in the reviewed documents. The runtime environment file remained ignored and untracked. HEAD and staging were unchanged. Only the eight requested documents changed.

## Authentication UAT closure · 16 December 2026

**Owner evidence.** [All 19 manual checks passed](development/MANUAL-UAT.md) with no final observations. Round 1 remains recorded as 15 passed, one failed and three pending. PP-AUTH-001, PP-AUTH-002 and the active PP-INFRA-001 incident are closed. See the [dispositions](development/UAT-DEFECT-REPORT.md) and [release acceptance report](development/RELEASE-ACCEPTANCE-v0.2.0.md).

**Prior automation.** The latest regression passed 350/350 executions (120 backend unit, 95 integration, 35 Angular unit and 25 each in Edge, Chromium, Firefox and WebKit). Closure did not rerun those tests, builds, installs, benchmarks, migrations or hosted CI.

| Fresh check | 013-UAT-CLOSE result |
| --- | --- |
| Readiness | Direct liveness and readiness, proxied readiness, login and recovery HTTP routes returned 200. Mailpit HTTP 200 and SMTP 220. The restarted API had nine database sockets across the three Atlas members and no repeated database or poll failures in the inspected logs. |
| Atlas | Pinned TLS 1.3 and hostname verification passed on all three members. Replica discovery and database-scoped runtime identity matched. Exact metadata matched the migration plan with 28 application collections plus the ledger, 29 automatic and 57 secondary indexes, nine strict validators and 001–005 applied. The 19 deferred collections remained empty. |
| Owner data | One verified owner linked to an active membership, completed non-GST tenant, outlet and settings. One completed reset audit, zero replay audits, zero unfinished outbox jobs and no retained delivery secrets. |
| GST reconciliation | The owner confirmed a separate GST submission to this Sandbox. Independent read-only snapshots counted one tenant and one settings document in total, zero regular and zero composition registrations, one signup, one verification and one onboarding completion. No records for another tenant appeared in the checked related collections. The GST business cannot be confirmed. No database repair, account creation or deletion was attempted. |
| Dependency audits | Both npm production audits exited 0 with zero entries. Full audits exited 1 with five frontend and 18 backend moderate package entries. No high or critical project entries. Normal user npm 11.14.1 bundles tar 7.5.13. Node distribution npm 10.9.9 bundles tar 7.5.22. These are separate from project lockfiles. |
| Repository | Read-only listing of origin found zero heads and tags. Git whitespace checks passed for the working tree and index. All nine review documents passed local link and whitespace checks. No configured credential or selected secret-pattern matches among 169 working files and 514 Git objects scanned. No sensitive file-path hits. The runtime environment file was ignored and untracked. Nothing staged. Pattern scans cannot rule out every secret. |

## Earlier verification history

The original v0.2.0 preflight rechecked both dependency trees and audits, strict TypeScript projects, OpenAPI, exact traceability and the development migration ledger. The [release preparation record](development/GITHUB-RELEASE-PREPARATION.md) preserves the earlier 296-execution baseline.

## Authentication documentation amendment

- OpenAPI 3.0.3 parses as strict YAML with unique mapping keys. It has 82 operations, 65 paths and 106 component schemas, up from 79, 62 and 104 respectively.
- All 93 distinct local references resolve. Operation IDs are unique, and all 82 method/path pairs match API traceability.
- Targeted checks covered auth POST success responses, browser CSRF headers, JWT expiry, signup payload and password limits, numeric profile and onboarding versions, and preservation of non-auth path definitions.
- The FRD, HLD, LLD, DDD and OpenAPI were reviewed together for the onboarding gate, conditional fields, session and token lifetimes, replay handling, revocation and email delivery lifecycle.
- A static check found duplicate `lines` entries in the existing `invoicesInput` and `purchasesInput` required lists. These are unchanged from the baseline. Full OpenAPI conformance validation remains pending.
- This stage made documentation and contract changes only. Runtime tests, migrations, Mailpit and CI changes are pending implementation.

## Revision history

- Foundation baseline. Static checks recorded 28 collection models, 79 operations, 62 paths and 104 schemas with resolved local references. Runtime checks were pending in the authoring environment.
- 2026-12-08. Updated counts and recorded authentication contract checks and existing conformance findings.
- 2026-12-08. Recorded Prompt 003 implementation verification below.
- 2026-12-08. Recorded Prompt 004 signup, onboarding and dependency review.
- 2026-12-08. Recorded Prompt 005 verification, resend, and outbox worker results.
- 2026-12-08. Recorded Prompt 006 login, refresh rotation and logout verification.
- 2026-12-09. Recorded Prompt 007 password recovery and credential revocation verification.
- 2026-12-09. Recorded Prompt 008 Bearer authorization, onboarding and tenant isolation verification.
- 2026-12-09. Recorded Prompt 009 Angular authentication and browser verification.

## Prompt 003 infrastructure results

| Check | Executed result |
|---|---|
| Environment | Windows, Node 22.23.5, npm 10.9.9, Angular 20.3.36, NestJS 11.2.12, Mongoose 8.24.12. Local MongoDB reported writable `rs0`. |
| Installation and compilation | Both tracked lockfiles passed `npm ci`. Angular and NestJS builds and TypeScript checks passed. |
| Backend tests | 17 unit tests and 7 integration tests passed. Integration used `pointpal_test` on the local replica set. The checks covered transaction commit and rollback, migration idempotency, BSON schema validation, plaintext exclusion from outbox persistence, liveness, ready and disconnected cases, and SMTP receipt. |
| Development migration | Dry run had no incompatible records and no missing indexes. Applied migration 001 to nine collections after test validation. The original 28 collections contained zero records at verification and remained unchanged. The only new collection and index were `_pointpalMigrations` and its implicit `_id` index. |
| Startup | The built API started against `pointpal_dev`. Liveness, readiness and Swagger returned 200. The integration suite also confirmed 503 on database disconnect while liveness continued to return 200. |
| SMTP | Native Mailpit v1.34.0 with loopback-only bindings accepted the synthetic integration and smoke messages. Both were retrieved through its API. Docker was unavailable on the local execution host. |
| Argon2id | 19,456 KiB, 2 iterations, parallelism 1. After warm-up, 12 local samples each gave median hash 67.3 ms and verification 80.5 ms. These measurements are for this Windows environment. |
| OpenAPI | OpenAPI 3.0.3 conformance passed via Swagger Parser. 83 operations, 66 paths, 106 schemas and 93 local references. Required lists, operation IDs, security scheme references and traceability passed. The two baseline duplicate required entries were corrected. |
| Dependency audit | A targeted Nodemailer upgrade removed the backend high finding. The final scan reported 18 moderate findings in the backend test tooling chain. The unchanged frontend tree reported 10 moderate and 1 high. No forced audit upgrades were applied. |
| Hosted CI | Configured deterministic installs, builds, type checks, backend tests and OpenAPI validation. The GitHub-hosted Compose run has yet to execute. |

## Prompt 004 signup and onboarding results

- 42 unit tests and 18 replica-set integration tests passed, including the 24 existing infrastructure tests. All write tests targeted `pointpal_test`. The read-only development preflight confirmed migration 001, nine validators and the unique normalized-email index.
- HTTP signup returned the documented 200 acknowledgement and no-store header, rejected unexpected fields and hostile browser Origin, and returned 429 on the sixth attempt from one connection IP despite varied forwarding headers.
- The eight records were linked and committed together. The stored token hash matched the decrypted outbox secret, with no plaintext token in persisted records or the response. The outbox expiry matched the 24-hour token expiry. HTTP signup sent no SMTP message.
- Concurrent signup produced one registration. Faults at settings and audit writes rolled back the staged records. A driver transaction retry committed one logical registration. Completion rejected invalid and stale writes, reverted updates on an audit failure, and produced one winner under concurrency.
- Onboarding service tests used controlled owner contexts. Tenant and outlet substitution were rejected. Both onboarding HTTP routes returned 401. Verification, resend, login, refresh, logout and recovery were unavailable. Authorized HTTP tests remain pending until Prompt 008.
- Angular and NestJS builds passed. OpenAPI 3.0.3 conformance passed with 83 operations, 66 paths, 106 schemas and 93 local references. The signup contract now documents a generic 200 for valid duplicates.

### Dependency review

- Frontend `tar@7.5.24` is a development dependency through Angular CLI 20.3.43 and `pacote`, including its `node-gyp` path. It is absent from the browser runtime dependency tree. Affected advisories include [GHSA-mhqm-9wj8-w7r4](https://github.com/advisories/GHSA-mhqm-9wj8-w7r4), [GHSA-25mm-r35j-6hgm](https://github.com/advisories/GHSA-25mm-r35j-6hgm), and [GHSA-7c32-79xj-j3jp](https://github.com/advisories/GHSA-7c32-79xj-j3jp). The highest reported fixed floor is 8.0.2. npm confirms that release supports Node 22 or newer. Current parents constrain `tar` to 7.x. Track an Angular CLI/tooling update that resolves to a patched tree, then rerun install, build, and audit. Avoid a forced cross-major override without compatibility testing.
- Backend audit continues to report 18 moderate findings in the Jest tooling dependency chain, with zero high or critical findings. Track the upstream dependency resolutions for [GHSA-3g3m-2fjr-6pw4](https://github.com/advisories/GHSA-3g3m-2fjr-6pw4), [GHSA-c6wh-w8c3-cv3g](https://github.com/advisories/GHSA-c6wh-w8c3-cv3g), [GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249), and [GHSA-c859-jr93-m5j4](https://github.com/advisories/GHSA-c859-jr93-m5j4). No dependencies were changed in Prompt 004.

## Prompt 005 verification and email worker results

- The baseline passed 42 unit and 18 integration tests. The completed stage passed 53 unit and 33 integration tests. Writes targeted guarded `pointpal_test` and `pointpal_test_email`.
- Migration 002 applied and reran idempotently on test databases, preserving migration 001. It adds fields and validators to users, authTokens and outbox, one token lookup index, and three outbox indexes. Development dry-run found no blocker. No development migration or data write was performed.
- Two native Windows Mailpit end-to-end flows passed. A synthetic signup received the HTML/plain-text email and verified successfully. Resend delivered a replacement, while the superseded token returned 400. Verification consumed the token, activated the user and tenant, left onboarding incomplete, issued no credentials, and scrubbed the encrypted outbox envelope.
- Integration tests established one activation under concurrency, one replacement under concurrent resend, rollback after forced audit failures, safe verification-versus-resend outcomes, unique lease ownership, abandoned-lease recovery, stale-worker fencing, transient backoff, terminal failure and expiry cleanup, in-flight cancellation, SMTP abort, and matching resend acknowledgements and limits across account states.
- Worker polling and shutdown are tested with fake timers; Mailpit delivery tests explicitly advance the worker with one manual poll at a time. These tests run under the existing backend CI commands. No GitHub-hosted run was executed during this stage.
- Angular and NestJS builds, backend typecheck and OpenAPI 3.0.3 conformance passed. The contract remains at 83 operations, 66 paths, 106 component schemas and 93 distinct local references. Prior dependency advisories remain tracked above.

## Prompt 006 session results

- The baseline passed 53 unit and 33 integration tests. The completed stage passed 63 unit and 50 replica-set integration tests. Native Mailpit delivered the synthetic signup email used in the signup-to-verification-to-login-to-refresh-to-logout test. All test writes used guarded test databases.
- Login returned equivalent authentication failures, performed dummy Argon2id verification for unknown accounts, respected account and socket-IP limits, and kept independent device families. A late audit failure rolled back issuance. Opportunistic rehash used a conditional write and preserved a concurrent password change.
- Refresh preserved the 14-day absolute expiry, stable JWT session ID and issuance authVersion. Concurrent duplicate refresh, later replay and lost-response retry committed family revocation. Concurrent logout and account or membership disablement failed closed. Tests checked the secure and clearing cookie attributes, Origin, CSRF, no-store, stale claims, tenant substitution, and independent device sessions.
- The development preflight verified `pointpal_dev` on writable `rs0`, the installed 001 refreshSessions validator, and its unique token hash and TTL indexes. Migration 002 applied after a clean dry-run. Migration 003 then passed test validation, dry-run and development apply, adding only the authVersion validator field. Migration 001's ledger entry remained unchanged and no development records were deleted.
- Angular and NestJS built, backend type checking passed, and OpenAPI 3.0.3 conformance passed at 83 operations, 66 paths, 106 schemas and 93 distinct local references. The token response now documents onboarding status. Existing CI commands include these suites. No hosted run or dependency upgrade occurred.

## Prompt 007 recovery results

- The baseline passed 63 unit and 50 integration tests. The completed stage passed 74 unit and 66 replica-set integration tests. Recovery tests wrote only to guarded `pointpal_test_recovery`.
- Native Windows Mailpit delivered verification and password reset emails for a synthetic signup. The test logged in on two devices, reset the password, confirmed both old refresh families and access JWTs failed, and logged in with the new password. The worker delivered the secret-free confirmation. A separate Mailpit scenario verified that replacing a reset token makes the old link unusable.
- Tests covered generic responses for unknown and ineligible accounts, cooldown and rate limits, credential-version and purpose binding, failed DTO validation without token consumption, late transaction rollback, one winner on simultaneous resets, and reset racing with login, refresh, rehash, account disablement, token replacement and logout. SMTP confirmation failure left the committed password update intact.
- Migration 004 passed test application and idempotency checks, then applied to `pointpal_dev` after a clean dry-run. It extends two validators, adds no indexes or collections, and preserved migration ledger entries 001–003 and inspected record counts.
- Angular and NestJS builds, backend type-checking, OpenAPI 3.0.3 conformance and Git diff checks passed. Contract counts remain 83 operations, 66 paths, 106 schemas and 93 local references. The existing CI commands include the new suites. No GitHub-hosted run or dependency upgrade occurred. Prior tooling advisories remain tracked.

## Prompt 008 authorization results

- The baseline passed 74 unit and 66 integration tests. The completed stage passed 89 unit and 79 replica-set integration tests. Authorization exercised two real owner JWTs and the native Mailpit signup-to-onboarding flow. A test-only controller verified business gating, concurrent context isolation and scoped repository behavior. It is absent from the production module.
- Checks covered missing and invalid credentials, issuer and audience, expiry, stale authVersion, current tenant/owner membership/outlet state, permission denial, logout and password-reset revocation through the actual guard, and an unaffected separate session. Scoped reads, updates, archive, bulk rollback, creation, related IDs, cross-tenant joins, cross-outlet joins, and BSON precision passed.
- Concurrent HTTP onboarding accepted one versioned completion. Failure injection rolled back the settings and outlet writes. Logout and membership disablement committed before the transaction fence prevented the stale completion.
- Development migrations 001–004 are applied. The isolated authorization database passed the existing migration apply and dry-run. No new migration, index or production collection was required.
- Angular and NestJS built and type-checked. OpenAPI 3.0.3 conformance passed at 83 operations, 66 paths, 106 schemas, and 93 local references. Credential policies and applicable CSRF headers were checked across all 83 operations. Existing CI commands include the suites. No hosted run was executed.

### Frontend dependency reassessment

- The affected development dependency is `tar@7.5.24`, under Angular CLI 20.3.43 → `pacote@21.5.1`, directly and through `@npmcli/run-script` → `node-gyp@12.4.0`. Those parents require tar 7.x. The registry confirms tar 8.0.2 is available and requires Node 22 or newer. It is the highest fixed-version floor reported for this dependency tree. No patched tar satisfies the current parent ranges.
- npm proposes Angular CLI 22.3.0. Its Node 22 minimum is 22.22.3, and Angular Build 22.3.0 requires TypeScript 6.0.x while the current lockfile uses 5.8.3. Treat this as a coordinated Angular framework, CLI, build and TypeScript upgrade in a separate branch. Validate the resolved tar tree, clean install, build, auth browser flows, and audit before merging. No package changes in this stage.
- High-severity tar advisories returned by npm include GHSA-25mm-r35j-6hgm, GHSA-mhqm-9wj8-w7r4, GHSA-jmj2-9c5q-vw73, GHSA-hqgx-p3r3-2cfg, GHSA-gvrf-jx37-rjv5, GHSA-6wwr-g865-f46r, GHSA-4pf9-5fpx-xmr6, GHSA-3wwj-8j6r-q339, GHSA-98v3-7xjr-fg83, GHSA-wpwg-r92p-fjjh, GHSA-rgjp-p5j7-w36x, GHSA-qv2w-fc3h-pm27, GHSA-mpg7-vg3p-wc3m, GHSA-ffhw-4r4q-5cwv, GHSA-7c32-79xj-j3jp, GHSA-72fp-85cc-g945, GHSA-xm6h-2993-3ch9, GHSA-9hmx-4f52-v64x, GHSA-9239-v992-p74f, GHSA-5qxq-cgm8-6j7r, and GHSA-343g-5v7x-x325. The npm summary remains one high and ten moderate affected package entries. Prior backend dev-tool advisories remain tracked.

## Prompt 009 frontend authentication

- Angular production build and frontend typecheck passed on Node 22 and Angular 20. NestJS build and typecheck passed. OpenAPI 3.0.3 conformance passed with 83 operations, 66 paths, 106 schemas and 93 references. No wire-contract changes were required.
- Karma/Jasmine passed 22 Angular unit tests in local Chrome. Launching Chrome through the command sandbox caused a GPU process failure. Running the loopback suite with Chrome's normal process sandbox available passed without changing application security.
- Playwright passed 13 browser tests against the isolated NestJS instance and native Windows Mailpit. Verified UI signup, verification, login, onboarding gates, recovery, reset and generic errors. Tested one same-tab rotation for two protected requests, parallel two-tab restoration, logout propagation, late-response rejection, login waiting behind rotation, lost-response recovery, logout retry, and an unrelated account surviving reset.
- Keyboard navigation, focus and horizontal overflow were checked at 360, 768, 1024 and 1440 pixels. Sanitized screenshots contain empty forms. Full WCAG conformance, assistive-technology coverage and non-Chromium browser coverage remain unverified.
- The backend baseline passed 89 unit and 79 replica-set integration tests. Migrations 001–004 were applied locally. Browser test writes targeted only the guarded disposable database. The existing listener on port 3000 returned 404 for readiness, so real integration used a freshly built backend on isolated port 3319.
- The final production dependency audit reported no findings. The development tree reported one high tar entry and 14 moderate entries. An initial Vitest-compatible trial introduced critical findings and was removed. Angular CLI's tar path is excluded from the production browser build. The local build workflow uses the reviewed lockfile and avoids remote schematics or untrusted archive workflows. Coordinate the CLI and TypeScript upgrade separately before release.
- CI is configured for unit and browser tests against isolated services, including browser installation. No GitHub-hosted run was executed. Approved legal terms and versioned acceptance are public-release blockers.

### Prompt 010 verification scope (2026-12-09)

OpenAPI 3.0.3 and traceability validate 83 operations, 66 paths, 108 schemas and 95 distinct local references. Onboarding tests cover conditional GST, required PINs, transaction and authorization regressions, reconciliation and browser coordination. Migration 005 dry-run is mandatory before applying against development data. Dependency findings and checks are tracked in the [business onboarding guide](development/BUSINESS-ONBOARDING-GUIDE.md).

The local runs passed 30 Angular unit tests, 94 NestJS unit tests, 81 replica-set integration tests and 18 Chrome browser tests. The focused browser rerun also verified saved configuration and the expired-link fixture. Both production builds and type checks passed. Existing CI commands discover the updated tests. Hosted CI was not run.

The development dry run found zero incompatible business PINs and zero incompatible outlet PINs. Migration 005 applied successfully after verification. The legacy browser test database contained 29 synthetic completed tenants with missing PINs on both addresses. The current harness uses a separate guarded database and preserves those fixtures. The standard API readiness endpoint returned HTTP 200 after restoring Docker Desktop and supplying previously missing local authentication settings.

## Prompt 010A backend dependency remediation

Clean npm ci installs succeeded for both packages. The backend resolves Mongoose 9.13.3, MongoDB driver 7.9.1 and BSON 7.3.4. Its production audit now reports zero findings. The full audit reports 18 moderate development findings. Frontend dependency advisories are unchanged. See [dependency security](development/DEPENDENCY-SECURITY.md).

MongoDB 8.0.38 passed the read-only pointpal_dev migration preflight with migrations 001–005 applied and no compatibility blockers, missing collections, or proposed indexes. Standard readiness returned HTTP 200 directly on port 3000 and through the Angular proxy on port 4200. Angular and NestJS builds, type checks, OpenAPI conformance and traceability passed. The wire contract still has 83 operations, 66 paths, 108 schemas and 95 distinct local references.

Executed 96 NestJS unit tests, 81 replica-set integration tests, 30 Angular unit tests and 18 Chrome browser tests. All passed. The replica-set suite covered transaction commit, rollback and retry, authorization fences, tenant and outlet isolation, BSON precision, session revocation, onboarding and outbox leasing. Hosted CI was not run.

## Prompt 011 account settings

OpenAPI and traceability now validate 83 operations, 66 paths, 109 schemas and 95 distinct local references. The standard backend returned readiness 200 and unauthenticated profile 401. Development migrations 001–005 remain applied with no dry-run blockers. No migration 006 is needed.

The backend and frontend production audits both report zero findings. The full audits report 18 moderate backend development findings and one high plus 14 moderate frontend development findings. The production dependency versions remain unchanged. See the [account settings guide](development/ACCOUNT-SETTINGS-GUIDE.md).

The local full runs passed 101 backend unit tests, 91 replica-set integration tests, 34 Angular unit tests and 21 real Chrome tests. The account flows exercised profile conflicts, transaction rollback, concurrent credential replacement and revocation, Mailpit delivery, lost responses, and isolated cursor pagination. Both production builds and type checks passed. CI commands discover the tests. Hosted CI was not run.

A focused Chrome rerun passed all three account scenarios, including keyboard focus, stale profile delivery after sign-out, and no horizontal overflow across all three sections at 360, 768, 1024 and 1440 px. Assistive-technology and non-Chromium coverage remain unverified.

## Prompt 012 database and recovery validation

Fresh, guarded migrations 001-005 were applied and reapplied with all five ledger entries present. The pointpal_dev dry run found no compatibility blockers. MongoDB 8.0.38 and Mailpit reached healthy status on the existing loopback Compose ports after restart. No named volume was removed.

MongoDB Database Tools 100.20.1 backed up the synthetic release database into a 16,326-byte archive and restored it into a separate empty database. Read-only comparison matched record counts, index names and validators across 11 collections. The restored Int64, Decimal128 and UTC timestamp matched the seeded values exactly. Individual dump and restore durations were not retained. The initial combined command finished in 9.56 seconds, including an unsuccessful verification expression that was corrected and rerun. These results establish only local synthetic restore compatibility.

The bounded benchmark completed 428 measured requests and had zero HTTP errors. Profile read p95 was 352 ms against the provisional 300 ms target. Other measured p95 figures met their provisional targets. See the [performance report](development/PERFORMANCE-REPORT.md).

The approved Prompt 011 verification baseline was 101 backend unit, 91 replica-set integration, 34 Angular unit and 21 Chrome scenarios, totaling 247. Prompt 012 adds two backend HTTP integration cases and one Chrome viewport case. OpenAPI and traceability still resolve 83 operations, 66 paths, 109 schemas and 95 local references. HTTP 413 is now explicit on authentication mutations.

The latest backend runs passed 101 unit and 94 replica-set integration tests. Angular passed 35 unit tests. Chromium and Firefox each passed 22 full browser cases after the session marker and reset-cookie fixes. WebKit initially forwarded an ambient reset cookie and subsequently exposed a sign-in focus regression. The browser report records final rerun results and limits. The benchmark is separate from these counts.

The final WebKit rerun passed all 22 cases after route-heading focus was changed to preserve an already-active editable field. Chromium and Firefox previously passed all 22 cases with the revised refresh and recovery behavior. The focused audit rerun passed with new insertions between pages and foreign-tenant cursor rejection. Focused reruns and the opt-in performance run are excluded from totals.

Both packages passed clean npm ci on the final lockfiles. The final production audits remained at zero and the backend full audit remained at 18 moderate. The frontend full audit moved from one high and 14 moderate to one high and 17 moderate as CSS selector advisories appeared on the same lockfile. No Angular major upgrade was installed.

Both Compose services stopped with exit code zero and restarted against their existing volumes. MongoDB and Mailpit became healthy, the development dry run again passed for migrations 001-005, and the standard API reported readiness on port 3000. A focused secret scan found no candidates. Hosted GitHub Actions was reviewed but not executed.

## Prompt 012A isolated upgrade (2026-12-12)

The final isolated Angular 22 run passed 101 backend unit, 94 replica-set integration, 35 Angular unit and 22 browser cases on each of Chromium, Firefox and WebKit. This is 252 distinct regression cases and 296 executions. A separate Chromium reduced-motion, palette and password-control test passed. Both production builds, application and test type checks, clean dependency installations, OpenAPI 3.0.3 and exact API traceability passed. Both production audits returned zero. See the [upgrade report](development/ANGULAR-UPGRADE-REPORT.md).

## Prompt 012B local integration (2026-12-12)

The integrated suite passed 101 backend unit, 94 replica-set integration and 35 Angular unit tests, plus 22 cases on each of Chromium, Firefox and WebKit. OpenAPI 3.0.3 and exact traceability passed at 83 operations, 66 paths, 109 schemas and 95 distinct local references. Both production audits returned zero. See the [integration report](development/ANGULAR-INTEGRATION-REPORT.md) for build, database and host-tooling evidence.

## 013-ATLAS-INIT · 14 December 2026

Backend build, typecheck, 119 unit tests across nine suites, 94 replica-set integration tests across six suites, and OpenAPI 3.0.3 validation passed (83 operations, 66 paths, 109 schemas and 95 distinct local references). Angular production build, project, browser-test and spec type checks passed. No dependency changes. Integration tests used loopback fixtures with the developer file excluded. Mailpit returned HTTP 200 and SMTP 220.

The local reference snapshot matched before and after testing. Local status and dry-run found all five migrations with no blockers. The read-only metadata comparison reported 28 application collections, one ledger, 86 indexes, nine validators and zero pending steps. The runner test double confirmed recovery, concurrency protection and repeat execution. The approved 19 validator deferrals remain write gates.

The initial migration login failed before any writes. After the owner confirmed `pointpal-migration-user`, exact identity tests and both authenticated checks passed. The reconciliation run passed 120 unit tests and 94 local integration tests. The [initialization report](development/ATLAS-INITIALIZATION-REPORT.md) records all 99 completed steps. Both accounts verified 28 application collections, one ledger, 86 indexes, nine strict validators and five ordered entries. Independent counts found zero business rows. The second dry run returned zero pending operations. The local snapshot remained unchanged.

## 013-ATLAS-START · 15 December 2026

**Signed-out readiness passed.** Starting branch `feature/authentication`, commit `598525d72b70335c2bc5e0f706a10e78f4df1cbb`. Preserved existing work. The local backend build passed. MongoDB and Mailpit containers were healthy. The existing Angular dev server already served PointPal on 4200. Port 3000 was free. NestJS started with the supported backend start command and the permanent application identity. The running API's database sockets matched all three pinned Atlas members and zero loopback MongoDB endpoints.

| Check | Result |
| --- | --- |
| Local cleanup | Migration setting absent from the ignored backend environment, active shell, Windows user and machine settings and accessible VS Code settings. The example is credential-free. Owner reported Atlas-side cleanup. The database session cannot verify project user deletion or other cluster assignments. |
| Runtime authorization | Exact application username, explicit Sandbox database, verified TLS and a single database-scoped role with no collMod. Automatic collection and index creation disabled. |
| Inventory before and after | 28 empty application collections plus the ledger, 57 secondary and 29 automatic indexes, nine strict/error validators, five ordered records and no pending steps. No Atlas write tests or migrations. |
| API and proxy | GET `/api/v1/health` and `/api/v1/health/ready` returned HTTP 200 with the expected bodies on both 3000 and 4200. Swagger rendered 83 operations at [API docs](http://localhost:3000/api/docs/). |
| Authentication security | Signed-out GET `/api/v1/auth/profile` returned 401 directly and through Angular. Both had no-store, nosniff, DENY, no-referrer and a correlation header. Neither exposed X-Powered-By. |
| Isolated signed-out browser | Login and signup headings, controls and buttons rendered. At 390 CSS pixels both forms fit horizontally. Dashboard, account and onboarding redirected to login. The cookie-free refresh returned 401 as expected. No form submissions, external requests or page exceptions. |
| Default browser | Verified the PointPal login and Mailpit tabs in Microsoft Edge. |
| Local mail and logs | Mailpit SMTP greeted with 220 on 127.0.0.1 port 1025. HTTP UI and readiness returned 200 on 8025. The API reported successful startup, empty stderr, and no error or credential matches in captured startup logs. |
| Test isolation | No automated database tests targeted Atlas. Keep integration and browser fixtures on allowlisted loopback test databases. |

The [manual acceptance checklist](development/MANUAL-UAT.md) is pending approval. All 19 deferred validators remain write prerequisites. No signed-in, GST, email delivery or recovery result is claimed by the startup checks.

## 013-ATLAS-UAT-FIX · 15 December 2026

The [manual record](development/MANUAL-UAT.md) supersedes the startup-only result. PP-AUTH-001 remains unresolved after a correlated 500. PP-AUTH-002 is the intended uncertain-session warning, with its specific trigger unresolved. See the [incident timeline, safeguards and retest gates](development/UAT-DEFECT-REPORT.md).

| Check | Result |
| --- | --- |
| Backend | Unit 120/120 in 9 suites, integration 95/95 in 6 suites. Local network fault injection at reset lookup returned a generic error, exposed only safe diagnostic fields and left the link usable. |
| Angular | Karma 35/35 in headless Chrome. |
| Playwright | Edge 159.0.4402.55, Chromium, Firefox and WebKit each passed 25/25. All 100 browser executions passed. Includes recovery after change, Mailpit, login and reload, missing cookie, 500, lost response, parallel tabs, logout and revocation. |
| Build and contract | Both builds and TypeScript checks passed, including Angular spec and browser-test configurations. OpenAPI 3.0.3 passed with 83 operations, 66 paths, 109 schemas and 95 distinct local references. |
| Isolation | Test environment excluded runtime credentials. The test configuration requires an allowlisted loopback rs0 database with direct connection. The browser harness uses the dedicated frontend onboarding test database and local Mailpit. Local development status and dry run found 001–005 applied with no blockers. Data and metadata digests matched the baseline of 29 collections and five ledger records. |
| Live signed-out checks | Edge rendered login, signup, forgot and missing-link reset. Protected routes redirected. Anonymous refresh returned 401. Profile responses retained no-store and security headers. Swagger exposed 83 operations. Mailpit HTTP 200 and SMTP 220. |
| Live blocker | Direct and proxied liveness 200, readiness 503. All three Sandbox members failed TLS before authentication. Runtime-only inspection, record comparison, API restart and signed-in manual retest remain pending. No Atlas write test ran. |
| Preservation and safety | Unchanged local data and metadata after all four browser suites. All 39 earlier Mailpit entries remained. No configured secret or credential-pattern matches in the working files, scanned build artifacts, captured API logs or 499 local Git objects checked. The runtime environment file remained ignored and untracked. Git diff whitespace and local documentation links passed. HEAD and the empty staging area were unchanged. |

The original 15 passes, one failure and three pending checks remain unchanged. No release activity is approved.

## 013-ATLAS-UAT-RECOVERY · 16 December 2026

**PP-INFRA-001 connectivity restored.** The [incident report](development/UAT-DEFECT-REPORT.md) distinguishes this recovery from the pending live PP-AUTH-001 and PP-AUTH-002 retests.

| Verification | Observed |
| --- | --- |
| Transport and time | The pinned SRV lookup returned three members. One TXT record matched replica-set discovery. TCP, SNI, TLS 1.3, trust chain, certificate dates and hostnames passed for all three. The system clock was within about one second of the primary. The Windows network check during recovery found direct WinHTTP access, no configured user proxy or PAC, and no connected Windows VPN or identified tunnel adapter. No network or TLS settings were changed. |
| Runtime | Node 22.23.5, OpenSSL 3.5.9, Mongoose 9.13.3 and driver 7.9.1 connected successfully. The primary and three members matched the earlier baseline. The guarded identity check confirmed pointpal_sandbox_user with sandbox_dev_user scoped to pointpal_sandbox. No cluster-wide grant, collMod or validation bypass. Atlas project-wide user restrictions remain outside runtime visibility. |
| Integrity | Read-only metadata matched the approved final state before and after restart. There were 28 application collections, one ledger, 29 automatic and 57 secondary indexes, nine strict validators and ordered migrations 001–005. The recorded data digest across all collections matched. The linked owner and business remained present. The 19 deferred validator gates still apply. |
| Startup | The original backend logs retained their digests. Only the API was restarted. The existing Angular service was reused. The original Mailpit container was stopped and was started in place. Its active inbox was initially empty. The 12 earlier temporary database files remained. Mailpit HTTP returned 200 and SMTP greeted with 220. The stopped local MongoDB service was left untouched. Its offline data could not be rechecked during this run. |
| Diagnostics | A full in-memory TypeScript output comparison ran out of memory. Targeted checks of the existing build confirmed the three auth routes, timing, shared network classifier, registered filter and worker, logging and disabled automatic DDL. The supported start command launched that build with fresh logs. No forced live error or authenticated mutation was used. At 24 and 87 seconds, seven database sockets matched the three Atlas members, stderr was empty, and no database, poll or sensitive log matches appeared. |
| Local UI | API liveness, direct readiness and proxied readiness returned 200. Signed-out Edge 159.0.4402.55 rendered the email controls and buttons on login and forgot-password without page errors. No credentials were submitted. The prior 350 automated passes were not rerun for this operational check. |
