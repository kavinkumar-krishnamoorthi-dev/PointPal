# Business Settings database implementation

## Pre-implementation checklist · 19 December 2026 IST

Owner approved FR-BS-01 through FR-BS-11, D01–D17 and O01–O12. Use the [exact field and BSON dictionary](../DDD.md#13-business-settings-expansion) and [ordered manifest](BUSINESS-SETTINGS-MIGRATION-DESIGN.md). Paths below are under backend/src/database unless specified.

- Extend schemas.ts in place via business-settings.ts. Preserve DatabaseModule registration, single tenant settings, owner identity, outlet IDs, account legalName projection and legacy incomplete shapes. New profile, contact, pricing, format, visibility, signature and fiscal guard fields are absent until configured. References are ObjectId, dates UTC Date, days strings, revisions safe integers. No counters or onboarding defaults change.
- Keep taxRates.rate Decimal128 at 0–100 percentage points with ≤6 places. Require provenance and tenant category identity. Enforce purpose-specific immutable metadata, binary payment envelopes (schema 1, key ID, 12-byte nonce, 1–4096 byte ciphertext and 16-byte tag), root settingsGrant digest, event field allowlists and immutable settings.v1 receipts. No operational secrets.
- Compare deployed definitions to atlas/plan.ts and migrations 001–005. Add bs006_tax_timeline and bs006_activity in DDD order. Extend outlets, refreshSessions, auditLogs, install taxRates, attachments and idempotencyKeys, extend settings last. Reject any presence of legacy paymentDetails before DDL. Preserve compatible standard onboarding. Hold deployments until 017 closes BS-GAP-002.
- Use migrations/incremental/ for target guards, validation, migration coordinator and CLI. Exact provisional ledger ownership, no lease stealing, explicit stopped-run takeover, exact boundary checks and a terminal two-field ledger record only after verification. No automatic execution.
- Test synthetic scenarios A–H, BSON/validator rejection, stale ownership, concurrent attempts, restore, Authentication regression and contract validation. Never target a populated development database or run the Atlas adapter during 016.

## Approved scope and recovery point

The [v0.2.0 Authentication pre-release](https://github.com/kavinkumar-krishnamoorthi-dev/PointPal/releases/tag/v0.2.0) was confirmed by read-only checks on 19 December 2026 IST. The annotated tag and both main refs resolve to 939b9e9c685365f2a8253e9188ef1b98ae666897. PR 1 merged, Authentication refs retained and main and tag CI passed. The local feature/business-settings branch starts there. No publication or deployment. The private recovery point under LocalApplicationData/PointPal/Recovery contains seven tracked and six untracked design documents plus a SHA-256 inventory. All 13 originals matched again after implementation. Access inheritance is disabled with one user rule. The 014 analysis remains unchanged.

The owner approved only the addition of the atlas:incremental script to backend/package.json. Dependency declarations, lockfiles, workflows and frontend are unchanged. No migration credential or payment key was created.

## Implementation inventory

| Location under backend/ | Responsibility |
|---|---|
| src/database/schemas.ts and new business-settings.ts alongside it | Extend the single registry and expose the two explicit index definitions. Keep bootstrap index inventory separate. |
| src/database/local-uri.ts and connection-lifecycle.ts | Add the exact synthetic test name. Reject an unfinished ledger entry on first connection and on writable-primary probes. Keep automatic schema and index creation off. |
| src/database/migrations/migrate.ts | Route a recognized 006 successor through inventory and data checks. Preserve original 001–005 algorithms. Never replay older definitions over it. |
| src/database/migrations/incremental/validators.ts and manifest.ts | Validator BSON, ordered boundaries, ledger shape, ordered index keys and flags, strict/error options and plan digest. |
| src/database/migrations/incremental/target.ts and preflight.ts | Mode, environment, transport, principal, privilege and data checks. Safe counts for blockers. |
| src/database/migrations/incremental/run.ts and cli.ts | Owner acquisition, DDL, read-back, majority checkpoints, reviewed resume and sanitized command output. |
| test/016/ | helpers.cjs plus schema, guards, validators, migration, interruption, restore and auth .test.cjs files. |
| test/readiness.unit.test.cjs and test/verification.unit.test.cjs | Represent the ledger read and wait for the worker to enter its sweep. Readiness also rejects provisional state. |

## Storage and enforcement boundaries

Follow the approved [DDD field dictionary](../DDD.md#13-business-settings-expansion) for all field names and BSON types. Preserve tenants.name as a signup label, settings.legalName for the seller and the existing default outlet. Absence represents a cleared optional value. No implicit backfill or copied-address synchronization. Existing versions, trade name, prefixes, default tier and independent address values remain intact. Fixed INR, Asia/Kolkata, April–March, integer paise, quantity scale three, internal cost scale six, moving weighted average and negative-stock blocking stay domain invariants. No alternative financial settings, postings, documents, sequences or rate catalogue created by 006.

| Order | Installed definition | Evidence and later responsibilities |
|---|---|---|
| 1 | bs006_tax_timeline on taxRates (tenantId 1, effectiveFrom −1, _id −1) | Exact nonunique, nonpartial index. Hinted tenant query avoids a blocking sort. Preserve existing category uniqueness. |
| 2 | bs006_activity on auditLogs (tenantId 1, domain 1, occurredAt −1, _id −1) | Same option and plan checks for newest-first business activity. Retain personal history indexes. |
| 3 | outlets extends 005 | Positive integral version, optional phone/email, existing address and PIN validation. Later service owns one-time copy and active scope. |
| 4 | refreshSessions extends 003 | Optional digest-only root slot with settings version, purpose, membership, outlet, issue and expiry. User, tenant, family and auth version come from parent. Maximum five minutes within family expiry. No TTL change. |
| 5 | auditLogs extends 001 | Settings actions require actor, target, version, domain, correlation, time and distinct action-specific field names. No reason or before/after values. Legacy Authentication events preserved. |
| 6 | taxRates new | Decimal128 percentage, 0–100 with at most six places, positive taxable and separate zero treatments. Require provenance, category, version and ordered day strings. Preflight checks real dates and overlapping intervals. Future writers must serialize successors, handle retirement and enforce reviewed category policy. |
| 7 | attachments new | Closed PNG/JPEG metadata, local object identifiers, checksum, codec, lifecycle, timestamps and version. Stored logo limited to 2 MiB and 2048×2048, signature to 1 MiB and 1600×800. Future 020A must independently bound original uploads and decoded pixels, re-encode and enforce immutable references and retention. Extend before generic assets. |
| 8 | idempotencyKeys new | Closed settings.v1 receipts with actor, keyed digest identity, request fingerprint, result ID, safe version metadata and 200/201. Unique tenant/operation/key retained. No TTL. Reauthorize, verify actor and fingerprint and return only safe receipt data on replay. |
| 9 | settings extends 005 | Compatible incomplete records, typed formats, tax/fiscal revisions, visibility, A4 or 80 mm presets, optional logo/signature and closed binary groups. Keep legacy prefixes. Prompt 019 owns the combined 16-character budget. |

All seven collMod operations are strict/error. No other collection validator changed. The family root is located by the authenticated family ID across rotation. Prompt 017 must match current scope, family state, purpose, version, digest and expiry, then unset the grant atomically with a protected mutation. No grant service here. Envelope schema 1 denotes AES-256-GCM. The database enforces binary lengths. Preflight checks binary subtype 0. Key custody, authentication, associated data and safe output remain future service checks. Mongoose excludes payment and grant objects by default. Existing onboarding and account response paths select specific public fields.

**BS-GAP-002 remains open.** Any root or nested paymentDetails presence, including empty text, mixed or malformed structures, unreviewed envelopes and suspicious legacy terms block migration. No conversion, output or deletion. Heuristic text checks require human review and cannot establish the absence of all sensitive content. The existing DTO can still accept the legacy field. The migrated database rejects it. Keep incompatible writers stopped until Prompt 017 corrects the runtime path and client migration is reviewed. Supported A4 onboarding without that field passed for both seller modes.

## Commands and recovery

For isolated use from backend with NODE_ENV=test, build first. The CLI only accepts pointpal_test_016 on the loopback rs0 primary. The test adapter also permits generated names with a 12-hex suffix. No local environment connection fallback. Run one mode at a time.

~~~text
node dist/database/migrations/incremental/cli.js --local-016 status --from=005 --to=006-business-settings-expand
node dist/database/migrations/incremental/cli.js --local-016 preflight --from=005 --to=006-business-settings-expand
node dist/database/migrations/incremental/cli.js --local-016 dry-run --from=005 --to=006-business-settings-expand
node dist/database/migrations/incremental/cli.js --local-016 apply --from=005 --to=006-business-settings-expand --confirm=pointpal_test_016:006-business-settings-expand
node dist/database/migrations/incremental/cli.js --local-016 verify --from=005 --to=006-business-settings-expand
~~~

Apply requires checksum, writer hold and tested restore confirmation. In the test harness these attestations are controlled fixtures. The separate restore rehearsal proves local recoverability. No interactive Atlas command was run. The reviewed plan SHA-256 was 415a475a82ef004b447ec2f488398080e5ceb4f79fab30b1738d4341d365cc59.

A majority insert at the unique 006 ledger ID acquires ownership. Pending has no row. A provisional row binds baseline, checksum, attempt, run ID, start, heartbeat, data digest, current step, verified ordinal and history. It never counts as completed. No lease timeout. Recheck target, prior definitions and ownership before DDL. Verify definitions before advancing. Failure preserves ownership or leaves the last acknowledged state for inspection. An old owner cannot advance after takeover. The ledger cannot cancel in-flight server DDL. Require evidence of process exit and no active DDL before adding --resume=<recorded-run-id> as the final apply argument and reconfirming the owner. Never resume a live or ambiguous executor.

Allow only the recorded boundary or one matching installed step ahead. Any other drift stops. Terminal replacement leaves only _id and appliedAt after all nine steps and repeated data verification. An uncertain terminal acknowledgement is resolved by rereading the complete state. The ledger is not a permanent execution log. Data digests cover stable business records and selected user state. Expiring session and token rows are validated separately. Keep all writers quiescent. No automatic rollback or destructive override.

## Future Atlas approval checklist

1. Obtain separate owner authorization and close BS-GAP-002 first. Confirm compatible deployment, exact Sandbox host pin, database, certificate verification, operator network allowlist and primary topology. Historical 005 inventory and two UAT businesses are not a fresh check.
2. Stop application, jobs and other writers. Confirm no DDL in flight. Secure a current consistent recovery point including ledger, referenced assets and separately protected key material where applicable. Rehearse an isolated restore under separate authorization. Record custody, restore point and verification.
3. Use the [separate incremental commands](BUSINESS-SETTINGS-MIGRATION-DESIGN.md) for status, preflight and dry-run with the permanent identity. Review all incompatibilities and manifest hash. Do not reuse the foundation grant set.
4. Review temporary pointpal-migration-user and sandbox_migration_role against target.ts grants. Only pointpal_sandbox listCollections, listIndexes on inspected namespaces, find for inspected data and ledger, ledger insert/update, createIndex on taxRates and auditLogs and collMod on the seven listed collections. Stop on missing or excess permissions. No broad application writes.
5. Reconfirm source, target, checksum, explicit apply and backup attestations. Verify each operation, both seller relationships, ledger, inventory, validators, indexes, zero pending steps and no lock with the permanent identity. On interruption retain the hold and follow the reviewed recovery path.
6. Remove temporary access and local secret. Check shell, IDE, logs and files without revealing values. Verify permanent readiness and obtain approval before restarting compatible writers. No Atlas actions authorized by this record.

## Isolated validation · 19 December 2026 IST

Node 22.23.5, npm 11.14.1, NestJS 11.2.12, Mongoose 9.13.3, MongoDB driver 7.9.1, BSON 7.3.4 and MongoDB 8.0.38 on rs0. Existing backend TypeScript 5.8.3 and Jest 30.4.2. Frontend Angular 22.3.3, TypeScript 6.0.3, Karma 6.4.4, Jasmine 5.13.0 and Playwright 1.65.2. No installs. Windows started with 780 MiB available, 11.79/34.51 GiB committed and 22.72 GiB headroom. Prior resource event on 17 December and standby on 19 December preceded validation. Physical availability fell below the preferred 2 GiB (614 MiB sampled). Sampled commit headroom remained above 20 GiB. C and P free space went from 47.6/129.8 to 47.5/129.8 GiB. MongoDB and Mailpit sampled at 610 and 53.38 MiB within the 1.916 GiB Docker limit. No resource-driven deadline extensions or parallel suites.

Docker Desktop was initially stopped. Started it, verified free ports and used cached images with docker compose --project-name <fresh-project> --file docker-compose.yml up -d --pull never --no-build. Two independent projects were used sequentially. Each began with only system databases on a writable single-member primary. Wait for primary election before starting. No ordinary database or existing test namespace reused. Both projects stopped using the matching compose stop command. Volumes retained. No pre-existing PointPal process needed restoration.

Run from backend, with NODE_ENV=test and POINTPAL_016_ISOLATED=1. For the restore test set POINTPAL_016_PROJECT to the dedicated Compose project (pp016 plus eight lowercase hex characters) and POINTPAL_016_BACKUP to a private directory outside the repository. Use a fresh project for each complete run. The fixed database must start empty for A and be reused only by its dependent auth test. Other tests use isolated random suffixes. Run npm.cmd run build before focused tests. Each focused row used node --test --test-concurrency=1 with the specified paths, in order.

| Final command or file arguments | Result | Elapsed |
|---|---|---|
| test/016/schema.test.cjs test/016/guards.test.cjs | 8/8 | 1.50 s, 9.22 s with compilation |
| test/016/validators.test.cjs | 8/8 TAP entries including parent and seven subtests | 2.98 s |
| test/016/migration.test.cjs | 11/11 | 26.37 s |
| test/016/interruption.test.cjs test/016/restore.test.cjs | 3/3 | 26.00 s |
| test/016/auth.test.cjs | 1/1 | 3.98 s |
| npm.cmd run test:unit | 131/131 across 10 suites | 23.46 s including build |
| npm.cmd run test:integration | 96/96 across 7 suites | 90.69 s including build |
| npm.cmd run typecheck | Passed | 7.29 s |
| npm.cmd run build | Passed | 8.19 s |
| npm.cmd run openapi:validate | 3.0.3, 88 operations, 69 paths, 131 schemas and 131 distinct local references | 1.71 s |
| Four local CLI reads listed above | All completed, identical checksum and zero pending | 3.50 s combined |

No skipped final cases. A prior unit attempt passed 127/131. Four mocks lacked the new ledger read or assumed a fixed microtask count. Updated the fixtures and explicitly waited for the running sweep. Earlier post-006 smoke used signup version 1 after email verification had advanced the tenant. The corrected fixture reads onboarding status before submission. Repeated on a fresh stack. Initial strict compile diagnostics on unknown Mongoose values were corrected. The existing experimental VM modules warning did not affect results.

| Scenario | Observed evidence |
|---|---|
| A | Real local 001–005 plus the remaining foundation collections/indexes from the fixed foundation manifest. The older local runner alone covers only the validated subset. Before 006 measured 28 + 1 collections, 29 + 57 indexes, nine validators, five applied. After 006 measured 28 + 1, 29 + 59 = 88, twelve validators, sixteen deferred, six applied, no rate seeds or counters. |
| B, C | Two synthetic sellers, each with owner, membership, outlet, settings and audit, byte-identical across expansion. Read-only and repeated operations compared raw records, collection options, indexes and ledger. No duplicates. |
| D | Injected failure before DDL, after DDL, after verification and after recording at each of nine steps. Abrupt child exit left two checkpoints and three installed operations. Reviewed recovery skipped the installed step. Final verification interruption and lost terminal acknowledgement reconciled. |
| E, G | Blocked incompatible data, overlapping rates, wrong owner, legacy and mixed fields, wrong index, validator or ledger before mutation. Rejected invalid CLI order, confirmation, database, host, environment, TLS override, identity and grants using local fixtures. No Atlas network execution. |
| F | Two concurrent attempts produced one successful executor. Simulated ownership loss stopped the paused process before DDL. |
| H | MongoDB Database Tools 100.20.1 inside the isolated container. Quiescent mongodump --db=<synthetic> --archive=<private-file>, protected host copy, checksum-verified round trip and mongorestore with nsFrom/nsTo, stopOnError and one parallel collection to a new empty database. No drop or validation bypass. |

Restore compared every namespace and count, sorted metadata and raw BSON including identifiers and versions. Both business relationships, active Authentication state, exact six-place Decimal128 and an Int64 beyond JavaScript safe range in an unposted draft were preserved. Two each of users, tenants, memberships, outlets, settings and audit events, one rate, one synthetic draft and six ledger entries. Source fingerprint unchanged. The restore reverified all 88 indexes and 12 validator definitions. Logical namespace remapping does not preserve collection UUIDs. This quiescent single-database archive offers no point-in-time guarantee under live writes or proof of external object/key recovery.

Existing Jest regression covers signup, verification/resend, login, refresh rotation, replay, logout, recovery/reset, onboarding, account changes, history, revocation, tenant isolation and database outage recovery on the historical foundation. The additional post-006 Nest test exercised both seller modes, real verification, optimistic onboarding, rotation with unchanged absolute expiry, replay revocation, logout and old-runner no-op checks. No changed browser contract or frontend code required browser reruns. No fresh hosted CI, dependency audit, manual UAT or Atlas assurance claimed.

## Review and handoff

Working tree includes 14 modified tracked paths and 22 untracked paths. Backend inventory above accounts for seven tracked edits and fifteen additions. Documentation includes the seven existing tracked design/contract/validation files, six pre-existing untracked documents and this new record. No staged content. Keep the previous development advisory, bundled tar exception, profile latency deviation, temporary Mailpit, historical connectivity uncertainty and validator deferrals visible. The sixteen remaining local validators are module prerequisites. Atlas remains at the historical nineteen deferred count pending independent verification. No release acceptance or authority for Prompt 017.
