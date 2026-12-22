# Business profile, outlet and security implementation

19 December 2026 IST · Prompt 017 · Local backend delivery on feature/business-settings. [Design](BUSINESS-SETTINGS-DESIGN-v0.3.0.md), [storage baseline](BUSINESS-SETTINGS-DATABASE-IMPLEMENTATION.md) and [contract](../openapi.yaml) govern the implementation. The annotated Authentication v0.2.0 pre-release, ID 488903175, was verified read-only. HEAD and main remained 939b9e9c685365f2a8253e9188ef1b98ae666897. Authentication branch retained. The private user-only recovery snapshot includes the 14 tracked changes and 22 untracked files present at entry, with SHA-256 inventory.

## Available API

All four operations are under /api/v1. Current verified owner, active tenant, membership, family and outlet, complete onboarding and current business permission are mandatory. Scope comes from CurrentAuth. A supplied browser Origin must match. Mutations are JSON only. Success and failure use private, no-store and X-Correlation-Id. Unauthorized access, invalid input, conflicts and outages use the common error envelope.

| Route | Enforcement and response |
|---|---|
| GET /settings | Snapshot of seller, outlet, fiscal and series locks, display, invoice, presence and versions. Optional Settings-Receipt-Key reconciles the actor's prior intent. No writes. |
| PATCH /settings | Only profile and outlet. One section, V, O for outlet, changes and Idempotency-Key. Return a safe 200 receipt after commit. Registration, financial, invoice and payment return 422. Unknown or forbidden keys return 400. |
| POST /settings/verify-password | Current password, purpose and V. Return a proof and absolute expiry once at HTTP 200. No receipt or business event. |
| GET /settings/audit | Tenant and settings domain only. Optional exact action, cursor and limit. Return current V, safe events and optional next cursor. |

The seven other Settings operations remain planned. No public endpoint consumes grants in 017. No synthetic endpoints, encrypted payment services, files, counters, posting, GST mutation or Angular Settings feature.

## Source inventory

| Path under backend/ | Change |
|---|---|
| src/common/http.ts, src/main.ts | Availability, error classification, redaction and response cache policy |
| src/config/config.ts | Independent receipt/cursor keys and verification quotas |
| src/modules/auth/registration.dto.ts, registration.controller.ts, onboarding.service.ts | Raw input guard, strict object validation and explicit A4 mapping |
| src/modules/auth/session.service.ts | Share transaction-scoped current session checks between reads and fenced writes |
| src/modules/auth/settings-verification.service.ts | Password verification, family binding and atomic proof consumption |
| src/modules/settings/settings.module.ts, settings.controller.ts, settings.dto.ts | Registration, four policies, DTO validation and normalization |
| src/modules/settings/settings.repository.ts, query.service.ts | Migration readiness and tenant-scoped transactional access, safe read projection |
| src/modules/settings/profile.service.ts, outlet.service.ts, mutation.service.ts | Compare normalized fields, detect changes, check scope and versions, coordinate atomic edits |
| src/modules/settings/audit.service.ts, receipt.service.ts | Safe summaries, authenticated cursors, canonical keyed request fingerprints and receipt lookup |
| test/017/helpers.cjs, settings.unit.test.cjs, compatibility.test.cjs, profile.test.cjs, security.test.cjs | Synthetic fixtures, contract tests, replica-set integration and concurrency |

## Profile and outlet

The business name comes from settings.legalName. Preserve tenants.name, personal identity, credentials, GST registration, original IDs and historical document content. Normalize NFC and outer whitespace, preserve internal spacing and email local-part case, lowercase the domain and count Unicode code points. Profile supports legal name, optional trade name, constitution, phone, email, HTTPS website and complete address replacement. Omission preserves fields. Null unsets only nullable fields. Address replacement clears omitted line2. State changes require a future protected workflow.

The owner edits the existing outlet. The contract sends the full confirmed copied address. When it matches the scoped seller address use the server snapshot. Both V and O must still match. Same-state independent addresses remain editable. No automatic synchronization. Both changes advance V once. Only a changed outlet advances O. Stale attempts return 409 before no-op detection. Unchanged values produce a changed=false receipt, no business timestamp or revision increment and no change audit.

