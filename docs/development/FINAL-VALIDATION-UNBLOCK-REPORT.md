# Final validation unblock report · v0.2.0

17 December 2026 · `feature/authentication` · Foundation `598525d72b70335c2bc5e0f706a10e78f4df1cbb`

**Follow-up · 17 December 2026.** The [final resume report](FINAL-RESUME-REPORT.md) closes PP-ENV-001 and PP-SEC-001. PP-CI-001 passed locally and awaits hosted verification. The measurements and proposed inventory below describe the earlier attempt.

## Historical unblock decision

**Blocked by PP-ENV-001.** Do not publish this candidate. The owner accepted the development milestone. [Original validation](FINAL-RELEASE-VALIDATION-v0.2.0.md) and [remediation](ATLAS-RECOVERY-REMEDIATION.md) remain the sources for earlier runs.

| Finding | Disposition |
| --- | --- |
| PP-ENV-001 | Open. Available commit stayed below 2 GiB with the required local infrastructure running. No eligible development watcher was available to suspend. |
| PP-CI-001 | Candidate gate implemented and seven local tests passed. Hosted versions and the actual CI result await publication. |
| PP-SEC-001 | Complete test literals replaced. Exclusion scan covers proposed files and reachable foundation history. Full application regression still required. |

## Authority and preservation

The [owner authorized](RELEASE-ACCEPTANCE-v0.2.0.md) temporary Actions disablement and restoration solely for later foundation publication, hosted tooling preflight, synthetic GSTIN generation, read-only host diagnostics and controlled suspension and restoration of unnecessary PointPal processes. Remote changes remain deferred. No Windows, WSL, Docker allocation, power or page-file setting changed.

The previous manifest matched its recorded digest. Both the private snapshot and its isolated input copy matched all 174 recorded files. The current workspace differed only in the previous validation report and the documented whitespace correction. Before editing, a separate recovery snapshot and SHA-256 manifest verified 175 files. The starting tree had 39 tracked edits, one deletion and 125 untracked files with nothing staged. The original isolated installation was preserved. No installed dependency graph is certified by this review. The proposed inventory below uses current workspace bytes and excludes ignored files.

## Environment and stop decision

| Windows metric | Initial reading | Later reading with Docker |
| --- | ---: | ---: |
| Installed / usable RAM | 8,192 / 7,903 MiB | Same host |
| Available physical memory | 749 MiB | 773 MiB |
| Committed memory | 16,095 MiB | 18,228 MiB |
| Commit limit | 18,796 MiB | 19,827 MiB |
| Available commit | 2,702 MiB | 1,599 MiB |
| System-managed C drive page file, allocated / current / peak | 10,893 / 1,701 / 2,026 MiB | 11,924 / 2,198 / 2,749 MiB |

The host had 32 GiB free on C and 144.1 GiB on P. Windows managed the page file automatically. Available commit is the limit minus committed memory. It differs from available RAM and unused page-file space. Initial private memory included Code 1,947 MiB, WebView2 1,937 MiB, ChatGPT 870 MiB and Chrome 728 MiB. These figures are grouped process counters. No unrelated process was stopped.

Docker Desktop was initially offline. The existing engine and two existing containers were started without recreating their storage. The Docker process group used about 1,863 MiB of private memory. MongoDB and Mailpit reported about 554 and 36 MiB respectively within a 1.916 GiB Docker environment. No separate WSL or Vmmem process was visible in that sample. Process and container counters overlap and should not be added. MongoDB and Mailpit remained healthy. Mailpit readiness returned HTTP 200 and SMTP greeted with 220. Temporary inbox retention remains uncertain.

The initial Node inventory showed one 54 MiB process without a confirmed PointPal role. No listeners existed on 3000, 4200, 3319 or 4319. There was no verified redundant PointPal test runner or browser to suspend. No process was suspended or terminated. The development API and Angular watcher were offline at entry and remained offline. Liveness and direct and proxied readiness could not be certified. After validation, start the API with `npm run dev` in backend and the SPA with `npm start` in frontend, then check both readiness paths, Atlas sockets and redacted outbox logs.

With Docker running, samples ranged from 1,095 to 1,620 MiB of available commit. The proposed 4,096 MiB starting target leaves 2,048 MiB for additional usage while retaining a 2,048 MiB reserve. It is a conservative target until a successful run supplies peak measurements. At 22:03 IST the gap was 2,497 MiB. The prior interrupted integration run began at 2,258 MiB and reached about 741 MiB. Starting below the reserve would leave even less margin. Seek at least 2.44 GiB of additional commit headroom at the last reading, remeasure with Docker running, and use a continuous awake window. Do not extrapolate this into an application memory requirement.

