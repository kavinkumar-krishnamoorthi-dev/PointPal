# Backend connection recovery and diagnostic hardening

17 December 2026 · PointPal v0.2.0 · `feature/authentication`

**Complete for development.** PP-INFRA-002, PP-INFRA-003, PP-DIAG-001 and PP-DIAG-002 passed local validation. The development API is running the tested build on the Sandbox. Publication awaits final release validation.

## Scope and evidence

The [original investigation](ATLAS-CONNECTIVITY-DIAGNOSTICS.md) established that the API stayed disconnected after independent clients recovered. The original TLS alert 80 trigger, the 00:29:09 HTTP endpoint, exception and transaction outcome remain unknown. The 00:29:11 worker warning could have a separate cause.

The baseline at `598525d72b70335c2bc5e0f706a10e78f4df1cbb` had 39 tracked modifications, one tracked deletion, 120 untracked files and nothing staged. A local recovery directory holds the status, SHA-256 manifest and 169 pre-change files excluding environment files. If rollback is needed, compare affected files with that snapshot and preserve intervening edits. Restore only reviewed paths, rebuild and check readiness. No database rollback is required.

## Defects and implementation

| ID | Corrective action | Regression evidence |
| --- | --- | --- |
| PP-INFRA-002 | [DatabaseLifecycle](../../backend/src/database/connection-lifecycle.ts) owns initial open and failed-client cleanup on one Mongoose connection. The driver owns later topology recovery. | [Loopback fault test](../../backend/test/connection.integration.test.cjs) and [timing tests](../../backend/test/connection.unit.test.cjs) |
| PP-INFRA-003 | [AuthEmailWorker](../../backend/src/modules/auth/auth-email-worker.ts) probes the primary before a sweep. It stops claiming on detected loss and resumes on its existing schedule. | Interrupted claim, automatic lease recovery, stale settlement rejection, secret removal, failed primary check, loss during sweep and single timer |
| PP-DIAG-001 | [Bounded error classification](../../backend/src/common/failure-diagnostics.ts) inspects driver causes and replica member errors, including the unbuffered Mongoose guard. | Cyclic nested causes, allowlisted labels, authentication, pool, network and unknown errors |
| PP-DIAG-002 | [HTTP filter](../../backend/src/common/http.ts) logs sanitized 5xx context. [Transactions](../../backend/src/database/database.module.ts) records the latest coordinator outcome per request. | Failed signup, reset lookup failure, safe route templates, unknown commit, no replay and redaction |

### Connection ownership

The former lazy Nest integration discarded the rejected first open. In installed Mongoose 9.13.3, `openUri` creates a new client. Once open, topology events update connection state and MongoDB driver 7.9.1 monitors connectivity. The new global provider exposes the same Nest connection token to existing models. It opens immediately with buffering, auto-create and auto-index disabled. A failed attempt closes its client before scheduling a retry. No application reconnect loop starts on a later disconnect.

| Control | Effective value |
| --- | --- |
| Initial retry | 1 s base, multiplied by 2 after each failure |
| Delay bounds | ±20% jitter on the capped base, maximum final delay 30 s |
| Concurrency | One opening attempt or one scheduled retry, continuing until success or shutdown |
| Driver limits | 10 s server selection and 10 s socket connection timeout. DNS and cleanup can add elapsed time to these driver stage limits. |
| Readiness | Existing 2 s abort signal for a primary hello with replica-set name. HTTP 503 on failure. Liveness stays independent. |
| Shutdown | Cancel the retry timer, await an in-flight open, let active work drain and destroy the connection. Remove owned handlers after deferred emissions. |

Existing origin, bearer, session, membership and permission checks still apply. The API rejects unavailable authentication and activity operations using the shared `DATABASE_NOT_READY` HTTP 503 envelope. The contract documents this response on 14 implemented operations in addition to readiness. Unknown exceptions and uncertain commit results retain a generic 500. No application mutation is queued for retry. Existing driver transaction semantics remain in effect.

### Worker and diagnostics

The worker retains its configured schedule, single active drain, batch size, SMTP deadlines, retry budget and terminal secret cleanup. A disconnect skips queue work. A failed writable-primary probe prevents the sweep. Availability is checked again before claims and before sending. A race after a check can still fail a database operation. The next scheduled pass can recover pending or expired leased work using a fresh lease ID. Existing fencing protects settlement. SMTP remains **at least once**. An ambiguous acknowledgement or failed settlement after a send can lead to duplicate delivery.

Diagnostics distinguish disconnection, server selection, network, DNS, TCP, TLS, authentication, pool, database, validation and unclassified failures. The installed unbuffered collection guard has no code, so a narrow message signature identifies it without emitting its text. Traversal tracks visited errors. Logs retain selected classifications, numeric database codes and three approved driver labels. The new diagnostics exclude raw exceptions, connection strings, request bodies, cookies, tokens, encrypted delivery material, addresses and GSTINs.

