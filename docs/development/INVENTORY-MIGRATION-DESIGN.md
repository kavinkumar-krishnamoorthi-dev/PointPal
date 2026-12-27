# PointPal Inventory migration design

26 December 2026 IST · Prompt 040 · Identifier `009-inventory-expand` · [DDD §16](../DDD.md#16-inventory)

**Implemented in Prompt 041 and applied to the Atlas Sandbox on 27 December 2026 IST.** See the [backend record](INVENTORY-BACKEND-IMPLEMENTATION.md) for results and the [Atlas runbook](ATLAS-UPGRADE-009-RUNBOOK.md).

## 1. Entry and compatibility

Accept only the exact completed state 001–008. Pin the 008 checksum as a constant, as 008 does for 007. Keep 009 indexes and validators in their own manifest and reuse the shared successor protocol.

| Place | Change |
|---|---|
| `schema-version.ts` | Add 9 as its own complete verifier |
| Settings, Customers and Products readiness | Already accept the verified version. Prove each one on 008 and 009 |
| Product reads | Return stock only on 009. On 008, leave it out |
| Local runner and route gate | Recognize 009 and add `/inventory` |
| Configuration | Add three independent keys: `INVENTORY_ACTIVE_KID`, `INVENTORY_RECEIPT_KEYRING` and `INVENTORY_CURSOR_KEY` |

| State | Settings, Customers, Products | Inventory |
|---|---|---|
| Exact 008 | Available as in v0.5.0 | Unavailable |
| Exact 009 | Available | Available with inventory keys |
| Anything else | As already defined for 006 and 007, otherwise unavailable | Unavailable |

v0.5.0 code cannot run on 009. Stop it before the upgrade and start v0.6.0 afterwards.

## 2. Ordered operations

Both indexes are non-unique, ascending and without partial, sparse or TTL options. Keep all foundation indexes. The unique `(tenantId, outletId, productId, sequence)` index, with opening fixed at sequence 1, guarantees one opening per product.

| Ordinal | Operation | Purpose |
|---|---|---|
| 1 | verify.stockEmpty | Require zero rows in the three stock collections |
| 2 | im009_history · stockMovements | (tenantId, outletId, businessDate, _id). History and date range |
| 3 | im009_kind · stockMovements | (tenantId, outletId, kind, businessDate, _id). History by type |
| 4 | collMod.stockBalances | First strict/error validator |
| 5 | collMod.stockMovements | First strict/error validator. Opening and adjustment entries only |
| 6 | collMod.stockAdjustments | First strict/error validator |
| 7 | collMod.products | Extend 008 with the optional `stockFence` |
| 8 | collMod.auditLogs | Extend 008 with closed inventory events |
| 9 | collMod.idempotencyKeys | Extend 008 with closed inventory receipts |

**Why products changes.** MongoDB does not treat an update that changes nothing as a write. Setting a product field to its current value would therefore not stop a simultaneous archive. Each stock entry increases `stockFence` instead. The product version stays the same, so open product forms do not go stale. The analysis did not foresee this change.

**Why require zero stock rows.** No PointPal release has written stock, so any row has an unknown origin. Stop and report the count.

**Projected inventory, not measured**

| Terminal | Applications | Ledger | Automatic indexes | Secondary indexes | Total indexes | Validators | Deferred validators | Migrations |
|---|---|---|---|---|---|---|---|---|
| 008 | 28 | 1 | 29 | 71 | 100 | 14 | 14 | 8 |
| 009 | 28 | 1 | 29 | 73 | 102 | 17 | 11 | 9 |

Confirm each index with measured query plans in 041. Changing one requires a design revision before the manifest is frozen. Purchases and Sales will extend the movement validator in their own migrations.

## 3. Execution and recovery

Follow [008 §3](PRODUCT-MANAGEMENT-MIGRATION-DESIGN.md#3-execution-and-recovery) unchanged. Status, preflight, dry run and verify write nothing. Writers stay stopped. A failure keeps its progress record and never triggers an automatic drop or rebuild.

## 4. Evidence required from 041

Test fresh and populated 008 upgrades, a row in each stock collection, interruption at every boundary, two simultaneous runners, drift with matching counts, a repeated run and an invented 010. Write malformed balances, entries, events and receipts directly to the database and prove they are rejected. These include a negative quantity, a value with zero quantity, an opening after sequence 1, and purchase or sale entries. Keep the 006, 007 and 008 suites and checksums unchanged.

## 5. Atlas

The owner asked on 25 December 2026 for every database change to be made in Atlas as well. Stage 044 adds the pinned `--atlas-sandbox` target for 009, using a temporary migration identity, three new keys, a stopped portal, a dry run and the owner's typed confirmation. Take a backup before applying it, or record the owner's waiver. Automated tests never use Atlas.

## Revision history

27 December 2026 IST · Prompt 044 · Applied to the Atlas Sandbox and verified. The owner waived the backup.

26 December 2026 IST · Prompt 041 · Implemented locally. The projected 009 inventory was confirmed by measurement.

26 December 2026 IST · Prompt 040 · Initial design. No implementation or execution.