## Timeout investigation and remaining checks

Windows recorded resource-exhaustion events at 01:22:42 and 21:20:02 IST on 17 December. Neither coincides with the 11:42–15:05 integration run. Kernel-Power recorded Modern Standby entry at 11:43:50 and exit at 12:21:32. A second transition ended at 12:21:50, three seconds before the registration suite log update. Another standby began at 12:21:55. The first gap alone was about 2,262 seconds, close to the 2,288.942-second registration suite duration. A short current wall-clock versus stopwatch sample differed by 12 ms. Agreement of clocks across standby does not prove the tests ran uninterrupted.

The earlier Jest output locates the declarations of two timed-out tests and gives no operation-level timing. Migration 005 uses a verified local owner, scoped outlet updates, validator rejection, dry runs, temporary legacy-state simulation with restoration in a finally block, and a guarded retry. GST completion creates two synthetic owners, verifies and logs in each, commits one onboarding transaction and compares both tenants. Standby is a plausible contributor. No exact failing operation or sole memory cause is established.

The stop gate prevented focused replay and full clean-install validation. Once stable, verify the isolated dependency tree or repeat restricted npm ci. Run the two registration cases at the original 30 s and 5 s deadlines on the local replica set. Preserve sanitized timings. Then run all suites serially, sampling headroom and standby transitions. Repeat backend unit and integration, Angular unit, Chromium, Firefox, WebKit, Edge and preflight tests. Complete fresh type checks, builds, OpenAPI and traceability, migration dry run and both npm audit modes and graph checks. Confirm restored application health before declaring success.

Current tests counted here are **7/7 tooling cases only**. If the unchanged baseline passes, 287 distinct cases and 362 executions plus seven preflight cases would give 294 distinct cases and 369 executions. No focused run or duplicate matrix preflight should be counted twice. No new dependency acceptance is implied. The earlier profile latency exception, 19 deferred validators, temporary mail storage and production deployment restrictions stand. The historical HTTP 500 and original TLS failure remain unattributed.

## CI and synthetic fixtures

The [workflow](../../.github/workflows/ci.yml) retains push and pull request triggers. It uses only checkout and setup-node v4, contents-read permissions, no persisted checkout credentials and explicit PR head checkout. Both matrix jobs run the standalone gate before installation. The frontend job repeats the gate for its backend install. There is no workflow-dispatch trigger. No live database secrets, deployment, package publishing or release steps are required. The approved legacy foundation remains unchanged.

