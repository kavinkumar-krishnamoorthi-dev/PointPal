# PointPal Atlas Sandbox preflight

14 December 2026 · Local development and manual UAT only

**Preflight and initialization passed.** The initial empty-state observations below precede the approved 013-ATLAS-INIT run. The exact temporary identity `pointpal-migration-user` authenticated with `sandbox_migration_role` on the same pinned replica set as the application. The [initialization report](ATLAS-INITIALIZATION-REPORT.md) records the verified inventory, zero pending operations and outstanding credential cleanup.

## Authenticated verification

The earlier unauthenticated check identified a different login and an omitted database. After the owner updated the credentials, the saved URI still selected the driver default `test`. The continuation added only the explicit `/pointpal_sandbox` path and fixed the separator before `pointpal_dev` in the loopback example. The application's development configuration accepted the saved URI without a shell override. Credential values and other settings were preserved.

| Check | Observed result |
| --- | --- |
| Credentials | `backend/.env` is ignored by Git and untracked. The example contains a credential-free, direct loopback rs0 URI and empty secret fields. No matching secrets were found in the working files or scanned Git objects. |
| DNS and TLS | Three SRV endpoints resolved. All three certificates and hostnames verified over TLS 1.3. |
| Authenticated connection | Mongoose 9.13.3 and its MongoDB driver 7.9.1 connected with automatic collection and index creation disabled. Both selected `pointpal_sandbox`. The server confirmed `pointpal_sandbox_user` with exactly one assigned role, `sandbox_dev_user`. SCRAM uses the admin authentication database. No administrator credentials were used. |
| Topology | Three replica-set members, writable primary, wire version 25 and a 30-minute logical session timeout. The version string starts with 8.0.40 and the version array starts with 8.0.41. Both indicate MongoDB 8.0. |
| Effective permissions | `connectionStatus` with privileges reported only resources in `pointpal_sandbox`. Actions include find, insert, update, remove, listCollections, listIndexes, createCollection, createIndex, dropCollection and dropIndex. No cluster-wide grant, collMod or bypassDocumentValidation. Write permissions were inspected without trying a write. |
| Isolation | Atlas rejected both listCollections and find on an unrelated synthetic database with error 8000, operation not allowed. No sample data was queried. |
| Empty target | Full listCollections returned zero collections or views before and after the transaction. The migration ledger does not exist. |
| Transaction | Two reads on `_pointpalMigrations` and `tenants` succeeded in one snapshot transaction with primary preference and majority write concern. Command monitoring confirmed the snapshot start and successful abort. No writes or commit. |
| Local isolation | The 29-collection, five-document development snapshot and metadata matched. All five local migrations were recorded. Local dry-run reported zero blockers. All eight disposable database settings passed the loopback guard, including the browser fixture. Test startup rejected both development and Atlas URIs. The local migration guard rejected Atlas for every allowed target. CI still uses Compose. |
| Mailpit | The existing local container was healthy. SMTP on loopback port 1025 returned 220 and HTTP readiness on 8025 returned 200. No email was sent. |

The probe used the application configuration and Mongoose directly. The API, worker and UI were not started. The local and Atlas checks did not apply migrations, create objects or change records. Repeat the identity, topology, privilege and emptiness checks immediately before an approved fresh initialization. Stop if the target has changed.

## Compatibility and access

