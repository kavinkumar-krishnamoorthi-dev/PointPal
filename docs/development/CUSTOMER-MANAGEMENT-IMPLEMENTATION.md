# PointPal Customer Management implementation tracker

25 December 2026 IST · Prompt 031 · v0.4.0 development pre-release published

Prompt 027 baseline verified local main, origin/main tracking ref and peeled v0.3.0 at `b84aa3b55a54ec7cc4e62f14e63312c4d1d3552e`. Created local feature/customer-management from main. Both Prompt 026 files retained. Prompt 028 verified isolated local databases only.

## Status

| Prompt | State | Evidence or exit condition |
|---|---|---|
| 026 | Owner approved with safeguards | [Analysis](CUSTOMER-MANAGEMENT-ANALYSIS-v0.4.0.md), [plan](CUSTOMER-MANAGEMENT-IMPLEMENTATION-PLAN.md) |
| 027 | Owner approved | [Decision register](CUSTOMER-MANAGEMENT-DESIGN-v0.4.0.md), [007 design](CUSTOMER-MANAGEMENT-MIGRATION-DESIGN.md), [contract mapping](../API-traceability.md#customer-management-design-trace) |
| 028 | Owner approved | [Database, backend and regression evidence](CUSTOMER-MANAGEMENT-BACKEND-IMPLEMENTATION.md) |
| 029 | Owner approved | [Five Angular screens and workflow evidence](CUSTOMER-MANAGEMENT-FRONTEND-IMPLEMENTATION.md) |
| 030 | Owner UAT approved 25 December 2026 IST | [Integrated evidence](CUSTOMER-MANAGEMENT-INTEGRATION-VALIDATION.md), [manual UAT](CUSTOMER-MANAGEMENT-MANUAL-UAT.md), [open gates](CUSTOMER-MANAGEMENT-RELEASE-READINESS.md) |
| 031 | Development pre-release published 25 December 2026 IST. Deployment and Atlas not authorized | [Release notes](../releases/v0.4.0.md), [release gates](CUSTOMER-MANAGEMENT-RELEASE-READINESS.md) |

## Delivery trace

Server and Angular functionality cover CM-01 through CM-11. CM-12 covers only internal eligibility and the future snapshot boundary. Each AC maps to the matching numbered [FRD §10](../FRD.md#10-customer-management) criterion. Test groups refer to the [plan matrix](CUSTOMER-MANAGEMENT-IMPLEMENTATION-PLAN.md#4-acceptance-and-test-matrix). T08, T09, T11 and T12 apply across surfaces. Writes use customers, auditLogs and idempotencyKeys in one transaction. Reads use customer projections and a minimal Settings tier lookup where required. See [Prompt 030](CUSTOMER-MANAGEMENT-INTEGRATION-VALIDATION.md) for results and limitations.

| Requirement | Acceptance | Decision | Operations or boundary | Test groups |
|---|---|---|---|---|
| CM-01 | AC-CM-01 | D03, D06 | getCustomers, searchCustomers | T01, T13 |
| CM-02 | AC-CM-02 | D03, D08 | postCustomers, getCustomerReceipt | T02, T06, T07 |
| CM-03 | AC-CM-03 | D04 | getCustomersId, patchCustomersId, getCustomerReceipt | T04, T07, T10 |
| CM-04 | AC-CM-04 | D01 | postCustomers, getCustomersId, patchCustomersId | T02 |
| CM-05 | AC-CM-05 | D02 | postCustomers, getCustomersId, patchCustomersId | T03 |
| CM-06 | AC-CM-06 | D02 | postCustomers, getCustomersId, patchCustomersId | T03 |
| CM-07 | AC-CM-07 | D01, D07 | postCustomers, getCustomersId, patchCustomersId | T04 |
| CM-08 | AC-CM-08 | D03, D06 | getCustomers, searchCustomers | T01, T13 |
| CM-09 | AC-CM-09 | D03 | postCustomersIdArchive, postCustomersIdRestore, getCustomerReceipt | T05, T07 |
| CM-10 | AC-CM-10 | D03, D05 | checkCustomerDuplicates, postCustomers, patchCustomersId, postCustomersIdRestore, getCustomerReceipt | T06, T07, T09 |
| CM-11 | AC-CM-11 | D05 | getCustomerActivity | T09 |
| CM-12 | AC-CM-12 | D04, D07 | Internal selection boundary. getCustomersIdTransactions remains deferred. | T10 |

## Acceptance by stage

**028 · Persistence and backend.** Use isolated synthetic replicas and real guarded requests. Verify missing credentials, incomplete setup, disabled principal, read-only versus write grants, logout/reset races, forged scope, distinct outlets, cross-tenant IDs, cursors, keys and proof substitution. Test all statuses, closed DTOs, invalid dates and nested input, reserved paths, PII projection and redaction. Exercise duplicate collisions under parallel keys, stale review, lost acknowledgement, no-op edits and rollback after injected failures. Expect only the authorized tenant to change. Prove T11 using the full [recovery matrix](CUSTOMER-MANAGEMENT-MIGRATION-DESIGN.md#4-evidence-required-from-028). Archive and restore must not touch posted data. Verify current Auth and Settings policies and 006-only behavior. Record actual query plans and measured inventory. No external migration.

**029 · Angular.** Validate typed serialization and explicit nulls, address copy, independent tax and tier controls, warning and strong acknowledgement flows, double clicks, navigation protection, restore with stale match, expired cursor, receipt recovery, rejected updates, two tabs and auth loss. Test all five views with keyboard, focus, live announcements, long content, 200% zoom and widths 320, 768 and 1440 CSS pixels. No private browser storage or real personal test data. Confirm route guards and interceptor behavior on read and write failures.

**030 · Integrated acceptance.** Run the [regression protocol](CUSTOMER-MANAGEMENT-IMPLEMENTATION-PLAN.md#regression-and-evidence) including separately invoked migration and Settings suites. Verify session rotation, onboarding, business profile, private images, financial defaults, payment settings, history isolation and immutable synthetic buyer projections. Check OpenAPI parity, builds, dependency and tooling risk with fresh evidence. Prior v0.3.0 exceptions do not transfer. Archive original failures and reruns separately. Owner UAT should exercise a GST and non-GST seller, independent customer registration, duplicate and override, corrections, tier inheritance, cross-tab conflict, archive/restore, history and responsive accessibility. No financial acceptance until its source modules exist.

### Performance design targets

The owner approved these local engineering targets for 028/030. Production guarantees require independent validation. Seed 10 synthetic tenants with 50,000 customers in the largest and 1,000 in each other tenant. Include 20% archived, both supported registrations, 30% absent contacts, 1,000 shared name prefixes, repeated contact values, distinct GSTINs and multi-page equal-time events. Generate at least 100,000 customer events including a single deep history. Keep identifiers fictional and logs redacted.

At 20 concurrent authenticated clients, warm for one minute and sample at least five minutes. Use independent intents and avoid accidental contention except in designated race tests. Mix 40% browse, 25% search, 15% detail, 10% activity and 10% review/write. Include cold reads separately, common and missing terms, default and maximum limit, late cursors and secondary tenants. Measure p50/p95/p99 per operation, errors, timeout rate, scanned keys/docs, returned rows, query stages and any sorts. Report rate-limit tests separately. Seek p95 below 1 s for list/search/activity per NFR-03, 750 ms detail/review and 1.5 s writes. Target visible input feedback within 100 ms and results within 1.5 s after submit on the reference setup. Investigate regressions, full scans, unbounded sorts and any incorrect results. No forced pass on undersized fixtures.

## Validation record

See [Prompt 028 backend validation](CUSTOMER-MANAGEMENT-BACKEND-IMPLEMENTATION.md) for guarded 006 → 007 execution, T01–T11 server cases, T13 plans, timings and limitations. Prompt 029 addresses browser coverage and T12. Integrated acceptance and owner UAT remain pending. Preserve the design-only evidence below.

### Prompt 027 · 23 December 2026 IST

- Backend `npm.cmd run openapi:validate` passed OpenAPI 3.0.3 validation, local references and exact method/path trace parity. API 1.2.0-draft has 93 operations, 74 paths, 142 schemas and 153 distinct local references. Fixed an initially null search parameter list.
- A read-only Node comparison against the v0.3.0 tag verified unchanged unrelated paths, components and the planned financial history operation. Checked all ten customer operations for planned status, Bearer, status codes and required command keys, and all 30 operation-to-CM links. Added the missing CM-10 receipt lookup trace.
- In-memory Ajv structural checks passed 45 positive and negative schema cases after explicitly including null in three nullable PATCH enums. These checks cover JSON structure, not server normalization, domain enforcement or external formats.
- Four prior Settings contract tests passed in 5.24 s using existing compiled artifacts. From backend, ran `node --test --test-name-pattern='OpenAPI|asset API contract|all eleven Settings operations' test/018/domain.test.cjs test/019/numbering.unit.test.cjs test/020a/codec.test.cjs test/020b/domain.test.cjs`.
- Checked local links and anchors, Markdown table widths, 12 acceptance mappings, eight decisions, 13 test groups and a sensitive-pattern scan of the documentation changes. Checked tracked and untracked whitespace separately with Git and verified an empty staging area. No runtime, dependency or deployment edits.

### Prompt 028 · 23 December 2026 IST

- CM-01 through CM-11 implemented across ten directory operations. CM-12 is limited to future selection and snapshot compatibility. OpenAPI 1.2.0, 30 trace links and 45 schema cases checked.
- Local 007 verified 28 application collections, one ledger, 94 indexes, 13 validators, seven migrations and no pending operations. Guarded recovery and restored synthetic data passed.
- All 36 focused backend cases passed, including authorization races and post-commit response loss. The final standalone load test met all six p95 budgets across 7,440 sampled responses. Preserve the [earlier misses and detailed measurements](CUSTOMER-MANAGEMENT-BACKEND-IMPLEMENTATION.md#measured-workload) for reassessment in integrated acceptance.
- No Atlas work, Angular delivery, financial writes, exports or publication. Prompt 029 awaits owner review.

### Prompt 029 · 23 December 2026 IST

- All five Angular screens are implemented, with CM-01–11 mapped to ten API operations. CM-12 stays limited to the approved non-financial boundary.
- The [frontend report](CUSTOMER-MANAGEMENT-FRONTEND-IMPLEMENTATION.md) records 128 passing Angular tests, all 59 cases passing per engine across full and focused runs, strict checks, production bundle impact, nine ignored screenshots and the original Chromium and WebKit failures.
- Local 007 verification used schema-only synthetic fixtures with the terminal ledger. No migration runner or Atlas access. Prompt 030 is pending owner review.

### Prompt 030 · 24 December 2026 IST

See the [integrated validation matrix](CUSTOMER-MANAGEMENT-INTEGRATION-VALIDATION.md#coverage-and-evidence) for T01–T13. The test harness now checks persisted customer versions and private history and can launch owner UAT from verified 007 metadata. An uninterrupted 24 December repeat passed all 60 browser cases on each engine and all six performance targets with zero errors. Earlier interruptions matched logged host standby periods. The owner approved UAT on 25 December without itemized results. The owner then accepted both security findings for the development pre-release only.

## Revision history

25 December 2026 IST · Post-release · Owner approved and applied 006 and 007 to the Atlas Sandbox without a backup. See the [execution record](ATLAS-UPGRADE-006-007-RUNBOOK.md#execution-record).

25 December 2026 IST · Post-release · Prepared the guarded 007 Atlas target and [upgrade runbook](ATLAS-UPGRADE-006-007-RUNBOOK.md). No Atlas change.

25 December 2026 IST · Prompt 031 · Published the v0.4.0 pre-release and recorded hosted CI results.

25 December 2026 IST · Prompt 031 · Local release preparation. Version records, release notes and risk acceptance added.

24 December 2026 IST · Prompt 030 · Owner approved Prompt 029 and isolated automated migration fixtures. Added separate integrated, manual and release records.

23 December 2026 IST · Prompt 027 · Initial tracker. Owner decision scope is D01–D08. No automatic start of 028.

23 December 2026 IST · Prompt 028 · Owner approved Prompt 027, six indexes subject to plan review, five-minute review, 15-minute cursors, performance targets and additive 007. See the [backend report](CUSTOMER-MANAGEMENT-BACKEND-IMPLEMENTATION.md) for measured results and remaining work.

23 December 2026 IST · Prompt 029 · Owner approved Prompt 028. Implemented the five customer screens and local 007 browser harness. See the [frontend evidence](CUSTOMER-MANAGEMENT-FRONTEND-IMPLEMENTATION.md).