The projection never exposes GSTIN, credentials, proofs, private object paths or payment envelopes. Defaults are read-only. Fiscal and series locks are conservative indicators for future writers. Encrypted groups without an available payment service fail closed with PAYMENT_UNAVAILABLE. Current read access grants no authority to change locked or deferred fields.

## Transactions, proof lifecycle and history

Every write uses Transactions.run with snapshot and majority semantics. Recheck the current principal at the start of each attempt. Fence user, tenant, membership and family through SessionService.authorizeWrite. The authorizing read starts the transaction snapshot. Always scope outlet and settings by the authenticated identity. A later outlet lifecycle writer must serialize on the same tenant and revoke affected families atomically. Direct out-of-band changes after snapshot are outside this supported writer protocol.

Fresh changes use conditional updates, action-specific field names, correlation ID, actor, scoped target, UTC instant and committed V. Only settings.profile.update and settings.outlet.update are emitted. No before/after data. History uses bs006_activity ordered by occurredAt and _id descending, 25 default, 100 maximum and one extra row. Authenticate cursor bytes, bind the exact filter, resolve the anchor in tenant and domain and seek strictly after it. Invalid cursor 400, foreign or missing anchor 404. Personal activity keeps its separate allowlist.

Use a client-generated random base64url Idempotency-Key (22–64 characters, at least 128 random bits). Unique tenant/settings.v1/key scope. HMAC-SHA-256 covers actor, tenant, method, canonical route, normalized command including V/O and explicit nulls, and applicable purpose. Exclude grants and passwords. Check before writing and again inside the transaction. Insert a safe receipt last. Identical authorized requests return the original receipt without consuming a second proof. Reusing a key for another intent conflicts. No TTL or expired-receipt state is approved. On unknown commit report sanitized 500 and reconcile via GET before explicit resubmission. Missing receipts are inconclusive.

Verify unchanged password bytes with existing Argon2id outside retryable work. Apply owner, family and IP quotas. Reauthorize, compare the current hash, authVersion and V and replace the root-only digest slot. The 32-byte random proof is valid until the earlier of 300 seconds or family expiry. Bind membership, outlet, user, tenant, family, purpose and V. Approved purposes are registration, numbering, payment, signatureWrite and signatureRead. The read purpose cannot authorize a mutation. Rotation retains the root slot. Revocation invalidates access. Compare the digest in constant time and conditionally unset it in the same transaction as the write, including a no-op. Rollback restores the slot. Protected command behavior was exercised internally only.

## Onboarding correction and rollout

BS-GAP-002 is corrected for the supported runtime paths. Reject paymentDetails at either level, mixed and encrypted structures, unexpected fields and nested object injection. Inspect raw template keys before transformation and construct only the standard A4 preset plus approved optional terms. Screen identifiable payment content in terms. Screening is heuristic. The Angular onboarding client already submits the standard preset. Review older external clients before rollout. No stored data was converted.

Settings requires the exact completed migration 006 inventory and two independent server keys. See [security controls](BUSINESS-SETTINGS-SECURITY-DESIGN.md). Both keys absent allows a compatible Authentication-only deployment. Missing or partial migration, drift, unconfigured feature or unavailable database prevents Settings operations. Provisional 006 also blocks the existing readiness probe. No migrations run on startup. Full manifest inspection before scoped work adds database round trips. Benchmark before production. Keep API and workers stopped during maintenance and require separate Atlas authorization under the [readiness checklist](BUSINESS-SETTINGS-MIGRATION-DESIGN.md).

## Validation evidence

Run from backend using the existing Node 22.23.5 and npm.cmd. The host shell used npm 11.14.1 for validation. The restricted workspace shell reported npm 10.9.9 on initial inspection. No installation or tooling exception change. NestJS 11.2.12, Mongoose 9.13.3, MongoDB driver 7.9.1, BSON 7.3.4, Angular 22.3.3 and MongoDB 8.0.38. Configured test-only dependencies were already installed.