Mongoose 9.13.3 uses driver 7.9.1 and BSON 7.3.4. Keep the pinned tree and existing session semantics. MongoDB 8.0 replica sets support transactions, Int64 paise, Decimal128 quantities and costs, ordinary collections, compound, unique, partial and TTL indexes, JSON Schema validators and the ledger upserts. See [driver review](DEPENDENCY-SECURITY.md), [transactions](https://www.mongodb.com/docs/manual/core/transactions/) and [BSON types](https://www.mongodb.com/docs/manual/reference/bson-types/).

The [Free limits](https://www.mongodb.com/docs/atlas/reference/free-shared-limitations/) include 500 total collections, 0.5 GB including indexes and 100 operations per second. Confirm available capacity with the owner. Keep UAT synthetic and small. No backups are configured. The [Atlas command restrictions](https://www.mongodb.com/docs/atlas/unsupported-commands/) do not list the required validator changes as prohibited. No server-side JavaScript, rolling index builds or replica-set administration are needed. Use `hello` for topology. These are design checks. Server acceptance of DDL can only be confirmed during authorized initialization.

## Minimum migration permissions

The only additional action relative to the verified runtime privileges for a **fresh** 001–005 run is [collMod](https://www.mongodb.com/docs/manual/reference/command/collmod/). Keep the runtime role unchanged. Use a separate short-lived migration identity scoped to `pointpal_sandbox`. Specify [collection-level privileges](https://www.mongodb.com/docs/manual/reference/privilege-actions/) where supported.

| Scope | Actions for the separate runner |
| --- | --- |
| Target metadata and preflight | `listCollections` on the target, `listIndexes` and `find` on planned collections for validator, duplicate and onboarding checks |
| 001 | `createCollection` with initial validators and `createIndex` on the nine foundation collections |
| Ledger | `find`, `insert` and `createCollection` for status and entries. The runner uses `remove` only to release its own transient mutex. Local migration upserts also use `update` |
| 002 | `collMod` on users, authTokens and outbox, plus `createIndex` on authTokens and outbox |
| 003 | `collMod` on refreshSessions |
| 004 | `collMod` on users and authTokens |
| 005 | `collMod` on settings and outlets |

The eight changes affect six distinct collections. On a nonempty target, 001 may also need to modify existing validators. Stop for a revised plan in that case. The other 19 collections require separately reviewed creation and index scope. No drop, delete, validation bypass, role administration or cluster-wide privileges are required.

## Guarded runner design and review checklist

1. Add a dedicated Atlas CLI and target guard under `backend/src/database/migrations/`, with separate npm commands. Keep `local-uri.ts`, the local migration CLI and `indexes` restricted to loopback rs0. Share versioned operations through an internal executor that receives a validated target from either guard. Never add Atlas to the local allowlist.
2. Require an independently pinned Sandbox SRV hostname, exact database, verified TLS, approved URI options, expected replica set and writable primary. Reject mismatches before DDL. Validate the authenticated identity and effective privileges. Accept the application identity for read-only checks only. For apply, require the separate migration identity via ephemeral secret injection. Never pass secrets as command arguments or persist them in runtime configuration.
3. Default to read-only planning. Inspect metadata, applied IDs, duplicate keys, incompatible documents and completion rules. Model the intermediate validators, indexes and ledger state in memory so prerequisites for 002–005 are visible on an empty database. Emit only sanitized counts, planned operations and blockers. Validator changes have no general server-side dry run.
4. Require explicit owner approval of the target and plan, a separate apply command and a fresh comparison against the approved plan. Keep writers stopped and ensure only one runner is active. Reject unexpected objects, state changes or missing actions. Use the sequence below and verify each migration before recording its ledger entry. The CLI checks a hash of the independently verified hostname and compares the authenticated replica sets. Verify Atlas user cluster restrictions separately in the project. Never silently skip a validator or index.
5. Test wrong hosts, accounts, TLS settings, database names, missing privileges, plan drift, no-write planning, interrupted DDL and safe retries with fixtures and isolated local replicas. After approved execution, compare metadata and ledger state and repeat the plan for zero pending operations. Close the connection and retire the temporary credential.

## Approved fresh initialization

On an empty target, create normal collections with default unique `_id` indexes. Use [the manifest](../../backend/src/database/migrations/auth-v1.json), [migration code](../../backend/src/database/migrations/) and [schema declarations](../../backend/src/database/schemas.ts). Verify each step before continuing. Each successful numbered migration records its ID and `appliedAt` once in `_pointpalMigrations`, created explicitly before acquiring the initialization mutex. Each ledger entry is inserted after verifying its migration, with a unique ID. Never pre-mark a migration.

| Step | Proposed operations |
| --- | --- |
| 001-auth-onboarding | Create the nine collections marked 001 below with strict/error validators, including the outbox delivery-secret condition. Create 15 secondary indexes. |
| 002-email-verification | Change validators on users, authTokens and outbox. Add the userId/purpose index and three eventType indexes. |
| 003-session-auth-version | Change refreshSessions validation to include authVersion. |
| 004-password-recovery | Change users and authTokens validation for recovery timestamps and issuance version. |
| 005-onboarding-pin | Check completed tenants and supplied PINs. Change settings and outlets validation. |
| Remaining foundation | Create the 19 other collections and 38 secondary indexes from the schemas through a reviewed, repeatable initialization step. Their strict Mongoose schemas have no corresponding versioned MongoDB validators in 001–005. The owner approved deferral to the corresponding business modules. Each module must install and test a versioned server validator before enabling writes. |

Expected final state includes 28 application collections plus the ledger, five ledger rows, eight validator modifications following the initial nine validators and 57 secondary indexes. Including automatic indexes there are 86 indexes. The 49 compound, 22 unique, five partial unique and two TTL counts overlap. All keys below are ascending in the listed order. U means unique. TTL 0 expires at the stored date. The filter shown after “if” is the partial filter. A dash means no server validator supplied.

| Collection | Initial validator | Secondary indexes |
| --- | --- | --- |
| tenants | 001 | `ownerId` |
| users | 001 | `emailNormalized` U |
| memberships | 001 | `tenantId, userId` U <br> `userId, status` |
| outlets | 001 | `tenantId, active` |
| customers | - | `tenantId, active, name` <br> `tenantId, gstin` <br> `tenantId, phone` |
| suppliers | - | `tenantId, active, name` <br> `tenantId, gstin` <br> `tenantId, phone` |
| products | - | `tenantId, skuNormalized` U <br> `tenantId, active, name` <br> `tenantId, barcode` |
| invoices | - | `tenantId, registrationKey, fiscalYear, number` U if `{"status":"issued"}` <br> `tenantId, outletId, businessDate` <br> `tenantId, customerId, businessDate` |
| purchases | - | `tenantId, supplierId, fiscalYear, billNumberNormalized` U if `{"status":"posted"}` <br> `tenantId, outletId, businessDate` <br> `tenantId, supplierId, businessDate` |
| payments | - | `tenantId, invoiceId, businessDate` <br> `tenantId, reversesId` U if `{"reversesId":{"$exists":true}}` |
| supplierPayments | - | `tenantId, purchaseId, businessDate` <br> `tenantId, reversesId` U if `{"reversesId":{"$exists":true}}` |
| creditNotes | - | `tenantId, registrationKey, fiscalYear, number` U <br> `tenantId, invoiceId, businessDate` |
| purchaseReturns | - | `tenantId, number` U <br> `tenantId, purchaseId, businessDate` |
| documentBalances | - | `tenantId, sourceType, sourceId` U <br> `tenantId, partyId, sourceType` |
| stockBalances | - | `tenantId, outletId, productId` U |
| stockMovements | - | `tenantId, outletId, productId, sequence` U <br> `tenantId, sourceType, sourceId, sourceLineId, productId` U <br> `tenantId, outletId, businessDate` |
| stockAdjustments | - | `tenantId, outletId, businessDate` |
| expenses | - | `tenantId, outletId, businessDate, status` <br> `tenantId, categoryId, businessDate` |
| expenseCategories | - | `tenantId, normalizedName` U if `{"active":true}` |
| settings | 001 | `tenantId` U |
| taxRates | - | `tenantId, categoryId, effectiveFrom` U |
| counters | - | `tenantId, registrationKey, fiscalYear, documentType, series` U |
| refreshSessions | 001 | `tokenHash` U <br> `userId, familyId` <br> `expiresAt` TTL 0 |
| authTokens | 001 | `tokenHash` U <br> `expiresAt` TTL 0 <br> `userId, purpose` |
| attachments | - | `objectKey` U <br> `tenantId, status` |
| idempotencyKeys | - | `tenantId, operation, key` U |
| auditLogs | 001 | `tenantId, occurredAt` <br> `tenantId, targetType, targetId, occurredAt` |
| outbox | 001 | `tenantId, dedupeKey` U <br> `status, nextAttemptAt` <br> `eventType, status, nextAttemptAt` <br> `eventType, status, leaseUntil` <br> `eventType, deliverySecretExpiresAt` |

Re-read collection options, index key order and flags, ledger IDs and migration preflight results. Stop on any mismatch. DDL spans multiple operations and can partially succeed. Reconcile completed operations before retrying. Do not drop collections, weaken validators, reset the ledger or replay blindly.

## Isolation, startup and rollback

- Backend tests require a named disposable loopback database and a direct rs0 URI. Browser tests override the child environment and use `pointpal_test_frontend_onboarding`. GitHub Actions uses local Compose. Do not supply Atlas credentials to CI. Preserve `pointpal_dev` independently.
- After approved initialization and verification, check Mailpit SMTP on 127.0.0.1 port 1025 and its UI on port 8025. Start the API on 3000 and Angular on 4200. Verify readiness directly and via the proxy and confirm the active database separately. Open both UIs. Obtain separate approval before synthetic signup and onboarding.
- For rollback, stop the API and worker, clear any shell or IDE override of `MONGODB_URI` and copy **only** that setting from `backend/.env.example` to `backend/.env`. Preserve all other settings. Verify loopback, `pointpal_dev`, direct connection and rs0. Check the local primary and run migration status and dry-run from the backend before restarting. Verify readiness. This switches targets without synchronizing or deleting data.
