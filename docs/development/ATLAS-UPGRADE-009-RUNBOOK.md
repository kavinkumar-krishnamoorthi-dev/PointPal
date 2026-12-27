# Atlas Sandbox upgrade runbook · migration 009

27 December 2026 IST · Prompt 044 · **Applied and verified on the Atlas Sandbox.** The owner opened all four modules on the restarted portal.

[Migration design](INVENTORY-MIGRATION-DESIGN.md) · [006 and 007 runbook](ATLAS-UPGRADE-006-007-RUNBOOK.md) · [008 record](ATLAS-UPGRADE-008-RECORD.md)

`009-inventory-expand` turns on stock recording. It adds two indexes and six validators and changes no business record. It refuses to run if any stock row already exists. Releases before v0.6.0 cannot run on the upgraded database, and the runner does not reverse a migration.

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
| 8. Remove temporary access, add keys, restart | Owner | Access only |

Stop at the first failure and keep writers stopped until the owner decides.

## 1. Backup decision

**Decided 27 December 2026 IST.** After the dry run, the owner wrote: "no backup needed". Step 4 is skipped, so no recovery point exists for the state before 009.

Atlas had no recovery point before 006, 007 or 008. A backup now would be the first. Use the backup and restore commands in the [earlier runbook](ATLAS-UPGRADE-006-007-RUNBOOK.md#backup), with these differences:

- The archive contains password hashes and personal data and is not encrypted by that command. Choose the encryption and storage first.
- Rehearse with 009 on the restored copy, with NODE_ENV=test:

```powershell
npm.cmd run atlas:incremental -- --local-041 apply --from=008 --to=009-inventory-expand --confirm=pointpal_test_016:009-inventory-expand
npm.cmd run atlas:incremental -- --local-041 verify --from=008 --to=009-inventory-expand
```

Without a backup, the owner types `NO BACKUP` during step 6. That accepts that the state before 009 cannot be recovered.

## 3. Dry run

From `backend/`, in a new terminal without NODE_ENV or MONGODB_URI set. The computer's current address must be on the Atlas access list.

```powershell
npm.cmd run atlas:incremental -- --atlas-sandbox dry-run --from=008 --to=009-inventory-expand
```

Require `pending`, all nine steps listed, 100 indexes, 14 validators, 8 applied and this checksum:

`9656b40e60f1d522458f40d376c0ef2b723a574c8cc7a1e5b54c7d87fdb5907d`

Record the counts to compare after the upgrade.

**Result, 27 December 2026 IST.** Passed with the owner's approval, twice in a row, with no local writer running. Zero blockers, nine steps pending, the inventory and checksum above, and no products or stock rows.

| Collection | Count | Collection | Count |
|---|---:|---|---:|
| users, tenants, memberships, outlets, settings | 2 each | outbox | 8 |
| refreshSessions | 15 | customers | 1 |
| auditLogs | 23 | idempotencyKeys | 1 |

authTokens, products, the three stock collections, taxRates and attachments are empty.

Two earlier attempts failed without reading data or changing anything. In the first, Atlas ended the TLS connection. That stopped once the owner added this computer's address to the access list. The second failed right after that change, and a check moments later took 8.6 seconds to connect against a limit of 10. Its cause is not proven. If apply reports `operation-failed`, run status before trying again.

## 5. Temporary access

In Atlas, create the custom role `sandbox_migration_role` with exactly these permissions on database `pointpal_sandbox`. The runner refuses missing or extra permissions, so built-in roles do not work.

| Permission | Collections |
|---|---|
| listCollections | The database |
| listIndexes | All 29: `_pointpalMigrations`, users, tenants, memberships, outlets, settings, refreshSessions, authTokens, auditLogs, outbox, customers, suppliers, products, invoices, purchases, payments, supplierPayments, creditNotes, purchaseReturns, documentBalances, stockBalances, stockMovements, stockAdjustments, expenses, expenseCategories, taxRates, counters, attachments, idempotencyKeys |
| find | `_pointpalMigrations`, users, tenants, outlets, memberships, settings, auditLogs, refreshSessions, authTokens, outbox, taxRates, attachments, counters, idempotencyKeys, customers, products, stockBalances, stockMovements, stockAdjustments |
| insert, update | `_pointpalMigrations` |
| createIndex | stockMovements |
| collMod | stockBalances, stockMovements, stockAdjustments, products, auditLogs, idempotencyKeys |

This is 58 permissions in total. Create the user `pointpal-migration-user` with only this role, limited to the Sandbox cluster, with a new password. Put its connection string in `backend/.env` as `ATLAS_MIGRATION_URI`. Do not share it in chat.

**Done, 27 December 2026 IST.** The owner created the user. The first two role setups were refused before any write: one used built-in read and write access, the other left the collection blank for six actions. With the owner's approval, the agent then set the exact 58 permissions with the Atlas CLI and read them back. The user was not limited to one cluster, but the project has only the Sandbox cluster.

## 6. Apply

Run in an interactive terminal from `backend/`. It asks for the checksum above, `YES` that writers are stopped, and `YES` for a verified restore or `NO BACKUP`.

```powershell
npm.cmd run atlas:incremental -- --atlas-sandbox apply --from=008 --to=009-inventory-expand --confirm=pointpal_sandbox:009-inventory-expand
```

If it is interrupted, do not run it again. Run the step 3 command with `status` in place of `dry-run`, confirm the earlier process has stopped, and decide on `--resume=<run ID>`.

**Result, 27 December 2026 IST.** The owner ran it in their own window and it finished with exit code 0 at 18:26. An earlier attempt the owner believed had completed had not run. Status showed `pending` with nothing written.

## 7. Verify

```powershell
npm.cmd run atlas:incremental -- --atlas-sandbox verify --from=008 --to=009-inventory-expand
```

Require `completed`, 102 indexes, 17 validators, 9 applied and the counts from step 3.

**Result, 27 December 2026 IST.** Verify and status, both read-only, returned `completed` with the checksum above.

| Check | Before | After |
|---|---:|---:|
| Migrations applied | 8 | 9 |
| Indexes | 100 | 102 |
| Validators | 14 | 17 |
| Deferred validators | 14 | 11 |
| Steps pending | 9 | 0 |

Every count reported by verify matches step 3.

## 8. Afterwards

1. Delete the temporary user, the role and `ATLAS_MIGRATION_URI`. **Done 27 December 2026 IST** by the agent with the owner's approval. Atlas now lists only the owner's admin user, the runtime user and the runtime role. The Atlas CLI is signed out.
2. Set `INVENTORY_ACTIVE_KID`, `INVENTORY_RECEIPT_KEYRING` and `INVENTORY_CURSOR_KEY` as described in `backend/.env.example`. Generate a new random 32-byte key for each of the last two and keep a protected copy. **Set 27 December 2026 IST** by the agent with the owner's approval, without displaying the values. The owner keeps the copy.
3. Restart the portal with v0.6.0 code. Check sign-in, Settings, Customers, Products and Inventory. Recording the first stock entry permanently locks GST registration for that business. **Restarted 27 December 2026 IST.** The database readiness check passed and signed-out requests to all four modules were refused with 401. The owner then reported that Settings, Customers, Products and Inventory all open fine.

## Local evidence

27 December 2026 IST · Synthetic data only.

- 009 now accepts `--atlas-sandbox` with the host, TLS, identity, permission and confirmation checks used for 008. The migration and its checksum are unchanged. `--local-041` is unchanged.
- Four [new tests](../../backend/test/041/atlas-target.test.cjs) cover arguments, connection refusal, the exact role, and the permissions compared with the commands the runner sends. With the 006 guards and the 007, 008 and 009 migration and target tests, 33 of 33 passed. Backend unit 131 of 131 and the type check passed.

Not tested: saving a stock entry on the upgraded Sandbox, and `mongodump` against Atlas.
