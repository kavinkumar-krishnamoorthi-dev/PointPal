# PointPal v0.2.0 Sandbox initialization

14 December 2026 · Prompt 013-ATLAS-INIT

**Initialization verified. PointPal is running for manual UAT.** The owner confirmed the exact temporary identity on the Atlas Database Users page during initialization and subsequently reported removing temporary access. The CLI still requires the exact approved identity. No role, grant or environment file was changed during startup.

## Startup verification · 15 December 2026

The ignored, untracked backend environment contained no migration setting. The active process, Windows user and machine environment settings and inspected VS Code configuration had no migration variable. No matching secrets were found in the scanned project files, Git objects or new API startup logs. The permanent runtime account alone verified the inventory before and after startup. The database connection cannot independently establish deletion of the temporary Atlas user or role, project-wide cluster restrictions or the environment of every previously launched IDE process.

The API started on loopback port 3000 with automatic schema and index creation disabled. All established MongoDB sockets from the serving process matched the three pinned Sandbox SRV members. None targeted local MongoDB. The runtime role had readWrite only on `pointpal_sandbox` with no collMod or cluster-wide grant. The original 86 indexes, nine strict validators and five ordered ledger entries matched after the browser checks. All 28 application collections were empty. No migrations, account registrations or email submissions ran.

Use the [manual UAT checklist](MANUAL-UAT.md) after approval. The 19 deferred server validators remain mandatory before their corresponding business writes.

Both identities authenticated with TLS on the independently pinned Sandbox host. The primary, replica-set name and three reported members matched. Both sessions reported only target database resources with no cluster-wide administrative grants. The migrator's only additional action was collMod on the six approved collections. The runtime session had no collMod grant. This verifies the connected cluster and its effective grants. The Atlas project setting governing access to other clusters is separate from MongoDB session metadata.

## Evidence and scope

Work started on `feature/authentication` at `598525d72b70335c2bc5e0f706a10e78f4df1cbb`. The baseline had 39 modified files, one deletion and 109 untracked files, with nothing staged. The retry started at the same commit with 115 untracked files after the six additions. A content inventory was captured before editing. Local development had 29 collections and five documents, matching its previous metadata and document digests. No local contents are to be copied to Atlas.

The approved target was the Sandbox Free cluster in the Pointpal-Sandbox organization, pointpal_sandbox project, AWS Mumbai. Both identities observed zero objects before initialization. Status, preflight and dry-run agreed on all 99 pending steps. Apply completed each step in the planned order. The separate verify command passed through both accounts, and the second dry run returned an empty step list. The development snapshot matched again after initialization.

| Object | Approved | Atlas observed with runtime |
| --- | ---: | ---: |
| Application collections | 28 | 28 |
| Migration ledger | 1 | 1 |
| Secondary indexes | 57 | 57 |
| Automatic indexes | 29 | 29 |
| Total indexes | 86 | 86 |
| Strict/error validators | 9 | 9 |
| Ordered migration records | 5 | 5 |
| Business records | 0 | 0 |
| Pending operations | 0 | 0 |

The source plan contains 99 operations. They comprise 29 collection creations, 57 secondary indexes, eight validator modifications and five ordered migration records. Automatic indexes are created by MongoDB. Acquisition and release of the temporary mutex are coordination operations. The [collection matrix](ATLAS-SANDBOX-PREFLIGHT.md) identifies all keys, uniqueness, TTL settings, filters and validator coverage.

## Permissions and execution

