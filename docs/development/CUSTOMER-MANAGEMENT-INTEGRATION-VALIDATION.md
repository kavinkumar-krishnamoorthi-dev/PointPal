# Customer Management v0.4.0 · integration validation

23–24 December 2026 IST · Prompt 030 · [Tracker](CUSTOMER-MANAGEMENT-IMPLEMENTATION.md) · [Defects and gates](CUSTOMER-MANAGEMENT-RELEASE-READINESS.md) · [Owner checklist](CUSTOMER-MANAGEMENT-MANUAL-UAT.md)

## Provenance

Two sessions produced this evidence. **Session A** (Codex, 23 December 23:38 to 24 December 01:01) ran the complete regression but ended before saving this file. Its results are transcribed from the local session log and its unsaved draft. **Session B** (Claude Code, 24 December 21:18 to 21:40) repeated the benchmark, all browser engines, both unit suites and the customer backend suite. No application source changed between or during the sessions. Suites marked A only were not repeated in B.

## Coverage and evidence

The [design](CUSTOMER-MANAGEMENT-DESIGN-v0.4.0.md), [migration design](CUSTOMER-MANAGEMENT-MIGRATION-DESIGN.md), [backend record](CUSTOMER-MANAGEMENT-BACKEND-IMPLEMENTATION.md) and [Angular record](CUSTOMER-MANAGEMENT-FRONTEND-IMPLEMENTATION.md) establish the baseline. See [FRD §10](../FRD.md#10-customer-management) and [traceability](../API-traceability.md#customer-management-design-trace). All data is local and synthetic. The coverage descriptions come from the session A review. The owner [approved manual UAT](CUSTOMER-MANAGEMENT-MANUAL-UAT.md#owner-approval) on 25 December.

| Requirement / group | Expected outcome and observed evidence |
|---|---|
| CM-01, 08 · T01 | Separate active and archived lists. 27 buyers paged 25+2 and Back preserved the page. Prefix, exact phone and GSTIN searches, registration filter, name ordering, no-match and failed-read states were distinct. Search terms stayed out of the URL. Server tests rejected tampered, expired, wrong-purpose and changed query or tenant cursors. |
| CM-02, 04 · T02 | Minimal buyers, an unregistered business and a registered individual persisted. Normalization, allowlists, type and range errors, reserved paths, malformed IDs, unsupported fields and oversized requests covered. Literal markup remained inert. |
| CM-05, 06 · T03 | Regular registration required a matching state and structural GSTIN. Invalid PIN and conflicting billing state failed. Database assertions checked 33 billing, 07 shipping, independent city edits and an absent optional PIN. Switching to unregistered cleared GSTIN. Composition remained read-only. |
| CM-03, 07 · T04 | Wholesale and zero days persisted. An unset preference inherited the current business default. Settings changes affected inherited projections only. Two drafts produced a stale-version conflict and deliberate reapplication. |
| CM-09 · T05 | Archive stored actor and date. Restore retained the ID and cleared archive metadata. Competing restores yielded one success. Selection rejected archived buyers. |
| CM-10 · T06 | Active and archived evidence, matching GSTIN acknowledgement, ordinary override, cancellation, five-minute expiry, changed evidence and actor, key and payload binding. Same-intent retries preserved one result. |
| CM-02, 03, 09, 10 · T07 | Post-commit loss reconciled by receipt. A missing receipt required a deliberate same-key retry. Failed receipt or audit creation rolled back the transaction. |
| CM-01–11 · T08 | Bearer guard, membership, onboarding, permissions, tenant fence, foreign IDs, scope injection, CSRF, logout, reset and disabled access covered by real guarded requests. Browser tests exercised cross-tab logout and session loss during mutation. |
| CM-10, 11 · T09 | Activity returned actions, field identifiers and revisions only. Browser-to-database checks bound events and receipts to the synthetic owner and customer. Private values were absent from activity, receipt and audit projections. |
| CM-12 · T10 | Existing selection snapshots preserved. Wrong-tenant and archived selection rejected. Tenant invoices, payments, balances, stock movements and counters stayed empty after customer workflows. |
| CM-01–12 · T11 | 006 to 007, wrong-target refusal, lock exclusion, interruption, lost acknowledgement, synthetic BSON restore, validator rejection and drift passed. With an incomplete terminal ledger entry, reads and writes returned 503 and no customer was created. |
| T12, T13 | See [browser](#browser-coverage) and [performance](#performance). |

## Local execution

Windows, Node 22.23.5, npm 10.9.9, loopback rs0, Mailpit, the real Nest API, the Angular browserTest build and one Playwright worker with no configured retries. The owner authorized migration calls only inside isolated automated test fixtures (option 1). No manual migration, Atlas access, ordinary application database use, install or dependency update.

- Backend suites use NODE_ENV=test, POINTPAL_016_ISOLATED=1 and POINTPAL_017_ISOLATED=1. Settings media and browser suites also use POINTPAL_020A_ISOLATED=1 and a fresh owner-only POINTPAL_020A_TEST_ROOT outside the checkout and temporary tree.
- Browser runs also set POINTPAL_029_ISOLATED=1 and POINTPAL_029_SOURCE to a verified local 007 test database. [Preparation](../../frontend/test/browser/customer-fixture.cjs) copies schema metadata and seven terminal ledger entries into an empty target. No application rows are copied.
- Verified inventory: 28 application collections and one ledger, 94 indexes, 13 validators, seven applied migrations and zero pending operations.
- Keep the computer out of standby during timed runs. Session B held a process-scoped Windows execution request and changed no power settings.

## Commands and counts

Serial TAP suites use `node --test --test-reporter=tap --test-concurrency=1`.

| Check | Session A | Session B |
|---|---|---|
| Backend `npm.cmd run test:unit` | 131/131, 10 suites | 131/131, 10 suites, 16.5 s |
| Backend `npm.cmd run test:integration` | 96/96, 7 suites, 94.0 s | A only |
| 016 guards, interruption, migration, schema and validators with `--test-skip-pattern '^A: '` | 28/28 selected, 69.1 s | A only |
| Settings 017, 018, 019, 020a, 020b and 024 boundaries | 111/111, 457.3 s | A only |
| `test/028/*.test.cjs` | 37/37, 114.1 s | 37/37, 136.0 s |
| Angular `npm.cmd run test:unit` | 128/128 | 128/128 |
| Strict TypeScript, backend and three Angular configurations | Passed | Passed |
| Production and browserTest builds | Passed | Backend build repeated by the unit command. Existing Angular bundles were newer than all Angular source |
| `npm.cmd run openapi:validate` | Passed | Passed. 93 operations, 74 paths, 142 schemas, 153 references |
| CI preflight tests and both project checks | 7/7, passed | A only |
| Production and development audits | [Recorded results](DEPENDENCY-SECURITY.md) | A only |

Distinct tests: 403 backend + 128 Angular + 7 CI = 538, plus 60 browser cases and one benchmark. Session B repeats are not added to that total. Two older 016 scenarios need an empty fixed namespace, which holds retained data. They rely on Prompt 028 evidence: the empty-target scenario A and its dependent authentication case.

## Browser coverage

`node test/browser/run.cjs --reporter=list` from frontend, once per engine. The 60 cases include 11 customer cases.

| Engine | Session A first full attempt | Session B single full run | 20 / 200 row preview p95 ms, session B |
|---|---|---|---|
| WebKit | 58 passed, 1 failed (signature) of 59 | **60/60**, 4.0 min | 7.0 / 93.0 |
| Firefox | 58 passed, 1 failed (thermal teardown) of 59 | **60/60**, 4.2 min | 8.0 / 30.0 |
| Chromium | 1 failed (signature) of 60 | **60/60**, 3.3 min | 5.1 / 36.2 |

Session A then ran focused reruns. A focused WebKit run of 13 cases passed 12 and failed bank replacement. Test sequencing was corrected and focused checks passed on every engine. The multilingual reflow case was added during session A, which raised the count from 59 to 60. Session B used the corrected tests with assertions and timeouts unchanged.

Session B single samples: customer search feedback 39, 22 and 34 ms and visible result 132, 118 and 57 ms on WebKit, Firefox and Chromium, within the 100 ms and 1.5 s targets. Six signature saves processed in 2,040 to 3,612 ms.

## Interrupted runs

The Windows System log (Kernel-Power 506 and 507) shows the host entering Modern Standby during the unattended test runs. Times are IST.

| Interrupted run | Observation | Standby period | Assessment |
|---|---|---|---|
| Benchmark 1 | Fetch failed after 74 s, reported 00:48:17 | 00:45:02–00:47:44 | Overlap established |
| Benchmark 2 | 20 deadlines across six operations, reported 00:53:58 | 00:53:49–00:53:57 | Overlap established |
| Benchmark 3 | 117 s event-loop stall and 20 deadlines | 00:58:09–01:00:11 | Overlap established |
| Firefox thermal teardown | About a 26-minute clock gap | 23:41:01–00:18:24 | Overlap established |
| Prompt 029 WebKit Settings, four failures | 12.8-minute run reported at 23:31 | 23:13:17–23:30:54 | Overlap established. Individual failures not mapped |
| WebKit and Chromium signature | Upload outlasted a combined five-second assertion | Standby within each run | Possible contributor. Not proven |
| WebKit bank replacement | Save stayed disabled | None in the focused run | Not explained by standby |

## Performance

[Opt-in workload](../../backend/test/028/performance.cjs), `POINTPAL_028_BENCHMARK=1`, 24 December 21:18 to 21:24. 59,000 customers in ten tenants, 100,000 events on one target, 20 concurrent authenticated clients, one minute of warm-up and a 300.6 s sample. No standby event occurred. **7,440 requests, zero errors, zero timeouts.** Maximum event-loop delay 109 ms. Cold round 557 ms. Peak process RSS 305,388 KiB.

| Operation | Requests | p50 ms | p95 ms | p99 ms | p95 target ms | Result |
|---|---:|---:|---:|---:|---:|---|
| browse | 2976 | 212.9 | 299.0 | 371.0 | < 1000 | Met |
| search | 1860 | 212.3 | 300.4 | 369.6 | < 1000 | Met |
| detail | 1116 | 213.2 | 297.9 | 367.7 | < 750 | Met |
| activity | 744 | 214.0 | 299.0 | 366.5 | < 1000 | Met |
| review | 372 | 217.1 | 305.9 | 372.0 | < 750 | Met |
| write | 372 | 227.7 | 317.6 | 382.4 | < 1500 | Met |

All 13 query plans used the expected cm007 indexes with no collection scan or blocking sort, and examined at most 102 keys for 101 rows.

The three session A attempts failed and stay on record. The third completed its sample with 4,260 requests, 20 deadlines and p95 values of 630.6 to 674.6 ms, distorted by the stall. The [Prompt 028 results](CUSTOMER-MANAGEMENT-BACKEND-IMPLEMENTATION.md#measured-workload) of 325.5 to 344.8 ms p95 are consistent with this run. An earlier Prompt 028 run that missed the detail and review targets has not been explained. These are single-host loopback figures and do not predict production capacity.

## Release candidate verification

25 December 2026 IST · Prompt 031 · Fresh local runs with the v0.4.0 version records in place. No standby event occurred. These repeat existing tests and add no distinct cases.

| Check | Result |
|---|---|
| CI preflight | 7/7 and both project checks passed |
| Registry audits | Production: zero in both projects. Development: zero frontend, ten moderate backend with the same three accepted advisories |
| Backend `npm.cmd run test:integration` | 96/96, 7 suites, 77.5 s |
| Production and browserTest builds | Passed. Production initial 365.82 kB raw, customer route 49.54 kB raw |
| Migration 016 selection | 28/28, 56.1 s |
| Settings 017 to 020b and 024 boundaries | 111/111, 354.5 s |
| Hosted CI browser mode, first run | Chromium and Firefox 26/26. **WebKit 25/26** |
| Hosted CI browser mode, after correction | 26/26 on each engine |

Hosted CI runs the 26 authentication, onboarding and account cases. It skips the 34 Settings, customer and preview cases, which need the isolated local fixture. A green hosted run is not customer browser coverage.

**CM-031-ONB.** The WebKit failure was in the onboarding review test. It failed again once in 25 repeats. The wizard moves focus to the step heading on the next animation frame, and the test could type before that. An instrumented copy failed in two of 40 runs. In both, the heading held focus and the entry had not landed. Waiting for the heading focus first passed 40/40. The test now makes that check. No application change, and no assertion or timeout was relaxed. The onboarding source is unchanged from v0.3.0.

The first migration and Settings steps in this run did not execute because of a path error in the local run script. The Settings step exited 0 with zero tests and was discarded. The results above come from the corrected run.

## UI and accessibility

Automated cases cover 320, 768 and 1440 px layouts, 200% root text, multilingual content, validation focus, dialog focus and return, Escape and keyboard confirmation. Session A reviewed the nine Prompt 029 captures. Physical devices, native browser zoom, screen readers and WCAG conformance remain **unverified**.

## Owner handoff

Launch with the variables above plus POINTPAL_024_UAT=1 and `node test/browser/manual-uat.cjs` from frontend. It serves the production Angular bundle on 4329 and the API on 3329 with ephemeral keys and a new 007 copy. On 24 December the session started with one GST and one non-GST seller. Readiness, sign-in and Mailpit returned 200 and an anonymous customer request returned 401. These are setup checks, not acceptance results.

## Revision history

25 December 2026 IST · Prompt 031 · Added release candidate verification and CM-031-ONB.

25 December 2026 IST · Prompt 030 · Recorded overall owner UAT approval.

24 December 2026 IST · Prompt 030 · Initial record, combining recovered session A results with session B verification.
