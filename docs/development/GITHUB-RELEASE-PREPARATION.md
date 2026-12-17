# GitHub preparation for v0.2.0

**17 December 2026 · Validated locally, awaiting publication prompt.** See the [final resume report](FINAL-RESUME-REPORT.md) and [owner approvals](RELEASE-ACCEPTANCE-v0.2.0.md). The authenticated preflight found the approved public origin with no branches or tags. Actions is enabled with read-default workflow tokens. No remote change was made.

## Authorized sequence for the later publication stage

The foundation uses floating Node 22 and an unguarded npm install on push or pull request. A candidate change cannot protect that older commit. Wait for the publication prompt and successful validation. Stop on any unexpected state. Never force-push or change visibility.

1. Verify authenticated access to `https://github.com/kavinkumar-krishnamoorthi-dev/PointPal`, empty refs, local ancestry and the approved candidate SHA.
2. Record public visibility and original Actions settings, including enablement, allowed actions and default workflow permissions.
3. Temporarily disable Actions for the repository solely for safe branch initialization.
4. Read the setting back independently. Do not push unless disabled.
5. Push exactly `598525d72b70335c2bc5e0f706a10e78f4df1cbb` to `main`. Keep this root commit unchanged.
6. Verify remote main points to that SHA and Actions remains disabled.
7. Publish the validated `feature/authentication` commit containing the corrected workflow, while Actions is still disabled.
8. Verify both remote refs, compare the workflow at the exact feature SHA and confirm no legacy run is queued.
9. Re-enable Actions and read back the original settings. On interruption, halt further publication, restore the original setting and verify it. Keep main unchanged and do not manually rerun the foundation workflow.
10. Open the draft PR from the verified feature branch to main. No merge, tag, release or deployment is authorized.
11. Observe the corrected workflow on the PR opened event. Neither workflow declares workflow_dispatch. Do not rely on manual dispatch or replay of a disabled push. If no candidate run appears, stop and inspect the event and workflow revision.
12. Verify that both matrix jobs select Node 22.23.5 and run the reviewed tooling gate before their first dependency installation, including the second backend install in the frontend job. Stop on missing, unknown or unaccepted evidence.
13. Compare the PR head SHA, checked-out revision and hosted results with the published candidate. Record the run ID and job results. [GitHub PR events](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#pull_request) normally target a merge ref. The candidate checkout explicitly selects the head SHA for this review.

The candidate retains checkout and setup-node v4 with read-only contents permission and no persisted checkout credentials. It uses local Compose infrastructure, isolated databases and Mailpit without Atlas credentials. There are no publish or deployment steps. The old main workflow remains unsafe for direct main pushes before the candidate lands. Do not push to main again or open unrelated PRs during this interval. The hosted gate remains mandatory.

The [owner decisions](RELEASE-ACCEPTANCE-v0.2.0.md) supersede the historical approval status below. The owner temporarily accepted five frontend and 18 backend moderate development findings, restricted local npm use pending remediation and hosted npm risk subject to preflight. The profile p95 of 360.2 ms against 300 ms is accepted for development. Mailpit storage is temporary. The remaining 19 validators are deferred to their modules. Public production stays blocked. Prior remediation regression passed 362/362 across 287 distinct tests, up from 350 executions. The final 181-file inventory supersedes the historical list. Recheck it against the private manifest before staging. Hosted gate evidence is outstanding.

## Historical owner decisions and repository state · 13 December 2026

| Gate | Preflight evidence on 2026-12-13 |
| --- | --- |
| Milestone scope | Owner described v0.2.0 as a development milestone. Public production prerequisites remain open. |
| Manual authentication UAT | Owner completion and exceptions have not been recorded. The integration report contains automated evidence. |
| Local and hosted npm risk | Separate temporary acceptances pending. A push to the feature branch can start the workflow immediately. |
| Development advisories | Five frontend and eighteen backend moderate entries. Disposition pending. |
| Profile performance | Owner disposition pending. Profile reads measured 258.2/360.2/367.8 ms p50/p95/p99 across the prior bounded run, with zero errors in 428 total requests. The provisional p95 target is 300 ms. |
| Repository | The existing remote is named `orign`. Both URLs match the authorized public PointPal repository. Fetch succeeded. GitHub lists main as the default name, zero branches and tags, and returns HTTP 409 for the empty commit history. The main branch API returns 404. No applicable main protection setting could be verified. |
| PR and workflow | Zero matching open PRs, published releases and remote workflows. The feature branch is local. An owner-authorized main base is required before a PR can be created. Populating main falls outside the existing grant. |
| Authentication | GitHub CLI was unavailable. Git Credential Manager lists an account. A noninteractive authenticated read returned 401. Write permission is unverified. Interactive authentication by the owner is required. |
| History | Local main, develop and feature/authentication point to foundation commit `598525d72b70335c2bc5e0f706a10e78f4df1cbb`. Staged and stash inventories were empty. |

## Source and release review

The preflight compared all 154 original working files with the combined integration and recovery manifests. All paths, hashes and the existing environment fingerprint matched. The detached Angular upgrade worktree, Angular 20/21 archives, integration snapshot, final manifest and prior verification evidence remain available locally.

| Scope | Review result |
| --- | --- |
| Registration and mail | Transactional signup includes pending identity, tenant, owner, outlet, settings, token hash and outbox event. Verification and recovery have expiry checks. The worker leases jobs, retries boundedly and scrubs encrypted secrets. |
| Session and authorization | Access guards validate current DB-backed identity and session. Business policies require completed onboarding. Repository filters scope reads, updates, joins and related records. Rotation and revocation are serialized. |
| Angular and account management | Lazy guarded routes, reactive forms, same-origin cookie operations and Web Locks remain in place. Password confirmation stays in the UI. The profile uses optimistic concurrency. Activity cursor lookup and page queries share the same tenant/actor scope. |
| Persistence and contract | Schemas, migration scripts, transaction coordinator, indexes and route/status traceability were included in review. No new database or wire change is proposed. |
| Diagnostics and fixtures | The concurrency probe is confined to the browser-test entry point. Sensitive responses use no-store. Application error handling redacts sensitive fields. Test signing and encryption keys are generated independently. The tracked environment template leaves both keys empty. |
| Incomplete scope | The business modules are guarded placeholders. Production mail, distributed throttling and production ingress remain release prerequisites. No new business feature or application-code fix was introduced in this preflight. |

## Dependency evidence · 13 December 2026

Node 22.23.5, Angular framework/Material/CDK 22.3.3, CLI/build 22.3.1, frontend TypeScript 6.0.3, Playwright 1.65.2 and Karma 6.4.4 matched. The backend resolves NestJS 11.2.12, Mongoose 9.13.3, MongoDB driver 7.9.1, BSON 7.3.4 and Jest 30.4.2. Both complete npm trees passed. Both production audits returned zero. The installed frontend packages and its lockfile contained zero tar, pacote and node-gyp copies. The previously addressed MongoDB advisories were absent.

| Tree and affected path | Advisory and upstream fix | Exposure and disposition |
| --- | --- | --- |
| Karma 6.4.4 → glob 7.2.3, directly and through rimraf 3.0.2 | GHSA-c6wh-w8c3-cv3g, fixed in glob 14.0.6 | Five moderate entries in the frontend full audit. Both parents require glob 7. Keep checkout paths free of braces and file discovery patterns controlled. Await a supported consumer update. |
| Jest tooling → @jest/reporters / coverage tooling → glob 10.5.0 and test-exclude → glob 7.2.3 | GHSA-3g3m-2fjr-6pw4 affects 10.5.0, fixed in 13.0.7. GHSA-c6wh-w8c3-cv3g affects both copies, fixed in 14.0.6. | Test discovery and coverage have workspace access. Restrict test inputs and isolate untrusted worktrees. The prior supported Jest upgrade evaluation did not improve the audit. |
| Backend glob tooling → minimatch 9.0.9 | GHSA-g3hv-75wg-m249 and GHSA-c859-jr93-m5j4. Their reported ranges end before 11.0.1 and at 11.0.7, respectively. | The two backend rows account for eighteen moderate package entries together. Keep patterns trusted and retest compatible upstream updates. No runner replacement or forced override is proposed. |

The effective Windows npm command now runs **npm 11.14.1 with tar 7.5.13** from the user prefix. The adjacent Node distribution still bundles npm 10.9.9 with tar 7.5.22. The wrapper gives the prefix installation precedence. Both copies fall below the 8.0.2 fixed minimum. Fresh integrity-checked upstream archives for stable npm 10.9.11, 11.21.3 and 12.2.3 all bundle tar 7.5.22. Changing to any of those releases would leave this advisory open. [Tar advisory](https://github.com/advisories/GHSA-7c32-79xj-j3jp)

The Node release index identifies npm 10.9.9 for the workflow's Node 22.23.5 pin. Hosted npm ci extracts dependency archives in both jobs and during the frontend job's backend install. Actual runner versions and hosted outcomes remain unobserved. Use integrity-checked lockfiles and trusted registry inputs, limit workflow privileges and follow the controlled publication sequence above. Future production builds need their own tooling review. [Node distribution index](https://nodejs.org/dist/index.json)

## Verification record

| Check | Evidence |
| --- | --- |
| Fresh preflight | Full and production audits for both projects, full dependency trees, backend and all three frontend TypeScript configurations passed. OpenAPI 3.0.3 and exact traceability passed with 83 operations, 66 paths, 109 schemas and 95 distinct local references. |
| Database | Existing MongoDB 8.0.38 container and volume were restarted. Read-only status and dry-run checks confirmed migrations 001–005 applied and zero blockers. Collection/index/validator and document fingerprints matched the 012B snapshot across 29 collections and five records. No apply or restore was run. |
| Prior automated baseline | Prompt 012B passed 101 backend unit, 94 replica-set integration, 35 Karma and 22 browser cases per engine. Chromium, Firefox and WebKit passed. Total 252 distinct cases and 296 executions. Both builds and clean installations passed during that stage. |
| Release-candidate rerun | Local remediation regression, builds, type checks, contract validation, audits and dry run completed using installed dependencies. Refresh clean-install evidence and the final staged review before committing. |
| Hosted evidence | No commit SHA, run ID, job result or hosted test count. The workflow uses push and pull_request, Ubuntu, Node 22.23.5, npm ci, Karma, sequential Playwright engines, backend Jest VM modules, a local replica set and Mailpit, and contract validation. No deployment step or production secret references were found. |
| Workflow hardening | Workflow permissions and job timeout currently inherit defaults. Before publication, make the intended read-only repository token and bounded job duration explicit and review checkout credential persistence. |
| Browser and accessibility | Four widths from 360 to 1440 px and selected keyboard, reduced-motion and palette checks passed in the integration baseline. Physical Safari/iOS, assistive technology and full WCAG 2.2 AA conformance remain unverified. |

The working-tree and reachable-history scan checked credential formats, private keys, credential-bearing URIs, secret assignments and sensitive artifact paths without logging values. The local .env file is ignored. Neither test output, dependency/build directories, database dumps nor local recovery archives belong in the proposed commit. Some documentation records local evidence locations. Review those references for public readability before staging.

## Versioning, publication and rollback

The milestone identifier is v0.2.0 in the changelog, release notes and README. Both npm projects are private, with versionless manifests and lockfile roots. There is no application version display. OpenAPI info.version tracks the specification revision (1.0.1-draft), separately from this milestone. Preserve those conventions, dependency resolutions and /api/v1 paths.

After final validation, refresh the reviewed inventory and inspect the complete proposed diff. The proposed subject is `feat(auth): complete PointPal authentication and account management for v0.2.0`. Follow the authorized sequence above only in the separately instructed publication stage.

Before a local rollback, verify the 012B manifest and preserve any later edits, including this preparation. The integration report describes restoring affected files from the external snapshot. Keep the original recovery archives private. The foundation SHA is recorded above; a release-candidate SHA has not been created. [Integration recovery instructions](ANGULAR-INTEGRATION-REPORT.md)

## Historical proposed file inventory · 13 December 2026

146 paths differ from the foundation commit, including existing untracked implementation. A means proposed addition, M modification and D deletion. None are staged.

<details>
<summary>CI workflow (1)</summary>

```text
M .github/workflows/ci.yml
```

</details>

<details>
<summary>Development and build configuration (7)</summary>

```text
M .gitignore
M backend/.env.example
M backend/tsconfig.json
M docker-compose.yml
M frontend/angular.json
M frontend/proxy.conf.json
A frontend/tsconfig.browser-test.json
```

</details>

<details>
<summary>Release notes and contributor documentation (5)</summary>

```text
A AGENTS.md
A CHANGELOG.md
A docs/development/GITHUB-RELEASE-PREPARATION.md
A docs/releases/v0.2.0.md
M README.md
```

</details>

<details>
<summary>Manifests and lockfiles (4)</summary>

```text
M backend/package-lock.json
M backend/package.json
M frontend/package-lock.json
M frontend/package.json
```

</details>

<details>
<summary>Tests and verification tooling (31)</summary>

```text
A backend/scripts/validate-openapi.cjs
A backend/scripts/wait-test-services.cjs
A backend/test/account.unit.test.cjs
A backend/test/authorization.integration.test.cjs
A backend/test/authorization.unit.test.cjs
A backend/test/config-fixture.cjs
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
A frontend/karma.conf.cjs
A frontend/playwright.config.cjs
A frontend/src/app/core/auth/auth.spec.ts
A frontend/src/app/features/auth/auth-form.spec.ts
A frontend/src/app/features/auth/onboarding-form.spec.ts
A frontend/src/app/features/auth/onboarding-landing.spec.ts
A frontend/src/app/features/settings/account-settings.spec.ts
A frontend/src/main.browser-test.ts
A frontend/test/browser/auth.spec.cjs
A frontend/test/browser/database.cjs
A frontend/test/browser/run.cjs
A frontend/test/browser/serve.cjs
A frontend/tsconfig.spec.json
```

</details>

<details>
<summary>Application source (71)</summary>

```text
M backend/src/app.module.ts
A backend/src/common/authorization-policy.ts
A backend/src/common/authorization.guard.ts
A backend/src/common/http.ts
A backend/src/common/throttling.ts
A backend/src/config/config.ts
A backend/src/config/provider.ts
A backend/src/database/database.module.ts
A backend/src/database/health.controller.ts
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
M frontend/src/app/app.component.ts
M frontend/src/app/app.routes.ts
A frontend/src/app/core/auth/account-profile.ts
A frontend/src/app/core/auth/auth-api.ts
A frontend/src/app/core/auth/auth-contract.ts
A frontend/src/app/core/auth/auth-guards.ts
A frontend/src/app/core/auth/auth-interceptor.ts
A frontend/src/app/core/auth/auth-link.ts
A frontend/src/app/core/auth/auth-session.ts
A frontend/src/app/core/auth/cookie-coordinator.ts
A frontend/src/app/core/auth/onboarding-contract.ts
A frontend/src/app/features/auth/auth-form.html
A frontend/src/app/features/auth/auth-form.ts
A frontend/src/app/features/auth/auth-layout.ts
A frontend/src/app/features/auth/onboarding-form.ts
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
A frontend/src/app/features/settings/account-settings.ts
M frontend/src/app/features/settings/page.ts
M frontend/src/app/features/suppliers/page.ts
A frontend/src/app/layouts/business-shell.ts
A frontend/src/boot.ts
M frontend/src/index.html
M frontend/src/main.ts
M frontend/src/styles.scss
```

</details>

<details>
<summary>Database migrations (7)</summary>

```text
A backend/src/database/migrations/auth-v1.json
A backend/src/database/migrations/cli.ts
A backend/src/database/migrations/migrate.ts
A backend/src/database/migrations/onboarding-pin-v5.ts
A backend/src/database/migrations/recovery-v4.ts
A backend/src/database/migrations/sessions-v3.ts
A backend/src/database/migrations/verification-v2.ts
```

</details>

<details>
<summary>Requirements, design, contract and verification (20)</summary>

```text
M docs/API-traceability.md
M docs/DDD.md
A docs/development/ACCOUNT-SETTINGS-GUIDE.md
A docs/development/ANGULAR-INTEGRATION-REPORT.md
A docs/development/ANGULAR-UPGRADE-REPORT.md
A docs/development/AUTH-IMPLEMENTATION.md
A docs/development/AUTHORIZATION-GUIDE.md
A docs/development/BROWSER-COMPATIBILITY.md
A docs/development/BUSINESS-ONBOARDING-GUIDE.md
A docs/development/DEPENDENCY-SECURITY.md
A docs/development/FRONTEND-AUTH-GUIDE.md
A docs/development/PERFORMANCE-REPORT.md
A docs/development/PROMPT-012A-ANGULAR-UPGRADE.md
A docs/development/RELEASE-READINESS.md
A docs/development/SECURITY-TEST-REPORT.md
M docs/FRD.md
M docs/HLD.md
M docs/LLD.md
M docs/openapi.yaml
M docs/VALIDATION.md
```

</details>
