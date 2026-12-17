# Atlas connectivity and backend recovery investigation

17 December 2026 · PointPal v0.2.0 · All times IST

**Follow-up · 17 December 2026.** [Backend recovery and diagnostic hardening](ATLAS-RECOVERY-REMEDIATION.md) records the implementation and subsequent verification. The findings and publication recommendation below are the pre-change record.

**Remediation required before publication.** The owner accepted the development milestone. The API currently passes readiness and both businesses are intact. A failed initial MongoDB connection can leave this build unable to serve database requests after connectivity returns. During the incident, fresh clients connected while the existing API remained disconnected until restart. The original API’s first connection exception was not retained. Today's healthy service does not establish automatic recovery.

## Evidence and scope

The investigation started on `feature/authentication` at `598525d72b70335c2bc5e0f706a10e78f4df1cbb`. Local main and develop matched. The baseline contained 169 working files, 39 tracked modifications, one tracked deletion, 119 untracked files and nothing staged. Existing work was inventoried before editing. Only documentation changed in this stage.

The incident evidence below combines previously captured diagnostics with a fresh read-only inspection. The earlier IP access update and authorized restart occurred before this review. No service restart, network change, database write, migration, account workflow or remote Git action ran in this stage.

### Timeline

| Time | Evidence |
| --- | --- |
| 16 Dec 23:51:06–07 | Windows NetworkProfile events were recorded. They do not identify an egress address or an Atlas access decision. |
| 16 Dec 23:51:08 to 17 Dec 00:21:51 | The preceding API log contains 230 outbox poll warnings classified as server selection failures. A different HTTP 500 appeared at 00:20:24. |
| 00:25:28 | The next API ran under the development watcher in a VS Code terminal. Its process output was not redirected to the earlier files. |
| 00:29:09 | Owner-reported ApiErrorFilter HTTP 500, INTERNAL_ERROR, reference `bf5bba7a-4700-4cf0-b222-b727ce52b253`. |
| 00:29:11 | Owner-reported AuthEmailWorker poll failure, category `unclassified`. The worker runs independently of the HTTP request. |
| 00:31–00:35 | API liveness 200, direct and proxied readiness 503, no established MongoDB sockets. Mailpit HTTP 200 and SMTP 220. Two independent probes reached TCP on all members but received TLS alert 80. |
| By 00:36:51 | After the owner added the current IP to the restricted access list, fresh clients connected securely. The original API still had zero database sockets and failed readiness. A fresh Mongoose client using the API’s 3-second selection timeout connected in 432 ms. A second check took 561 ms. |
| 00:38:21 onward | Previously approved backend-only restart. Two initial readiness responses at 00:38:25 were 503. Both endpoints subsequently returned 200. The approved GST retest then succeeded. |
| About 01:02 | Fresh verification passed. The active watcher had started a newer child since the earlier restart. The current log pair contained no outbox poll failures. Its only two recorded errors were the startup readiness checks above. |

### What the reference proves

The supplied incident excerpt gives the reference, timestamp, filter, response status and public error code. The exact ID was absent from the six available backend output files, the workspace log search, three recent VS Code terminal/renderer logs and the Sandbox audit collection. The four logs retained from before the earlier restart matched their captured digests. The intervening terminal output was unavailable from those sources.

**Endpoint and transaction outcome unknown.** The request method, path, duration, original exception and stack, database code and labels, transaction start, retries, commit or abort and any associated outbox job cannot be recovered from the supplied excerpt. The snapshot contained no audit or newly created outbox event from 00:25 inclusive to 00:31 exclusive. An absent audit event cannot establish rollback. There is no evidence tying this reference to signup, login, recovery or GST completion. The later successful GST event belongs to a separate retest.

## Failure mechanism

### Transport and startup

During the outage, the pinned DNS name resolved to three SRV targets and one TXT record. TCP succeeded. All three peers returned TLS internal error alert 80 before authentication. Both independent driver probes created three pools, observed 54 failed heartbeats each and obtained no usable connection. The probes produced this sanitized cause chain.

```text
MongoServerSelectionError
  MongoNetworkError
    Error / ERR_SSL_TLSV1_ALERT_INTERNAL_ERROR / alert 80
```

No numeric MongoDB server code or recognized retry/commit label was present on the probe exceptions. Alert 80 is a TLS alert. The improvement after the restricted IP update makes a network access mismatch plausible. No historical egress comparison or Atlas decision log establishes the trigger. There is no basis for widening access, relaxing certificate verification or changing database credentials.

