# Atlas Sandbox upgrade runbook · migration 010

29 December 2026 IST · Prompt 051 · **Applied and verified on the Atlas Sandbox.** Temporary access is removed, and the owner opened all six modules on the restarted portal.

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

**Decided 29 December 2026 IST.** After a recommendation to take one, the owner wrote: "no backup needed, yes". Step 4 is skipped, so no recovery point exists for the state before 010. Take a backup before entering real bills and payments, because they cannot be rebuilt from other records.

If the decision changes, use the [backup and restore commands](ATLAS-UPGRADE-006-007-RUNBOOK.md#backup) with these differences:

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

**Result, 29 December 2026 IST.** Passed on the first run with the owner's approval. No local PointPal process or database connection was found beforehand. All values above matched, and the reported permissions are the 67 in step 5.

| Collection | Count | Collection | Count |
|---|---:|---|---:|
| users, tenants, memberships, outlets, settings | 2 each | outbox | 8 |
| refreshSessions | 16 | customers | 1 |
| auditLogs | 24 | idempotencyKeys | 1 |

authTokens, suppliers, products, purchases, supplierPayments, documentBalances, the three stock collections, taxRates and attachments are empty. The check also requires purchaseReturns to be empty.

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

**Done, 29 December 2026 IST.** With the owner's approval, the agent created the role with the Atlas CLI and read back exactly 67 permissions. The user did not exist after the owner's attempts, so with approval the agent created it, limited to the Sandbox cluster, and added the connection line without displaying it.

## 6. Apply

Run in an interactive terminal from `backend/`. It asks for the checksum above, `YES` that writers are stopped, and `YES` for a verified restore or `NO BACKUP`.

```powershell
npm.cmd run atlas:incremental -- --atlas-sandbox apply --from=009 --to=010-purchases-expand --confirm=pointpal_sandbox:010-purchases-expand
```

If it is interrupted, do not run it again. Run the step 3 command with `status` in place of `dry-run`, confirm the earlier process has stopped, and decide on `--resume=<run ID>`. If it reports `operation-failed`, run status before trying again.

**Result, 29 December 2026 IST.** The owner answered the three questions, with `NO BACKUP`, in a window the agent opened with approval. It reported success. Three earlier runs were reported as completed, but verify returned `incomplete` each time and status showed nothing started. The user did not exist for the first two. The reason for the third is not known, because its output was not kept.

## 7. Verify

```powershell
npm.cmd run atlas:incremental -- --atlas-sandbox verify --from=009 --to=010-purchases-expand
```

Require `completed` and the counts from step 3.

**Result, 29 December 2026 IST.** Verify and status, both read-only, returned `completed` with the checksum above. Every value matches the After column, and every count matches step 3.

| Check | Before | After |
|---|---:|---:|
| Migrations applied | 9 | 10 |
| Indexes | 102 | 115 |
| Validators | 17 | 21 |
| Deferred validators | 11 | 7 |
| Steps pending | 21 | 0 |

## 8. Afterwards

1. Delete the temporary user, the role and `ATLAS_MIGRATION_URI`. **Done 29 December 2026 IST** by the agent with the owner's approval. Atlas now lists only the owner's admin user, the runtime user and the runtime role. The Atlas CLI is signed out.
2. Set `PURCHASES_ACTIVE_KID`, `PURCHASES_RECEIPT_KEYRING`, `PURCHASES_CURSOR_KEY` and `PURCHASES_REVIEW_KEY` as described in `backend/.env.example`. Generate a new random 32-byte key for each of the last three and keep a protected copy. Never reuse local test keys. **Set 29 December 2026 IST** by the agent with the owner's approval, without displaying the values. The configuration check accepted them. The owner keeps the copy.
3. Restart the portal with v0.7.0 code. Check sign-in, Settings, Customers, Products, Inventory, Suppliers and Purchases. Posting the first bill permanently locks GST registration for that business if no stock entry has already done so. **Restarted 29 December 2026 IST** from the release branch. The database readiness check passed and signed-out requests to all six modules were refused with 401. The owner then reported: "all six pages opened fine".

## Local evidence

29 December 2026 IST · Synthetic data only. These tests made no Atlas connection.

- 010 now accepts `--atlas-sandbox` with the host, TLS, identity, permission and confirmation checks used for 009. The migration and its checksum are unchanged. `--local-047` is unchanged.
- Four [new tests](../../backend/test/047/atlas-target.test.cjs) cover arguments, connection refusal, the exact role, and the 67 permissions compared with the commands the runner sends.
- The migration 006 to 010, purchase and inventory suites passed, 210 of 210: 016 31, 028 42, 034 49, 041 38, 047 24 and 048 26. Two 016 cases failed first because of test setup and passed when rerun correctly. The sign-in case ran before the file that prepares its database, and the restore case had no project or folder setting. Backend unit 131 of 131, the type check and OpenAPI validation passed.

Not tested: `mongodump` against Atlas, 010 on a restored copy of the Sandbox, and saving a supplier or bill on the upgraded Sandbox.
