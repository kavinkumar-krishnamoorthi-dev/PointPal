# Atlas Sandbox upgrade runbook · migrations 006 and 007

25 December 2026 IST · **Applied to the Atlas Sandbox and verified.** The owner waived the backup. Any further Atlas change needs separate approval.

## Execution record

25 December 2026 IST. The owner approved the upgrade without a backup and typed each confirmation, including the `NO BACKUP` waiver added to the runner for this decision. Stages 3 and 4 were skipped, so **no recovery point exists for the state before the upgrade**.

| Step | Result |
|---|---|
| 006 | Nine steps applied. Separate verify: 88 indexes, 12 validators, 6 applied |
| 007 | Ten steps applied. Separate verify: 94 indexes, 13 validators, 7 applied |
| Record counts | Unchanged across both. No customers existed |
| Temporary access | Effective grants matched exactly, 55 for 006 and 53 for 007. User, role and local URI removed afterwards |
| Application | Restarted with new Settings and Customer keys. Readiness 200. The owner later confirmed that Customers works on Atlas when signed in, without itemized results. Settings on Atlas is not yet confirmed |

The first 006 attempt stopped at the prompts with no change. The computer's current address was added to the Atlas access list for 24 hours with owner approval.

The sections below keep the procedure as prepared before this run.

Use this for the small development Sandbox only. The [017A assessment](ATLAS-MIGRATION-006-READINESS.md) holds the detailed gates and remains in force.

## Current state

Read-only status, preflight and dry-run on 25 December 2026 IST found migrations 001 to 005 applied, zero blockers and all nine 006 steps pending. Aggregate counts: two each of users, tenants, memberships, outlets and settings. The owner approved that connection. It wrote nothing. The application was then started against Atlas at the owner's request, so sessions and audit records may have grown since.

007 cannot be checked on Atlas until 006 is complete.

## Stages

| Stage | Who | Writes to Atlas |
|---|---|---|
| 1. Confirm the runtime credential is current | Owner | Access only |
| 2. Stop the portal and every other writer | Owner or agent | No |
| 3. Back up and restore into a new local server | Agent after approval | No |
| 4. Rehearse 006 and 007 on the restored copy | Agent after approval | No |
| 5. Create temporary access, apply and verify 006 | Owner grants, separate approval | Yes |
| 6. Change the temporary role, apply and verify 007 | Owner grants, separate approval | Yes |
| 7. Remove temporary access, add keys, restart | Owner | Access only |

Stop at the first failure. Keep writers stopped until the owner decides.

## Backup

Run from `backend/` in PowerShell. Keep the folder outside the repository, OneDrive and other synced locations. The archive contains password hashes and personal data. This command does not encrypt it. The 017A gate requires an encrypted copy, so choose the encryption method and storage before running it.

```powershell
$folder = 'P:\pointpal-backup\' + (Get-Date -Format yyyyMMdd-HHmm)
New-Item -ItemType Directory $folder | Out-Null
icacls $folder /inheritance:r /grant:r "${env:USERNAME}:(OI)(CI)F" | Out-Null
$uri = (Get-Content .env | Where-Object { $_ -match '^MONGODB_URI=' }) -replace '^MONGODB_URI='
('uri: "' + $uri + '"') | docker run --rm -i -v "${folder}:/backup" mongo:8.0 sh -c 'umask 077; cat > /tmp/c.yaml; mongodump --config=/tmp/c.yaml --archive=/backup/pointpal.archive --numParallelCollections=1 --quiet'
$LASTEXITCODE
Remove-Variable uri
Get-FileHash "$folder\pointpal.archive"
```

The password goes through standard input, not the command line. Require exit code 0. Record the hash privately. A single-database dump has no point-in-time capture, so writers must stay stopped.

## Restore and rehearsal

Use a new, empty server. Never restore over Atlas or an existing database. The runner accepts port 27017 only, so stop the normal local MongoDB first. Do not run automated tests while the restored copy is up.

```powershell
docker stop <current-mongo-container>
docker compose -p pointpalrestore -f ..\docker-compose.yml up -d --wait mongo
docker cp "$folder\pointpal.archive" pointpalrestore-mongo-1:/tmp/p.archive
docker exec pointpalrestore-mongo-1 mongorestore --archive=/tmp/p.archive '--nsFrom=pointpal_sandbox.*' '--nsTo=pointpal_test_016.*' --stopOnError --numParallelCollections=1 --quiet
$env:NODE_ENV = 'test'
npm.cmd run atlas:incremental -- --local-016 status --from=005 --to=006-business-settings-expand
```

Compare the inventory and every count with a fresh Atlas status taken while writers are stopped. They must match. Then rehearse on the copy. Apply asks for the checksum and two YES answers.

