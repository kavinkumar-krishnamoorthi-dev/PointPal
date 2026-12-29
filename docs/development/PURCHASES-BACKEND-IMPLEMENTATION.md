# PointPal Purchases backend implementation

28 December 2026 IST · v0.7.0 · Prompt 048 · Local evidence, accepted by the owner

[Tracker](PURCHASES-IMPLEMENTATION.md) · [Design](PURCHASES-DESIGN-v0.7.0.md) · [Migration design](PURCHASES-MIGRATION-DESIGN.md) · [Operation trace](../API-traceability.md#suppliers-and-purchases-design-trace)

## Delivered

Fourteen operations: twelve under /api/v1/purchases, payment reversal under /api/v1/supplier-payments, and supplier transactions. They cover drafts, review, posting, payments, reversals, cancellation, lists and receipt lookup. There are no purchase screens yet.

- `common/document-calculation.ts` holds the exact tax and discount arithmetic. `purchase-calculation.ts` applies it to a bill. Drafts, review and posting all use the same calculation.
- `DocumentStock` is the only stock surface that Purchases uses. It adds the exact value of each bill line, never a rounded unit cost.
- `SupplierAccounts`, `ShopDetails` and `ProductStock` are the only surfaces used from Suppliers, Settings and Products.
- Every payment, reversal and cancellation changes the bill's balance on its expected version, so two commands cannot both succeed on old figures.
- Stock history shows purchase and cancellation entries with the bill they came from.
- Logs hide amounts, bill numbers, references and reasons.

Configuration is unchanged from the [supplier record](SUPPLIERS-IMPLEMENTATION.md#configuration). Without the keys or below migration 010, purchase operations return 503 while Inventory continues.

## Migration 010

No rule, index or validator changed. The checksum is still `9f7c6a60259f1072ba2e80da44bacbe8f8c3cfee99bfef6840a9882524738244`.

Verification of a completed 010 now accepts bills. It compares every bill with its payments, balance, stock entries, activity and receipts, and stops on any difference. Supplier returns still stop it, because they arrive in v0.8.0.

## Results

All runs used isolated local databases with synthetic data on Node 22.23.5. Atlas was not used.

| Check | Result |
|---|---|
| Strict type check, build and OpenAPI validation | Passed. 111 operations |
| Purchases 048 | 26 of 26: 8 calculation and structure, 16 behavior, 1 contract, 1 readiness |
| Suppliers and migration 010 (047) | 20 of 20 |
| Inventory 041 | 38 of 38 |
| Products 034 | 49 of 49 |
| Customers 028 | 42 of 42 |
| Migration 006 | 31 of 31, including the archive rehearsal |
| Settings, media, numbering, invoice, payment and boundary suites (017–020B, 024) | 111 of 111 |
| Jest unit and integration | 131 of 131 and 96 of 96 |
| Purchase benchmarks | 2 of 2 |

Excluding reruns and benchmarks, 544 tests passed.

## Posting time

The target is 2 seconds at the 95th percentile for 100 lines. It is met, so the 100-line limit stays.

| Case | 95th percentile | Median |
|---|---|---|
| 1 line, 20 posts | 153 ms | 92 ms |
| 25 lines, 20 posts | 176 ms | 112 ms |
| 100 lines, 20 posts | 184 ms | 141 ms |
| Ten bills at once, different products | 1,261 ms | Not recorded |
| Ten bills at once, the same 100 products | 1,445 ms | Not recorded |

With 4,000 bills and 100 suppliers, every list and history read used an index and no separate sort. Most reads stayed close to the page size. Two filters read more: amounts owed to one supplier read 386 rows, and a bill number prefix limited to amounts owed read 771.

## Failures and reruns

- The first regression run had 15 failures, all from test setup. The media folder was in the temporary folder with unsafe permissions, so the application refused it: 11 media and 2 invoice cases. An older fixed-name test database blocked 2 migration 006 cases. All passed on a new empty container with a suitable folder.
- In that rerun, the 006 sign-in case ran before the case that prepares its database and failed. It passed when run afterwards.
- The first integration run had no local mail service and was stopped when the computer ran low on memory. The full suite then passed with the mail service running.
- Two 047 tests changed. The transactions check now expects an empty list instead of 404. The expired-cursor check now issues an old cursor, because moving the clock forward made the database driver drop a live connection.
- Work on this stage began in an earlier session. Any failures from that session were not recorded and are not included here.

## Limits

- Stage 050 still has to measure 1,000 suppliers, 20,000 bills and 100,000 history entries, and run the browser suites and earlier benchmarks.
- Specialist review of tax treatment and rounding is still open. Do not use these bills for tax filing before it.
- Atlas is on 009. Migration 010 is applied there in stage 051.

## Reproduction

Build in `backend/`, set NODE_ENV=test, POINTPAL_016_ISOLATED and POINTPAL_017_ISOLATED to 1, then run `node --test --test-concurrency=1 test/048/*.test.cjs`. For the benchmarks also set POINTPAL_048_BENCHMARK=1 and run `node --test test/048/performance.cjs`. In 006, run `migration.test.cjs` before `auth.test.cjs` on a new database.
