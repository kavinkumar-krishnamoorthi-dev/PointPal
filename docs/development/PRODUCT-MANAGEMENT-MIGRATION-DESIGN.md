# PointPal Product Management migration design

25 December 2026 IST · Prompt 033 · Identifier `008-product-management-expand` · [DDD §15](../DDD.md#15-product-management)

**Implemented in Prompt 034, local only.** It has run only on isolated synthetic databases. See the [backend record](PRODUCT-MANAGEMENT-BACKEND-IMPLEMENTATION.md) for results and differences from this design. Atlas needs a separate guarded target and approval.

## 1. Entry and compatibility

Accept only the exact completed state 001–007. Freeze the 006 and 007 manifests, checksums and validator sources. Keep 008 indexes and validators in their own manifest and reuse the 007 control, ownership, checkpoint and recovery protocol.

The current code accepts exactly 006 or 007. 008 must change each of these places together:

| Place | Change |
|---|---|
| `readiness` and `assertTerminal` in `customer-manifest.ts` | Move to a dispatcher that verifies exactly 006, 007 or 008. Never infer support from the count alone |
| `settings.repository.ts` | Continue to use the verified version, now including 008 |
| `customer.repository.ts` | Replace the fixed `7` in readiness and transaction checks with 7 or 8 |
| `connection-lifecycle.ts` and `migrate.ts` | Recognize 008 without weakening the refusal of unknown or partial states |
| `http.ts` route gate and redaction | Add `/products`, its error codes and its confirmation headers |

| State | Settings | Customers | Products |
|---|---|---|---|
| Exact 006 | Available | Unavailable | Unavailable |
| Exact 007 | Available | Available | Unavailable |
| Exact 008 | Available | Available | Available with product keys |
| Anything else | Unavailable | Unavailable | Unavailable |

v0.4.0 code cannot run on 008. Stop it before the upgrade and start v0.5.0 afterwards.

## 2. Ordered operations

All indexes are non-unique, ascending unless marked, and without partial, sparse or TTL options. Keep the existing unique `(tenantId, skuNormalized)` index and the two other foundation indexes. Activity reuses `cm007_activity`.

| Ordinal | Operation | Purpose |
|---|---|---|
| 1 | verify.productsEmpty | Require zero product rows |
| 2 | pm008_browse · products | (tenantId, active, nameKey, _id). Browse and name prefix |
| 3 | pm008_type · products | (tenantId, active, type, nameKey, _id). Type filter |
| 4 | pm008_category · products | (tenantId, active, categoryKey, nameKey, _id). Category filter and suggestions |
| 5 | pm008_sku · products | (tenantId, active, skuNormalized, _id). SKU prefix |
| 6 | pm008_barcode · products | (tenantId, active, barcode, _id). Exact barcode and duplicate check |
| 7 | pm008_tax · products | (tenantId, taxCategoryId, _id). GST lock check |
| 8 | collMod.products | First strict/error product validator |
| 9 | collMod.auditLogs | Extend 007 with closed product events |
| 10 | collMod.idempotencyKeys | Extend 007 with closed product and import receipts |

**Why require zero products.** No PointPal release has written products, so any row has an unknown origin. Stop and report the count instead of guessing its unit or price basis. This replaces the compatibility check proposed in the analysis and avoids a backfill.

**Projected inventory, not measured**

| Terminal | Applications | Ledger | Automatic indexes | Secondary indexes | Total indexes | Validators | Deferred validators | Migrations |
|---|---|---|---|---|---|---|---|---|
| 007 | 28 | 1 | 29 | 65 | 94 | 13 | 15 | 7 |
| 008 | 28 | 1 | 29 | 71 | 100 | 14 | 14 | 8 |

Confirm each index with measured query plans in 034. Dropping or changing one requires a design revision before the manifest is frozen.

## 3. Execution and recovery

1. Keep status, preflight, dry run and verify free of writes.
2. Hold application writers. Recheck the target, 007 state, existing audit and receipt rows, and the empty product collection.
3. Claim the 008 control. Run one operation at a time and verify the exact inventory after each.
4. After an uncertain reply, accept only the current boundary or the next verified one.
5. Complete with a compare-and-set, then verify zero pending operations.
6. On failure, keep the progress record and writers stopped. Never drop, rebuild or bypass validation automatically.

## 4. Evidence required from 034

Test fresh and populated 007 upgrades, a nonempty product collection, interruption at every boundary, two simultaneous runners, drift with matching counts, a repeated run and an invented 009. Prove that Settings and Customers work on both 007 and 008. Reject malformed products, events and receipts written directly to the database. Confirm that one record type cannot pass as another. Keep the 006 and 007 suites unchanged.

## 5. Atlas

A later approved task needs a pinned `--atlas-sandbox` target for 008, a temporary migration identity, four new product keys and a stopped portal. Atlas has no backup, so the owner must choose between creating one and recording a new waiver. The earlier waiver covers 006 and 007 only.

## Revision history

25 December 2026 IST · Prompt 034 · Implemented locally. The projected 008 inventory was confirmed by measurement.

25 December 2026 IST · Prompt 033 · Initial design. No implementation or execution.