- Keep both users restricted to Sandbox in Atlas. Verify that project setting independently. Database grants alone do not establish the scope of a user across clusters.
- Use the permanent `pointpal_sandbox_user` with only `sandbox_dev_user` in `MONGODB_URI`. The verified readWrite grant is limited to `pointpal_sandbox` and excludes collMod. The API and local tools exclude the temporary credential and disable automatic setup. Tests use allowlisted loopback replica sets with explicit fixture settings.
- Use `pointpal-migration-user` with only `sandbox_migration_role`. Use readWrite on the target and collMod on users, authTokens, outbox, refreshSessions, settings and outlets only. Use a different password and store `ATLAS_MIGRATION_URI` only in the ignored backend environment or a dedicated process environment. Never place a connection string in an argument, log, ticket or report.
- Both URIs must use the verified SRV host and explicit target path. The runner pins the hostname digest independently of either URI, verifies TLS and identities, compares replica-set names and checks all effective privilege resources. It rejects unknown options, CI, test and production modes. No application startup hook exists.
- From `backend/`, use the [exact commands](../../README.md#atlas-sandbox-initialization-for-v020) in order. The CLI rebuilds first. Status, preflight and dry-run all inspect full metadata without writes. Dry-run additionally prints ordered operations. Verify requires a complete inventory through both users. Keep the backend and outbox worker stopped throughout.
- Apply is authorized only after the two accounts, target and plan pass all gates. The ledger is created first. An atomic unique-ID mutex serializes initializers across machines. Inspect again with the mutex held. Use the original manifest, validator functions, index specifications and ordered IDs. Compare each migration against its expected state before inserting its ledger entry. Only the mutex belonging to this execution is released. No schema, index or migration record is removed.
- Verify via both users, then require a second dry-run with zero pending operations. The runner checks the BSON Int64 and Decimal128 codec without persisting a probe. No UAT account or sample records are part of initialization.

## Validation

The backend build, 120 unit tests and 94 local replica-set integration tests passed after reconciliation. Tests reject the former username, case changes, suffixes, the runtime login and an incorrect role. Earlier TypeScript, OpenAPI and frontend build checks passed. Automated tests used doubles or loopback fixtures. No tests used Atlas credentials.

An independent runtime read compared the complete namespace set, all index names and ordered keys, uniqueness, partial filters and TTL settings against Mongoose. It confirmed 22 unique indexes, five partial indexes and two TTL indexes. These categories overlap. All 28 business collections were empty. The only ledger records were 001-auth-onboarding, 002-email-verification, 003-session-auth-version, 004-password-recovery and 005-onboarding-pin, in application order. Read-only BSON projections returned long and decimal. The temporary mutex was absent. No application, worker, synthetic registration or release activity was started.

## Recovery and cleanup

DDL spans multiple commands. Retain the sanitized completed-step events and inspect any step with an uncertain acknowledgement. Stop on failure. Re-run status and dry-run with writers stopped. Only an exact, empty prefix of the planned state is resumable. Unexpected records, changed validator options, key order, names, partial filters, TTL values or ledger gaps block execution. Never reset the ledger or drop anything to force a match.

On an abrupt process death the mutex can remain. A new runner will refuse to take it over. Confirm the prior process is stopped and reconcile metadata before requesting separate, owner-reviewed recovery of only that orphaned mutex. No automatic timeout or blanket deletion is permitted.

After verification, remove the temporary database user in Atlas and remove its dedicated role if unused. Clear the migration URI from the ignored file, shell and any IDE launch environment. Restart the shell and verify the key is absent without printing it. Retain the restricted application identity. Obtain approval before application startup or synthetic UAT.

To switch back, stop all writers, clear the shell override, restore only the local database setting from the safe example and run local status and dry-run against loopback rs0 before restarting. This switches connections without reverting Atlas DDL or transferring records.

## Approved deferral and environment limits

The owner deferred the 19 server-side validators marked with a dash in the matrix to their respective business modules. Require a versioned validator, compatibility check, rejection tests and safe retry before enabling writes to any affected collection. No change to billing, GST, inventory or audit requirements was approved.

[Atlas Free limits](https://www.mongodb.com/docs/atlas/reference/free-shared-limitations/) include 0.5 GB of data and indexes, 500 collections and 100 operations per second. Backups and auto-scaling are disabled. No production data, recovery guarantee, paid infrastructure, publication or deployment is part of this exercise.
