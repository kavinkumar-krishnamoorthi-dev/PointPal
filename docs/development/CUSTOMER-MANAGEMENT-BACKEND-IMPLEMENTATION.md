# PointPal Customer Management backend implementation

23 December 2026 IST · v0.4.0 · Prompt 028 · Local validation for owner review

[Tracker](CUSTOMER-MANAGEMENT-IMPLEMENTATION.md) · [Acceptance matrix](CUSTOMER-MANAGEMENT-IMPLEMENTATION-PLAN.md#4-acceptance-and-test-matrix) · [Design](CUSTOMER-MANAGEMENT-DESIGN-v0.4.0.md) · [Operation trace](../API-traceability.md#customer-management-design-trace) · [Migration design](CUSTOMER-MANAGEMENT-MIGRATION-DESIGN.md)

## Delivered behavior

Prompt 027 and the technical decisions for this stage were owner approved. The [Nest module](../../backend/src/modules/customers/customers.module.ts) registers ten Bearer operations under /api/v1/customers. OpenAPI 1.2.0 retains the 0.3.0 published milestone metadata and targets 0.4.0.

| Backend scope | Operations | Evidence in [test/028](../../backend/test/028) |
|---|---|---|
| CM-01, CM-08 | getCustomers, searchCustomers | T01, T08, T13 · pagination, customers, performance. Status and registration filters, literal normalized prefix, both name directions, exact phone and GSTIN, stable ID ties and tamper rejection |
| CM-02–07 | postCustomers, getCustomersId, patchCustomersId | T02–04 · domain, customers, security. NFC, preserved spelling, optional kind and credit days including zero, canonical contacts, closed addresses, conditional GST and billing state, explicit clears and live tier inheritance |
| CM-09 | postCustomersIdArchive, postCustomersIdRestore | T05, T07 · customers. Archive excludes selection, history remains available, restore requires current version and duplicate decision |
| CM-10 and command recovery | checkCustomerDuplicates, getCustomerReceipt | T06–08 · customers, security, edges. Actor-bound receipts, replay and changed intent, partitioned candidate review, expiry, races, conflicts and injected rollback |
| CM-11 | getCustomerActivity | T09 · customers, pagination. Scoped target, action allowlist, descending time and ID. Actor ID, action, timestamp, revision and field identifiers only |
| CM-12 | Internal activeBuyer only | T10 · customers. Caller transaction and active scoped buyer required. Later issuance must serialize with edits and store its own snapshot. No financial or export endpoints |
| Shared persistence | Guarded 006 → 007 | T11 · migration, restore, customers, edges. Independent synthetic databases and retained predecessor coverage |

The existing guard and session services check live identity, completed onboarding, outlet and membership. Business policies require read for queries, write for commands and both for review and receipt lookup. The current owner role has both. Tenant-wide data access comes from the reauthorized principal. The command transaction fences the owner, membership, tenant and session before reading the receipt or checking duplicates. Future writers must participate in the same tenant fence. Version and lifecycle predicates protect mutations. A normalized no-op records a receipt without a revision or event.

The client supplies an independent command key. An HMAC covers actor, tenant, method, target, normalized command and proof. The stored key ID supports comparison after rotation. A matching committed command replays its original receipt before version or proof expiry checks. A missing receipt after network loss remains unconfirmed. Reconcile with the original key and retry only the identical intent. A fresh proof is required for an uncommitted expired review. No match lists, private values or proof bytes enter customer events or receipts.

Each match seek reads at most 11 rows per key and lifecycle partition. Rank GSTIN, phone, email, name, then ID. Return at most ten masked candidates and overflow. Five-minute HMAC confirmation binds the review, full intended command, key, resulting profile, ordered evidence and expiry. Recheck in the transaction. Angular must implement the separate strong GSTIN acknowledgement. Legacy composition remains searchable and read-only. Structural validation makes no external taxpayer or PIN locality claim.

Opaque AES-GCM cursors last 15 minutes. Associated data covers version, key fingerprint and a digest of actor, tenant, purpose, normalized query or target and page size. The encrypted anchor uses the sort tuple. Keep search terms in JSON bodies and proofs and receipt keys in headers. The scoped parser caps JSON at 32 KiB. Read and command/review buckets use 600 and 120 requests per minute per tenant and actor respectively. Multi-instance enforcement still requires coordinated storage.

## Configuration and database safety

Provision CUSTOMER_ACTIVE_KID, CUSTOMER_RECEIPT_KEYRING, CUSTOMER_REVIEW_KEY and CUSTOMER_CURSOR_KEY together through protected configuration. The receipt ring uses comma-separated ID=hex entries. Each key is an independent random 32-byte secret. Separate from JWT, outbox, Settings and payment keys. Retain historical receipt keys. Rotation of the review or cursor key invalidates outstanding ephemeral tokens. Missing configuration disables customer operations. Incomplete or reused keys fail startup. Tests generate ephemeral secrets in memory.

[007-customer-management-expand](../../backend/src/database/migrations/incremental/customers.ts) accepts --local-028, NODE_ENV=test, --from=006 and --to=007-customer-management-expand. A guarded --atlas-sandbox target was added on 25 December 2026 for the [upgrade runbook](ATLAS-UPGRADE-006-007-RUNBOOK.md) and has not been run. The local target retains the guarded direct loopback rs0 test namespace family from 016. The CLI uses the reserved pointpal_test_016 target. The 028 tests use random suffixed, initially empty namespaces. Status, preflight, dry-run and verify take no lease. Apply requires exact confirmation, the reviewed checksum, writer hold and verified restore. Never infer authorization for another target from these test runs.

| Observed state | App collections | Ledger | Automatic | Secondary | Total indexes | Validators | Deferred | Applied | Pending 007 |
|---|---|---|---|---|---|---|---|---|---|
| Verified 006 | 28 | 1 | 29 | 59 | 88 | 12 | 16 | 6 | 10 |
| Verified 007 | 28 | 1 | 29 | 65 | 94 | 13 | 15 | 7 | 0 |

1. Preflight validates the pinned predecessor, existing data, lifecycle metadata, tenant links, historical actors and derived values. Backfill only missing comparison keys, up to 100 records per snapshot transaction. Bind updates to source state and advance the high-water mark in that transaction.
2. Add six non-unique indexes cm007_browse, cm007_registration, cm007_phone, cm007_gstin, cm007_email and cm007_activity. Existing display-name, raw-phone and tenant GSTIN indexes lack the canonical key or partition and seek order. Preserve them and the receipt uniqueness constraint.
3. Install a strict customer validator and extend auditLogs and idempotencyKeys with disjoint customer variants. These three validator operations increase the validated collection count by one.
4. Majority checkpoints, ownership checks, ordered signatures and source fingerprints protect recovery. An interrupted executor needs an explicitly confirmed stopped run ID. Reconcile a single verified unrecorded DDL step, reject drift and inspect the terminal ledger after an uncertain acknowledgement. Settings supports exact 006 and 007. Customers require exact 007. Concurrent requests can share an active inventory check. No completed result is cached. Recheck the ledger in the scoped transaction.

Tests compare preserved source rows, existing events and receipts, exercise 115-row recovery across the batch boundary and interrupt all ten steps. The synthetic restore copies BSON into a second independently verified 006 schema and upgrades only that copy. This tests data compatibility. The separate 016 Docker archive exercise needs Docker and MongoDB Database Tools, unavailable here. No Atlas access, external authorization, development database changes or backup of user data.

## Reproduction and results

Windows, Node 22.23.5, repository lockfiles and a local MongoDB rs0 replica set. Use backend/ as the working directory, NODE_ENV=test, POINTPAL_016_ISOLATED=1 and POINTPAL_017_ISOLATED=1. Suites use synthetic identities. The media tests also require POINTPAL_020A_ISOLATED=1 and POINTPAL_020A_TEST_ROOT set to a fresh protected owner-only pp020a test directory outside the checkout and temp tree. Retain the existing non-executable file ACL checks. Never point the test harness at an application database.

| Check | Passed | Runner time |
|---|---:|---:|
| Backend unit, 10 Jest suites | 131 | 11.919 s |
| Backend integration, 7 Jest suites | 96 | 75.738 s |
| Migration 006 guards, interruption, migration, schema and validator files | 29 | 70.143 s |
| 006 onboarding, rotation, replay and logout | 1 | 6.453 s |
| Settings 017 through 020B and 024 boundaries | 111 | 710.174 s |
| Customer domain, lifecycle, migration, paging, restore and security | 32 | 121.314 s |
| Customer grants, composition, ingress and lost success | 4 | 14.693 s |
| Representative workload and 13 query plans | 1 | 377.919 s |
| Total excluding reruns and structural schema checks | 405 | Separate suites |

Durations are individual test-runner records. Settings completed while the session was interrupted. Jest was rerun after the final customer changes. The first 32 focused tests ran before the separate edges file was added. The final four-case edges run supersedes the earlier three-case result. The post-commit fault returned HTTP 500. The same actor recovered the receipt and replayed it after a later edit without creating another customer or event. The other tenant received 404.

Commands used for the distinct checks follow. The 006 migration fixture requires the reserved local test namespace to be empty. Its authentication check follows that run. Never clear a nonempty target to repeat this sequence.

```powershell
npm.cmd run test:unit
npm.cmd run test:integration
npm.cmd run typecheck
npm.cmd run build
npm.cmd run openapi:validate
node --test --test-concurrency=1 --test-reporter=tap test/016/guards.test.cjs test/016/interruption.test.cjs test/016/migration.test.cjs test/016/schema.test.cjs test/016/validators.test.cjs
node --test --test-reporter=tap test/016/auth.test.cjs
node --test --test-reporter=tap --test-concurrency=1 test/017/*.test.cjs test/018/*.test.cjs test/019/*.test.cjs test/020a/*.test.cjs test/020b/*.test.cjs test/024/boundaries.test.cjs
node --test --test-reporter=tap --test-concurrency=1 test/028/*.test.cjs
node --test --test-reporter=tap test/028/edges.test.cjs
$env:POINTPAL_028_BENCHMARK='1'
node --test --test-reporter=tap test/028/performance.cjs
```

Strict type checking, tsc build and OpenAPI 3.0.3 validation passed. The spec contains 93 operations on 74 paths, 142 schemas and 153 distinct local references. An in-memory Node comparison against v0.3.0 checked the unchanged unrelated paths and components, deferred financial history, Bearer policies, successful statuses, required headers and all 30 operation-to-requirement links. Ajv passed 45 structural cases. Runtime tests cover normalization and domain enforcement separately.

### Findings and corrections

- A scoped JSON parser initially caused Nest to skip global parsing for existing routes. Wrapping that middleware preserved signup and onboarding. A Mongoose operation constraint now uses the path validator API.
- The initial preservation assertion included intended validator metadata changes. Compare raw event and receipt BSON separately from unrelated schema and data fingerprints. Two additional fixtures then caught an incorrect MongoDB root variable in the source check. Corrected it to compare the full snapshot row and reran interrupted and restored upgrades successfully.
- Preflight rejects inconsistent archive pairs and invalid time ordering before key backfill. Final verification also rejects customer history pointing outside the owning tenant or to a missing customer.
- Original dynamic planning selected two indexes and a blocking sort on a late page, examining 805 keys for 101 results. Bind each approved shape to its verified index and apply an inclusive cursor range plus the strict tuple predicate. Skip the tier read when every returned customer has an explicit preference.
- An early load run failed in fetch after an elapsed-time discontinuity. The runner recorded 1,340 s. Its cause remains unconfirmed. A subsequent complete run measured 7,340 requests with zero errors. Detail p95 was 796.9 ms and review 806.4 ms, above 750 ms. Browse 809.6, search 817.4, activity 796.8 and writes 842.2 ms met targets. Keep this variation visible alongside the separate final run.

### Measured workload

[Opt-in workload](../../backend/test/028/performance.cjs) · 377.919 s overall. Seed 59,000 synthetic customers across ten tenants (50,000 in one, 1,000 each elsewhere), regular and unregistered, 20% archived, 30% missing contacts, repeated phones, distinct tax identifiers per tenant, shared name prefixes and 100,000 same-time events for one target. One cold 20-request round took 668 ms. Peak test process RSS was 299768 KiB, including seeding and client load.

Twenty concurrent authenticated loopback HTTP clients, rounds paced to at least 800 ms, one minute of warm-up and five minutes of measurement. Mix of 40% browse, 25% search, 15% detail, 10% activity, 5% review and 5% create. 7,440 measured responses, zero HTTP errors and zero request timeouts. Separate throttle tests use a reduced test-only threshold. All six p95 targets met in this run.

| Operation | Requests | p50 ms | p95 ms | p99 ms | p95 target ms | Result |
|---|---:|---:|---:|---:|---:|---|
| search | 1860 | 183.3 | 325.5 | 447.3 | < 1000 | Met |
| detail | 1116 | 183.7 | 328.1 | 451.7 | < 750 | Met |
| activity | 744 | 184.1 | 327.2 | 448 | < 1000 | Met |
| browse | 2976 | 185 | 328.1 | 446.9 | < 1000 | Met |
| review | 372 | 187.5 | 332.7 | 455.8 | < 750 | Met |
| write | 372 | 198.6 | 344.8 | 464.7 | < 1500 | Met |

The following executionStats checks used the same database before measured writes. Late seek and archived filters were inspected separately. No winning plan used a collection scan or a blocking sort. All six indexes supported distinct query shapes. Residual registration checks for exact searches require no additional index in this fixture.

| Shape | Index | Keys examined | Documents examined | Returned |
|---|---|---:|---:|---:|
| browse | cm007_browse | 101 | 101 | 101 |
| late | cm007_browse | 102 | 102 | 101 |
| reverse | cm007_browse | 102 | 102 | 101 |
| archived | cm007_registration | 101 | 101 | 101 |
| common | cm007_browse | 101 | 101 | 101 |
| missing | cm007_browse | 0 | 0 | 0 |
| phone | cm007_phone | 1 | 1 | 1 |
| gstin | cm007_gstin | 1 | 1 | 1 |
| filteredPhone | cm007_phone | 1 | 1 | 1 |
| filteredTax | cm007_gstin | 1 | 1 | 1 |
| email | cm007_email | 1 | 1 | 1 |
| activity | cm007_activity | 26 | 26 | 26 |
| deepActivity | cm007_activity | 26 | 26 | 26 |

Treat these numbers as a local baseline. Recheck latency tails under integrated load in Prompt 030. Browser feedback, deployment latency, production sizing and multi-process throughput remain unmeasured.

## Repository verification

Git tracked and per-new-file whitespace checks passed. Reviewed 49 changed or untracked paths including the prior design work, confined to backend and docs. Git reported LF to CRLF conversion notices in the customer module and authorization integration test. The staged diff was empty. A sensitive-pattern scan of additions and new files flagged no credentials. Checked 280 local links, 54 anchors and 95 Markdown tables across 13 documentation and contract files. No broken links, anchor failures or inconsistent column counts.

## Review boundary

The backend is ready for owner review. The next proposed milestone is Prompt 029 for Angular only after approval. No Angular edits, financial integration, posted document changes, customer exports, release work, deployment or external migration were performed. The 15 remaining deferred collection validators stay with their owning modules. External execution needs a separate authorization and a reviewed target-specific runner. Deployment key custody, specialist composition handling, retention policy, production security review and integrated user acceptance remain separate.

23 December 2026 IST · Prompt 028 · Initial implementation and local verification record.