```powershell
npm.cmd run atlas:incremental -- --local-016 apply --from=005 --to=006-business-settings-expand --confirm=pointpal_test_016:006-business-settings-expand
npm.cmd run atlas:incremental -- --local-028 apply --from=006 --to=007-customer-management-expand --confirm=pointpal_test_016:007-customer-management-expand
npm.cmd run atlas:incremental -- --local-028 verify --from=006 --to=007-customer-management-expand
Remove-Item Env:NODE_ENV
```

Afterwards stop the restore server. It holds a copy of real data. Agree on when to delete it and the archive.

## Temporary access

Create the database user `pointpal-migration-user` with only the custom role `sandbox_migration_role`, limited to the Sandbox cluster. Put its connection string in `backend/.env` as `ATLAS_MIGRATION_URI`. Do not share it in chat. The runner refuses missing or extra permissions, so built-in roles such as readWrite or Atlas admin do not work.

Every grant is on database `pointpal_sandbox`. Status prints the exact list as `requiredPrivileges`. The two migrations need different roles, so edit the role between stages 5 and 6.

| Permission | 006 | 007 |
|---|---|---|
| listCollections on the database | Yes | Yes |
| listIndexes | All 29 collections | All 29 collections |
| find | `_pointpalMigrations`, users, tenants, outlets, memberships, settings, auditLogs, refreshSessions, authTokens, outbox, taxRates, attachments, counters, idempotencyKeys | The same, plus customers |
| insert | `_pointpalMigrations` | `_pointpalMigrations` |
| update | `_pointpalMigrations` | `_pointpalMigrations`, customers |
| createIndex | taxRates, auditLogs | customers, auditLogs |
| collMod | outlets, refreshSessions, auditLogs, taxRates, attachments, idempotencyKeys, settings | customers, auditLogs, idempotencyKeys |

## Apply

Only after approval, with writers stopped and the restore verified. Run in an interactive terminal from `backend/`.

```powershell
npm.cmd run atlas:incremental -- --atlas-sandbox dry-run --from=005 --to=006-business-settings-expand
npm.cmd run atlas:incremental -- --atlas-sandbox apply --from=005 --to=006-business-settings-expand --confirm=pointpal_sandbox:006-business-settings-expand
npm.cmd run atlas:incremental -- --atlas-sandbox verify --from=005 --to=006-business-settings-expand
```

Change the role, obtain approval for 007, then:

```powershell
npm.cmd run atlas:incremental -- --atlas-sandbox dry-run --from=006 --to=007-customer-management-expand
npm.cmd run atlas:incremental -- --atlas-sandbox apply --from=006 --to=007-customer-management-expand --confirm=pointpal_sandbox:007-customer-management-expand
npm.cmd run atlas:incremental -- --atlas-sandbox verify --from=006 --to=007-customer-management-expand
```

| Migration | Reviewed checksum | Expected result |
|---|---|---|
| 006 | `415a475a82ef004b447ec2f488398080e5ceb4f79fab30b1738d4341d365cc59` | 88 indexes, 12 validators, 6 applied |
| 007 | `009793211944859fa3bf215a46d3fb2a8646f5fee83807838d4c5f70c8b9e918` | 94 indexes, 13 validators, 7 applied |

If apply is interrupted, do not run it again. Run status, confirm the earlier process has stopped and obtain approval to resume with `--resume=<run ID>`. The runner does not reverse a migration.

## After the upgrade

Delete the temporary user, its role and `ATLAS_MIGRATION_URI`. Set the SETTINGS_ and CUSTOMER_ entries described in `backend/.env.example`, each with its own random 32-byte key. Keep a protected copy. Payment details and images need their separate key and storage settings. Restart the portal and check sign-in, Settings and Customers.

## Local evidence

25 December 2026 IST · Synthetic data only.

- The 007 Atlas target reuses the 006 environment, host, TLS and identity checks. Local 007 behavior is unchanged. Atlas runs reject test hooks.
- Four new tests cover arguments, connection refusal, role matching and permissions. The permission test compares the declared 006 and 007 grants with the commands each runner sent. Both sets matched exactly.
- Type check passed. Backend unit 131/131, migration 006 selection 28/28 and customer suite 41/41 passed.
- The backup and restore commands ran against a synthetic 005 database, using a local address in place of the Atlas URI. The restored copy matched the source fingerprint, including data, options and indexes. It then upgraded to 006 and 007 with the expected inventory. The rehearsal called the runner directly and did not exercise the interactive prompts.

Not tested: mongodump against Atlas, Atlas enforcement of the custom role, and 007 on Atlas. The execution record above now covers the last two.
