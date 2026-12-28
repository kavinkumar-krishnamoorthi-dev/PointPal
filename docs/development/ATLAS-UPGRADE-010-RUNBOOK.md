# Atlas Sandbox upgrade runbook · migration 010

29 December 2026 IST · Prompt 051 · **Prepared locally. Not run on Atlas.** Every step that connects to Atlas needs its own owner approval.

[Migration design](PURCHASES-MIGRATION-DESIGN.md) · [009 record](ATLAS-UPGRADE-009-RUNBOOK.md) · [006 and 007 runbook](ATLAS-UPGRADE-006-007-RUNBOOK.md) · [Release readiness](PURCHASES-RELEASE-READINESS.md)

`010-purchases-expand` turns on suppliers and purchases. It adds 13 indexes and seven validators and changes no business record. It refuses to run if any supplier, purchase, supplier payment, purchase return or balance row already exists. v0.6.0 and earlier cannot run on the upgraded database, and the runner does not reverse a migration.

## Steps

| Step | Who | Writes to Atlas |
|---|---|---|
| 1. Decide on a backup | Owner | No |
| 2. Stop the portal and every other writer | Owner or agent | No |
| 3. Dry run | Agent after approval | No |
| 4. Back up, restore locally and rehearse, unless waived | Agent after approval | No |
| 5. Create temporary access | Owner | Access only |
| 6. Apply | Owner, in their own terminal | Yes |
| 7. Verify | Agent after approval | No |
| 8. Remove temporary access, add keys, restart | Owner, or agent after approval | Access only |

Stop at the first failure and keep writers stopped until the owner decides.

## 1. Backup decision

**Open.** The last recorded state is that the Sandbox has no backup, because the owner waived it for 009. That waiver does not cover 010.

A backup is recommended this time. Once real bills and payments are entered, they cannot be rebuilt from other records. Use the [backup and restore commands](ATLAS-UPGRADE-006-007-RUNBOOK.md#backup) with these differences:

- The archive contains password hashes and personal data and is not encrypted by that command. Choose the encryption and storage first.
- Rehearse with 010 on the restored copy, with NODE_ENV=test. Apply asks the same questions as step 6.

```powershell
npm.cmd run atlas:incremental -- --local-047 apply --from=009 --to=010-purchases-expand --confirm=pointpal_test_016:010-purchases-expand
npm.cmd run atlas:incremental -- --local-047 verify --from=009 --to=010-purchases-expand
```

Without a backup, the owner types `NO BACKUP` during step 6. That accepts that the state before 010 cannot be recovered.

## 3. Dry run

From `backend/`, in a new terminal without NODE_ENV or MONGODB_URI set. The computer's current address must be on the Atlas access list.

```powershell
npm.cmd run atlas:incremental -- --atlas-sandbox dry-run --from=009 --to=010-purchases-expand
```

Require `pending`, all 21 steps listed, 102 indexes, 17 validators, 9 applied and this checksum:

`9f7c6a60259f1072ba2e80da44bacbe8f8c3cfee99bfef6840a9882524738244`

Record the counts to compare after the upgrade. A `purchases-not-empty` result means a row of unknown origin exists. Stop and do not delete it.

## 5. Temporary access

In Atlas, create the custom role `sandbox_migration_role` with exactly these permissions on database `pointpal_sandbox`. The runner refuses missing or extra permissions, so built-in roles do not work. The 009 role was deleted and would not be enough.

| Permission | Collections |
|---|---|
| listCollections | The database |
| listIndexes | All 29: `_pointpalMigrations`, users, tenants, memberships, outlets, settings, refreshSessions, authTokens, auditLogs, outbox, customers, suppliers, products, invoices, purchases, payments, supplierPayments, creditNotes, purchaseReturns, documentBalances, stockBalances, stockMovements, stockAdjustments, expenses, expenseCategories, taxRates, counters, attachments, idempotencyKeys |
| find | `_pointpalMigrations`, users, tenants, outlets, memberships, settings, auditLogs, refreshSessions, authTokens, outbox, taxRates, attachments, counters, idempotencyKeys, customers, products, stockBalances, stockMovements, stockAdjustments, suppliers, purchases, supplierPayments, purchaseReturns, documentBalances |
| insert, update | `_pointpalMigrations` |
| createIndex | suppliers, purchases, supplierPayments, documentBalances |
| collMod | suppliers, purchases, supplierPayments, documentBalances, stockMovements, auditLogs, idempotencyKeys |

This is 67 permissions in total. Create the user `pointpal-migration-user` with only this role, limited to the Sandbox cluster, with a new password. Put its connection string in `backend/.env` as `ATLAS_MIGRATION_URI`. Do not share it in chat.

The everyday user needs no change. Its access already covers every collection in the Sandbox database.

## 6. Apply

Run in an interactive terminal from `backend/`. It asks for the checksum above, `YES` that writers are stopped, and `YES` for a verified restore or `NO BACKUP`.

```powershell
npm.cmd run atlas:incremental -- --atlas-sandbox apply --from=009 --to=010-purchases-expand --confirm=pointpal_sandbox:010-purchases-expand
```

If it is interrupted, do not run it again. Run the step 3 command with `status` in place of `dry-run`, confirm the earlier process has stopped, and decide on `--resume=<run ID>`. If it reports `operation-failed`, run status before trying again.

## 7. Verify

```powershell
npm.cmd run atlas:incremental -- --atlas-sandbox verify --from=009 --to=010-purchases-expand
```

Require `completed` and the counts from step 3.

| Check | Before | After |
|---|---:|---:|
| Migrations applied | 9 | 10 |
| Indexes | 102 | 115 |
| Validators | 17 | 21 |
| Deferred validators | 11 | 7 |
| Steps pending | 21 | 0 |

## 8. Afterwards

1. Delete the temporary user, the role and `ATLAS_MIGRATION_URI`.
2. Set `PURCHASES_ACTIVE_KID`, `PURCHASES_RECEIPT_KEYRING`, `PURCHASES_CURSOR_KEY` and `PURCHASES_REVIEW_KEY` as described in `backend/.env.example`. Generate a new random 32-byte key for each of the last three and keep a protected copy. Never reuse local test keys.
3. Restart the portal with v0.7.0 code. Check sign-in, Settings, Customers, Products, Inventory, Suppliers and Purchases. Posting the first bill permanently locks GST registration for that business if no stock entry has already done so.

## Local evidence

29 December 2026 IST · Synthetic data only. No Atlas connection was made.

- 010 now accepts `--atlas-sandbox` with the host, TLS, identity, permission and confirmation checks used for 009. The migration and its checksum are unchanged. `--local-047` is unchanged.
- Four [new tests](../../backend/test/047/atlas-target.test.cjs) cover arguments, connection refusal, the exact role, and the 67 permissions compared with the commands the runner sends.
- The migration 006 to 010, purchase and inventory suites passed, 210 of 210: 016 31, 028 42, 034 49, 041 38, 047 24 and 048 26. Two 016 cases failed first because of test setup and passed when rerun correctly. The sign-in case ran before the file that prepares its database, and the restore case had no project or folder setting. Backend unit 131 of 131, the type check and OpenAPI validation passed.

Not tested: `mongodump` against Atlas, and 010 on a restored copy of the Sandbox.
