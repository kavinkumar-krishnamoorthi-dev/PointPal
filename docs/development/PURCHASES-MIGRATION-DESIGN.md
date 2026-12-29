# PointPal Suppliers and Purchases migration design

27 December 2026 IST · Prompt 046 · Identifier `010-purchases-expand` · [DDD §17](../DDD.md#17-suppliers-and-purchases)

Implemented and tested on isolated local databases in Prompt 047. Applied to the Atlas Sandbox on 29 December 2026 IST. See the [upgrade record](ATLAS-UPGRADE-010-RUNBOOK.md).

## 1. Entry and compatibility

Accept only the exact completed state 001–009. Pin the 009 checksum `9656b40e60f1d522458f40d376c0ef2b723a574c8cc7a1e5b54c7d87fdb5907d` as a constant. Keep 010 indexes and validators in their own manifest and reuse the shared successor protocol.

| Place | Change |
|---|---|
| `schema-version.ts` | Add 10 as its own complete verifier |
| Settings, Customers, Products and Inventory readiness | Prove each one on 009 and 010 |
| Local runner and route gate | Recognize 010 and add `/suppliers`, `/purchases` and `/supplier-payments` |
| Configuration | Add four independent keys: `PURCHASES_ACTIVE_KID`, `PURCHASES_RECEIPT_KEYRING`, `PURCHASES_CURSOR_KEY` and `PURCHASES_REVIEW_KEY` |

| State | Existing modules | Suppliers and Purchases |
|---|---|---|
| Exact 009 | Available as in v0.6.0 | Unavailable |
| Exact 010 | Available | Available with purchase keys |
| Anything else | As already defined, otherwise unavailable | Unavailable |

v0.6.0 code cannot run on 010. Stop it before the upgrade and start v0.7.0 afterwards.

One migration covers both stages 047 and 048, so Atlas is upgraded once. Stage 047 therefore implements all of 010, including the purchase rules. If 048 shows that a rule must change, revise 010 while it exists only in isolated local databases. It is frozen when 050 begins.

## 2. Ordered operations

All indexes are non-unique, ascending and without partial, sparse or TTL options, because the shared protocol refuses those. Keep all foundation indexes. The existing unique index on supplier, financial year and bill number covers only `posted` bills, so a cancelled bill frees its number without a change.

| Ordinal | Operation | Purpose |
|---|---|---|
| 1 | verify.purchasesEmpty | Require zero rows in suppliers, purchases, supplierPayments, purchaseReturns and documentBalances |
| 2 | pu010_browse · suppliers | (tenantId, active, nameKey, _id) |
| 3 | pu010_registration · suppliers | (tenantId, active, registrationType, nameKey, _id) |
| 4 | pu010_phone · suppliers | (tenantId, active, phoneKey, _id) |
| 5 | pu010_gstin · suppliers | (tenantId, active, gstin, _id) |
| 6 | pu010_email · suppliers | (tenantId, active, emailKey, _id). Duplicate review |
| 7 | pu010_browse · purchases | (tenantId, outletId, businessDate, _id). Bill list |
| 8 | pu010_status · purchases | (tenantId, outletId, status, businessDate, _id). Drafts, posted and cancelled |
| 9 | pu010_supplier · purchases | (tenantId, outletId, supplierId, businessDate, _id). Supplier filter and transactions |
| 10 | pu010_number · purchases | (tenantId, outletId, billNumberNormalized, _id). Bill number search |
| 11 | pu010_cancelled · purchases | (tenantId, outletId, supplierId, cancellation.date, _id). Cancellations in transactions |
| 12 | pu010_supplier · supplierPayments | (tenantId, outletId, supplierId, businessDate, _id). Payments in transactions |
| 13 | pu010_open · documentBalances | (tenantId, outletId, sourceType, open, documentDate, sourceId). Owed and overdue lists |
| 14 | pu010_party · documentBalances | (tenantId, outletId, sourceType, partyId, open, dueDate, outstandingMinor). Amount owed by supplier, read from the index alone |
| 15 | collMod.suppliers | First strict/error validator |
| 16 | collMod.purchases | First strict/error validator. Draft, posted and cancelled shapes |
| 17 | collMod.supplierPayments | First strict/error validator. Payment and reversal only |
| 18 | collMod.documentBalances | First strict/error validator. Purchase only |
| 19 | collMod.stockMovements | Extend 009 with purchase and purchaseCancellation |
| 20 | collMod.auditLogs | Extend 009 with closed supplier and purchase events |
| 21 | collMod.idempotencyKeys | Extend 009 with closed supplier and purchase receipts |

**Why require zero rows.** No PointPal release has written these collections, so any row has an unknown origin. Stop and report the count.

**Why products does not change.** Validator 009 already allows `stockFence` on every product, so a bill can lock service lines too.

**Inventory.** The 010 row was measured on isolated local databases in Prompt 047 and matches the projection.

| Terminal | Applications | Ledger | Automatic indexes | Secondary indexes | Total indexes | Validators | Deferred validators | Migrations |
|---|---|---|---|---|---|---|---|---|
| 009 | 28 | 1 | 29 | 73 | 102 | 17 | 11 | 9 |
| 010 | 28 | 1 | 29 | 86 | 115 | 21 | 7 | 10 |

Confirm each index with measured query plans in 047 and 048. Sales will extend `documentBalances` for invoices, and v0.8.0 will add returns and refunds, each in its own migration.

## 3. Execution and recovery

Follow [008 §3](PRODUCT-MANAGEMENT-MIGRATION-DESIGN.md#3-execution-and-recovery) unchanged. Status, preflight, dry run and verify write nothing. Writers stay stopped. A failure keeps its progress record and never triggers an automatic drop or rebuild.

## 4. Evidence required from 047

Test fresh and populated 009 upgrades, a row in each checked collection, interruption at every boundary, two simultaneous runners, drift with matching counts, a repeated run and an invented 011. Existing stock history must stay valid and unchanged.

Write malformed rows directly to the database and prove they are rejected. Include a posted bill without a supplier copy or totals, a cancelled bill without a cancellation, a supplier refund, a negative outstanding amount, `open` that disagrees with the outstanding amount, an invoice balance, a purchase entry with a reason, a cancellation at sequence 1 and a sale entry. Keep the 006–009 suites and checksums unchanged.

The results are in the [supplier record](SUPPLIERS-IMPLEMENTATION.md#migration-010).

## 5. Atlas

The owner asked on 25 December 2026 for every database change to be made in Atlas as well. Stage 051 adds the pinned `--atlas-sandbox` target for 010 and follows the [009 runbook](ATLAS-UPGRADE-009-RUNBOOK.md): a temporary migration identity, four new keys, a stopped portal, a dry run and the owner's typed confirmation. Take a backup first, or record the owner's waiver. Automated tests never use Atlas.

## Revision history

27 December 2026 IST · Prompt 046 · Initial design. No implementation or execution.

27 December 2026 IST · Prompt 047 · Implemented locally as designed. Until 048 adds the reconciliation of bills, balances and payments, verification stops if any of those rows exist.

28 December 2026 IST · Prompt 048 · Verification now reconciles bills, balances, payments, stock and history. No rule, index or checksum changed. See the [backend record](PURCHASES-BACKEND-IMPLEMENTATION.md).

29 December 2026 IST · Prompt 051 · The runner accepts the pinned Atlas Sandbox for 010. Tested locally only. No rule, index or checksum changed.

29 December 2026 IST · Prompt 051 · Applied to the Atlas Sandbox and verified. No backup, by owner decision.