The [gate](../../.github/scripts/npm-preflight.cjs) invokes the verified npm CLI directly. Both check-only runs identified Node 22.23.5, npm 10.9.9 and bundled tar 7.5.22. This is the restricted vulnerable exception under [GHSA-7c32-79xj-j3jp](https://github.com/advisories/GHSA-7c32-79xj-j3jp). The fix starts at 8.0.2. Even patched replacements need distribution review. The seven tests cover the accepted exception, patched threshold, unapproved versions, missing information, unexpected tar, blocked installation and both approved locks. Strict local YAML parsing and assertions on permissions, action references, triggers and installation order passed. The hosted runner has not executed.

Four test files now share a [synthetic fixture generator](../../test-support/gstin.cjs). It constructs shape-only input from a test state and synthetic segments. The two states passed local format checks. The tests retain lowercase normalization, mismatch, invalid format, non-GST omission, tenant isolation and persistence assertions. Equality failures use booleans to avoid echoing identifiers. The browser fill wrapper suppresses value-bearing error text. No production GST rule or timeout changed.

## Read-only integrity and publication plan

The permanent runtime identity authenticated to pointpal_sandbox with expected scoped grants. TLS 1.3 and hostname checks passed on all three members. Discovery matched a writable replica set. The read-only snapshot verified two linked active tenants, two verified users, two active owner memberships, two outlets, two settings records, two onboarding completion audits and one business of each registration type. All 19 audit entries remained present by count. No pending or processing job was found. Outlet and settings timestamps still matched onboarding. The guarded metadata comparison found 28 application collections, one ledger, 86 indexes, nine validators, ordered migrations 001–005 and zero pending operations. These checks match earlier recorded facts. The previous digest was retained only in memory and could not be independently compared. A fresh private projection digest is available for the next check.

Authenticated read-only GitHub checks verified the approved public origin, main as intended base, write permission, no remote branches or tags, Actions enabled and default read permissions. The [publication sequence](GITHUB-RELEASE-PREPARATION.md) requires independent verification of disabled Actions before pushing either ref, exact SHA checks, restoration of the original setting and a draft PR from feature/authentication to main. Verify the corrected workflow on the exact head SHA and its gate before installation. No remote settings or refs were changed.

## Proposed inventory

The list is relative to the approved foundation. A means added, M modified, D removed and = unchanged. The deleted placeholder is absent from the proposed tree. The private manifest records hashes separately to avoid a self-referential report hash. No staging or commit occurred.

```text
A .github/scripts/npm-preflight.cjs
A .github/scripts/npm-preflight.test.cjs
M .github/workflows/ci.yml
M .gitignore
A AGENTS.md
A CHANGELOG.md
M README.md
M backend/.env.example
M backend/package-lock.json
M backend/package.json
A backend/scripts/validate-openapi.cjs
A backend/scripts/wait-test-services.cjs
M backend/src/app.module.ts
A backend/src/common/authorization-policy.ts
A backend/src/common/authorization.guard.ts
A backend/src/common/failure-diagnostics.ts
A backend/src/common/http.ts
A backend/src/common/throttling.ts
A backend/src/config/config.ts
A backend/src/config/provider.ts
A backend/src/config/runtime-env.ts
A backend/src/database/atlas/cli.ts
A backend/src/database/atlas/guards.ts
A backend/src/database/atlas/plan.ts
A backend/src/database/connection-lifecycle.ts
A backend/src/database/database.module.ts
A backend/src/database/health.controller.ts
M backend/src/database/indexes.ts
A backend/src/database/local-uri.ts
A backend/src/database/migrations/auth-v1.json
A backend/src/database/migrations/cli.ts
A backend/src/database/migrations/migrate.ts
A backend/src/database/migrations/onboarding-pin-v5.ts
A backend/src/database/migrations/recovery-v4.ts
A backend/src/database/migrations/sessions-v3.ts
A backend/src/database/migrations/verification-v2.ts
M backend/src/database/schemas.ts
A backend/src/database/tenant-repository.ts
M backend/src/main.ts
A backend/src/modules/auth/account.controller.ts
A backend/src/modules/auth/account.service.ts
A backend/src/modules/auth/auth-email-worker.ts
M backend/src/modules/auth/auth.module.ts
A backend/src/modules/auth/login-failures.ts
A backend/src/modules/auth/mail-smoke.ts
A backend/src/modules/auth/mail.ts
A backend/src/modules/auth/onboarding-rules.ts
A backend/src/modules/auth/onboarding.service.ts
A backend/src/modules/auth/recovery-email.ts
A backend/src/modules/auth/recovery.controller.ts
A backend/src/modules/auth/recovery.service.ts
A backend/src/modules/auth/registration.controller.ts
A backend/src/modules/auth/registration.dto.ts
A backend/src/modules/auth/security.ts
A backend/src/modules/auth/session-identity.ts
A backend/src/modules/auth/session.controller.ts
A backend/src/modules/auth/session.service.ts
A backend/src/modules/auth/signup.service.ts
A backend/src/modules/auth/verification-email.ts
A backend/src/modules/auth/verification.controller.ts
A backend/src/modules/auth/verification.service.ts
= backend/src/modules/customers/customers.module.ts
= backend/src/modules/dashboard/dashboard.module.ts
= backend/src/modules/expenses/expenses.module.ts
= backend/src/modules/inventory/inventory.module.ts
= backend/src/modules/products/products.module.ts
= backend/src/modules/purchases/purchases.module.ts
= backend/src/modules/reports/reports.module.ts
= backend/src/modules/sales/sales.module.ts
= backend/src/modules/settings/settings.module.ts
= backend/src/modules/suppliers/suppliers.module.ts
A backend/test/account.unit.test.cjs
A backend/test/atlas.unit.test.cjs
A backend/test/authorization.integration.test.cjs
A backend/test/authorization.unit.test.cjs
A backend/test/config-fixture.cjs
A backend/test/connection.integration.test.cjs
A backend/test/connection.unit.test.cjs
A backend/test/infrastructure.integration.test.cjs
A backend/test/readiness.unit.test.cjs
A backend/test/recovery.integration.test.cjs
A backend/test/recovery.unit.test.cjs
A backend/test/registration-fixture.cjs
A backend/test/registration.integration.test.cjs
A backend/test/registration.unit.test.cjs
A backend/test/security.unit.test.cjs
A backend/test/sessions.integration.test.cjs
A backend/test/sessions.unit.test.cjs
A backend/test/verification.integration.test.cjs
A backend/test/verification.unit.test.cjs
M backend/tsconfig.json
M docker-compose.yml
M docs/API-traceability.md
M docs/DDD.md
M docs/FRD.md
M docs/HLD.md
M docs/LLD.md
M docs/VALIDATION.md
A docs/development/ACCOUNT-SETTINGS-GUIDE.md
A docs/development/ANGULAR-INTEGRATION-REPORT.md
A docs/development/ANGULAR-UPGRADE-REPORT.md
A docs/development/ATLAS-CONNECTIVITY-DIAGNOSTICS.md
A docs/development/ATLAS-INITIALIZATION-REPORT.md
A docs/development/ATLAS-RECOVERY-REMEDIATION.md
A docs/development/ATLAS-SANDBOX-PREFLIGHT.md
A docs/development/AUTH-IMPLEMENTATION.md
A docs/development/AUTHORIZATION-GUIDE.md
A docs/development/BROWSER-COMPATIBILITY.md
A docs/development/BUSINESS-ONBOARDING-GUIDE.md
A docs/development/DEPENDENCY-SECURITY.md
A docs/development/FINAL-RELEASE-VALIDATION-v0.2.0.md
A docs/development/FINAL-VALIDATION-UNBLOCK-REPORT.md
A docs/development/FRONTEND-AUTH-GUIDE.md
A docs/development/GITHUB-RELEASE-PREPARATION.md
A docs/development/MANUAL-UAT.md
A docs/development/PERFORMANCE-REPORT.md
A docs/development/PROMPT-012A-ANGULAR-UPGRADE.md
A docs/development/RELEASE-ACCEPTANCE-v0.2.0.md
A docs/development/RELEASE-READINESS.md
A docs/development/SECURITY-TEST-REPORT.md
A docs/development/UAT-DEFECT-REPORT.md
M docs/openapi.yaml
A docs/releases/v0.2.0.md
M frontend/angular.json
A frontend/karma.conf.cjs
M frontend/package-lock.json
M frontend/package.json
A frontend/playwright.config.cjs
M frontend/proxy.conf.json
M frontend/src/app/app.component.ts
M frontend/src/app/app.routes.ts
A frontend/src/app/core/auth/account-profile.ts
A frontend/src/app/core/auth/auth-api.ts
A frontend/src/app/core/auth/auth-contract.ts
A frontend/src/app/core/auth/auth-guards.ts
A frontend/src/app/core/auth/auth-interceptor.ts
A frontend/src/app/core/auth/auth-link.ts
A frontend/src/app/core/auth/auth-session.ts
A frontend/src/app/core/auth/auth.spec.ts
A frontend/src/app/core/auth/cookie-coordinator.ts
A frontend/src/app/core/auth/onboarding-contract.ts
A frontend/src/app/features/auth/auth-form.html
A frontend/src/app/features/auth/auth-form.spec.ts
A frontend/src/app/features/auth/auth-form.ts
A frontend/src/app/features/auth/auth-layout.ts
A frontend/src/app/features/auth/onboarding-form.spec.ts
A frontend/src/app/features/auth/onboarding-form.ts
A frontend/src/app/features/auth/onboarding-landing.spec.ts
A frontend/src/app/features/auth/onboarding-landing.ts
A frontend/src/app/features/auth/onboarding-wizard.html
A frontend/src/app/features/auth/onboarding-wizard.scss
D frontend/src/app/features/auth/page.ts
M frontend/src/app/features/customers/page.ts
M frontend/src/app/features/dashboard/page.ts
M frontend/src/app/features/expenses/page.ts
M frontend/src/app/features/inventory/page.ts
M frontend/src/app/features/products/page.ts
M frontend/src/app/features/purchases/page.ts
M frontend/src/app/features/reports/page.ts
M frontend/src/app/features/sales/page.ts
A frontend/src/app/features/settings/account-settings.html
A frontend/src/app/features/settings/account-settings.scss
A frontend/src/app/features/settings/account-settings.spec.ts
A frontend/src/app/features/settings/account-settings.ts
M frontend/src/app/features/settings/page.ts
M frontend/src/app/features/suppliers/page.ts
A frontend/src/app/layouts/business-shell.ts
A frontend/src/boot.ts
M frontend/src/index.html
A frontend/src/main.browser-test.ts
M frontend/src/main.ts
M frontend/src/styles.scss
A frontend/test/browser/auth.spec.cjs
A frontend/test/browser/database.cjs
A frontend/test/browser/run.cjs
A frontend/test/browser/serve.cjs
A frontend/tsconfig.browser-test.json
= frontend/tsconfig.json
A frontend/tsconfig.spec.json
A test-support/gstin.cjs
A test-support/gstin.d.cts
```