HTTP diagnostics include the generated reference, method, registered Express template or `unmatched`, elapsed time, driver availability and latest transaction outcome. A completed coordinator call records `committed`. A failed work callback follows the abort path and records `aborted`. Ambiguous commit errors record `unknown`. A request with no transaction records `not-applicable`. HTTP status alone never establishes a commit or rollback. Repeated connection, worker and readiness warnings are grouped in one-minute windows. Distinct application failure references remain available.

## Validation

Tests used the installed dependencies and a separate build directory. The fault fixture interrupted only its own ephemeral loopback proxy. It allowed the first open to fail, verified live 200 and ready 503, rejected a signup and preserved 401 for missing bearer authentication. It restored the proxy, observed ready 200 without restarting and confirmed the failed signup was absent. Two later interruptions recovered on the same driver client, model and listener count with no replacement pool. A lease interrupted before SMTP was reclaimed once. Only the current worker could settle it. The fixture used a test transport.

An early fault-test attempt found a recursive test spy. Capturing the original claim method before spying corrected the harness. Windows subsequently reported insufficient paging space during concurrent test work. Both local containers exited. The existing containers were started again using the existing MongoDB volume. Mailpit uses temporary storage, so its previous inbox cannot be assumed to survive. Interrupted runs and duplicate executions are excluded from totals. A Firefox run spanned a host clock jump of roughly nine hours. Two cases timed out. Both passed targeted reruns and all 25 passed together in a subsequent uninterrupted Firefox run.

| Suite | Distinct cases | Passing executions |
| --- | ---: | ---: |
| Backend unit | 131 | 131 |
| Backend replica-set integration | 96 | 96 |
| Angular unit | 35 | 35 |
| Browser workflows on Chromium, Firefox, WebKit and Edge | 25 | 100 |
| Total | **287** | **362** |

The prior 350 executions represented 275 distinct cases. This change adds 11 backend unit cases and one integration scenario. The earlier manual UAT result remains 19/19. No new manual UAT or automated Atlas failure injection was performed.

Both production builds and the backend, Angular application, browser test and Jasmine type checks passed. OpenAPI 3.0.3 validation and exact traceability passed with 83 operations, 66 paths, 109 schemas and 96 distinct local references. The guarded local development migration dry run found five applied migrations, no missing indexes and no blockers. Both production npm audits reported zero findings. Full audits still report five frontend and 18 backend moderate findings, with no high or critical project findings. Installed dependencies and lockfiles were retained.

## Atlas Sandbox and release scope

The original baseline and fresh read-only checks used the pinned permanent runtime identity. A separate comparison of the projected records immediately before and after the controlled backend restart used an in-memory digest. No synthetic workflow ran against Atlas. The worker remained enabled with its five-second interval.

| Check | Before and after |
| --- | --- |
| Access | TLS 1.3 and hostname verification on all three members, scoped runtime authentication to `pointpal_sandbox`, replica set and writable primary |
| Tenant data | Two verified owners, two active completed tenants, two active owner memberships, two outlets, two settings and two matching completion audits. One regular GST wholesale business and one non-GST retail business. |
| Activity | 19 audit entries and no pending or processing outbox jobs |
| Metadata | 28 application collections, one ledger, 29 automatic and 57 secondary indexes, nine validators, ordered 001–005 and zero pending operations against the guarded plan |

The development watcher had replaced its child during preparation. The process guard stopped the first restart command before it touched either process. After checking the new child and parent chain, the verifier restarted only PointPal with `npm run dev` and fresh local logs. All 58 compiled JavaScript files matched the candidate. Backend liveness, direct and proxied readiness, Mailpit HTTP and readiness returned 200. SMTP greeted with 220. The API had eight established database sockets across three remote addresses and none to local MongoDB. The startup logs recorded one connection and no startup errors, connectivity warnings, poll failures or detected secret matches. The projections matched before and after the restart.

## Limits and next gate

The four remediation items are closed for the development milestone. Automatic recovery evidence comes from the local replica-set fault fixture. Live readiness alone cannot establish how Atlas will behave during the next interruption. Historical downtime attribution, external network access changes and the limits of temporary Mailpit storage remain operational concerns.

The [owner decisions](RELEASE-ACCEPTANCE-v0.2.0.md) still apply. Hosted tooling preflight must precede the first workflow-triggering push. Candidate review and hosted verification remain outstanding. The profile latency exception applies to development. The 19 deferred validators must precede corresponding business writes. Production prerequisites remain open. No permissions, dependencies, schema definitions, migrations or repository settings changed. No commit, remote Git action, hosted workflow or deployment ran.