[AppModule](../../backend/src/app.module.ts#L26) uses lazy initialization with buffering, automatic creation and automatic indexing disabled. The factory suppresses both the connection error and the rejected initial promise. Nest can finish booting before selection succeeds. There is no application retry for rejection of that initial connection. [Mongoose distinguishes initial failure from disconnection after a successful connection](https://mongoosejs.com/docs/connections.html). The latter normally triggers driver reconnection. The operational defect is lack of recovery when the first attempt fails. [Readiness](../../backend/src/database/health.controller.ts#L17) correctly rejects a disconnected client and requires a writable replica-set primary.

### Worker and logging

The worker starts its five-second schedule without checking connection readiness. [Drain begins with a database sweep](../../backend/src/modules/auth/auth-email-worker.ts#L128), then claims a job before SMTP. The warning covers the entire drain. A disconnected database can prevent the first operation. No evidence identifies the precise operation at 00:29:11. The healthy SMTP greeting tests availability only.

A prior bounded Mongoose probe reproduced the failed initial open with no database or collection handle. A subsequent read raised a plain MongooseError because buffering was disabled. This review repeated the disconnected read offline with no client. It again yielded `unclassified`, without a cause or database code. Sanitized probe frames follow. These frames belong only to the probes.

```text
Initial open    mongoose/lib/connection.js:1197:11
                mongoose/lib/connection.js:1662:11
Detached read   mongoose/lib/drivers/node-mongodb-native/collection.js:192:15
```

The [classifier](../../backend/src/common/failure-diagnostics.ts#L4) recognizes selection, model validation and driver errors. It does not traverse member reasons or nested causes. A generic disconnected Mongoose error falls through, and the original selection failure is no longer attached. This reproduces the classification gap and is the strongest explanation for the worker warning. It does not establish the HTTP exception.

The active watcher, build timestamps, module registrations and compiled call sites confirm the latest diagnostics are in the serving build. [ApiErrorFilter](../../backend/src/common/http.ts#L98) adds route, time and classification only for exact POST matches on forgot-password, reset-password and refresh. Other 5xx logs can omit all three. A partial excerpt cannot rule any route in or out.

### Comparison with earlier incidents

[PP-INFRA-001 and PP-AUTH-001](UAT-DEFECT-REPORT.md) also involved failed readiness, polling failures and later TLS alert 80. On 15 December a reset message had already been delivered before the 16:41:18 HTTP 500. That 500 also lacked endpoint and exception evidence. The owner subsequently passed recovery and a reset audit was observed. Keep PP-AUTH-001 closed. Track the recurrence as an infrastructure and backend recovery issue independently of either historical HTTP failure.

## Fresh read-only verification

| Area | Findings |
| --- | --- |
| Application | Liveness, direct readiness and Angular proxy readiness returned HTTP 200. Eight established API database connections matched all three Sandbox members. Mailpit HTTP UI and readiness returned 200 and SMTP greeted with 220. |
| Runtime | Node 22.23.5, OpenSSL 3.5.9, Mongoose 9.13.3 and driver 7.9.1. Three SRV records and one TXT record. TCP and TLS 1.3 succeeded on all members with SNI, verified chains, valid dates and matching hostnames. Replica-set name, membership and writable primary matched. |
| Access and pools | The permanent identity authenticated to pointpal_sandbox with the expected database-scoped grants. Three probe pools became ready. Three heartbeats succeeded and 57 checkouts matched 57 returns. No checkout failure or pool clear was observed. These counters describe the probe. API socket counts were obtained separately. |
| UAT snapshot | Two verified owners, two active completed tenants, two owner memberships, two outlets, two settings and two matching completion audits. One regular GST wholesale business and one unregistered retail business. The original outlet and settings predate the GST tenant. No pending or processing outbox jobs. The read-only snapshot was explicitly aborted. |
| Schema | The approved metadata comparison matched 28 application collections, one ledger, 29 automatic plus 57 secondary indexes, nine strict validators and ordered migrations 001–005. Zero pending initialization operations. No migration runner was executed. |

## Recommended remediation and validation

**Application source changes require separate approval.** No schema, privilege, TLS or dependency change is indicated.

1. Give initial connection recovery one owner. Retry transient failures with capped exponential backoff and jitter, cancel on shutdown and prevent concurrent reconnect loops. Surface invalid configuration and identity failures distinctly. Preserve liveness, primary-aware readiness and disabled automatic DDL.
2. Gate database work and polling on readiness. Resume one worker schedule on recovery, preserve leases and throttle repeated warnings. Keep authentication fail-closed. Review any new HTTP 503 response against OpenAPI before changing the wire contract. Never replay an uncertain mutation automatically.
3. Log state transitions and the first sanitized cause before discarding it. Record bounded cause categories, numeric database codes, known labels and TLS alert numbers. Capture known route templates, method, duration, request reference, transaction phase and outcome when known. Distinguish sweep, claim, delivery and settlement. Retain rotated redacted logs across development restarts. Exclude secrets, personal data, raw URLs, exception messages and raw stacks.
4. Use isolated loopback fixtures to start without a database, restore access without restarting the API and verify readiness recovery, one worker schedule, bounded retries, no duplicate claims and shutdown cancellation. Separately test an established connection outage, redaction, unknown transaction results and the supported HTTP contract. Repeat the candidate regression and build checks before publication.

**Release recommendation.** Hold publication for the demonstrated recovery gap and its validation. The historical route may remain unknown. The [owner decisions](RELEASE-ACCEPTANCE-v0.2.0.md) stand. Hosted tooling preflight, candidate checks and remote access verification remain outstanding. Public production deployment is blocked.