Two new Compose projects ran sequentially using docker compose --project-name <fresh-project> --file docker-compose.yml up -d --pull never --no-build --wait. Verified free ports and no pre-existing volumes for either project. Both started with only system databases on a writable loopback rs0. Used the same cached images as 016. The test module overrides the database name with one checked by the local helper. No environment connection fallback. Use NODE_ENV=test, POINTPAL_016_ISOLATED=1 and POINTPAL_017_ISOLATED=1 only after confirming a dedicated replica. The [016 procedure](BUSINESS-SETTINGS-DATABASE-IMPLEMENTATION.md) also requires the matching project and private archive directory for restore. Use a separate empty project with the approved 016 naming convention for that regression.

Executed npm.cmd run build before the final focused run (10.05 s), then node --test --test-concurrency=1 with each test file below in order. Timings are wall-clock seconds excluding setup of the isolated projects.

| Target | Passed | Seconds |
|---|---:|---:|
| test/017/settings.unit.test.cjs | 8 | 3.28 |
| test/017/compatibility.test.cjs | 4 | 13.81 |
| test/017/profile.test.cjs | 6 | 27.76 |
| test/017/security.test.cjs | 10 | 37.61 |
| test/016/guards.test.cjs | 4 | 0.73 |
| test/016/schema.test.cjs | 4 | 0.75 |
| test/016/validators.test.cjs including parent | 8 | 3.21 |
| test/016/migration.test.cjs | 11 | 27.30 |
| test/016/interruption.test.cjs | 2 | 18.74 |
| test/016/restore.test.cjs | 1 | 6.16 |
| test/016/auth.test.cjs | 1 | 4.63 |
| npm.cmd run test:unit | 131 | 24.47 |
| npm.cmd run test:integration | 96 | 98.77 |
| npm.cmd run typecheck | Pass | 9.02 |
| npm.cmd run build | Pass | 10.27 |
| npm.cmd run openapi:validate | Pass | 1.74 |

286 final executions passed with no skips, including the 016 validator group parent. Only final successful runs counted. OpenAPI 3.0.3 retains 88 operations, 69 paths, 131 component schemas and 131 distinct local references. The entry snapshot comparison confirmed unchanged component definitions and operation inventory. Only the four authorized Settings operations and postAuthOnboardingComplete metadata changed. No hosted CI, frontend test or deployment. The Angular client already omits the forbidden field. The browser contract and client code did not change.

Verified complete synthetic GST and non-GST onboarding, pending and disabled access, tenant and personal-history separation, identity preservation, address independence, stale and concurrent edits, lost response reconciliation, no-op receipts, rollback after audit/receipt insert, same-key races, tied cursor timestamps and index order. Uncertain acknowledgement was simulated after real commit. Outage testing closed and reopened the test connection and injected a failed read. No network setting changes. Both missing 006 and validator drift returned 503. Unreadable payment envelopes returned sanitized 503. Rehearsal restored the complete 006 synthetic inventory of 88 indexes, twelve validators and six applied migrations.

Early testing caught a stale authorization snapshot when an outlet was disabled before reauthorization. Moved authorization to the first transactional read and verified both the early disablement and a properly fenced disablement after snapshot. A raw-input hardening edit initially failed compilation, then an added prototype-key case produced HTTP 200 because the guard was unattached. The guard is now attached before DTO transformation. Regression passed on 005 and 006 without a settings change or audit for rejected submissions. No test deadlines or security checks relaxed.

Initial free physical memory 790 MiB, committed 12.71/34.51 GiB, headroom 21.80 GiB, free disk 46.8 GiB C and 129.8 GiB P. Docker Desktop had no running containers. No running PointPal Node, MongoDB or Mailpit process needed restoration. Sampled headroom stayed at least 19.65 GiB despite low available physical memory. A sample showed 699.6 MiB MongoDB and 37.25 MiB Mailpit within the 1.916 GiB Docker limit. No resource interruption. Both stage projects stopped with compose stop and retained their volumes. The new archive is outside Git alongside the private recovery snapshot.

## Limitations and next approval

The receipt key ID starts at v1. Plan historical key support before rotating that key. Throttling is process-local. The two-check concurrent Argon2 cap is an implementation choice for this environment. Cross-instance quotas, service latency and a production concurrency budget still require review. Existing development dependency findings and the restricted bundled tar exception remain separate. No dependency audit or upgrade claimed. Preserve prior profile latency, temporary Mailpit, connectivity and deferred validator risks. Legacy plaintext screening is still required before any populated rollout. Prompt 018 and Atlas execution require separate approval.
