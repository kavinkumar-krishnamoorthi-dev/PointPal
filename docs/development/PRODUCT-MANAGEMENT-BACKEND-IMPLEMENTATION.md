# PointPal Product Management backend implementation

25 December 2026 IST · v0.5.0 · Prompt 034 · Local validation for owner review

[Tracker](PRODUCT-MANAGEMENT-IMPLEMENTATION.md) · [Design](PRODUCT-MANAGEMENT-DESIGN-v0.5.0.md) · [Migration design](PRODUCT-MANAGEMENT-MIGRATION-DESIGN.md) · [Operation trace](../API-traceability.md#product-management-design-trace)

## Delivered

Ten operations under /api/v1/products: list and search, form options, create, detail, edit, archive, restore, barcode review, receipt lookup and activity. The three CSV import operations stay planned for stage 036. There are no screens yet and no stock, invoice or purchase posting.

- Shared request parsing, cursor and confirmation code moved from Customers to `backend/src/common/record-input.ts` and `record-security.ts`. Customer behavior is unchanged.
- The 007 migration runner moved to `successor.ts` so that 008 uses the same ownership and recovery steps. The checksum of 007 was recorded before the change and is identical after it.
- `ProductTax` in Settings is the only Settings surface that Products can use. It returns no GSTIN, address or payment data.

## Configuration

Set PRODUCT_ACTIVE_KID, PRODUCT_RECEIPT_KEYRING, PRODUCT_CURSOR_KEY and PRODUCT_REVIEW_KEY together. Each key must be independent of every other application key. Without all four, or below migration 008, product operations return 503 while Settings and Customers continue. Incomplete or reused keys stop startup.

## Migration 008

`008-product-management-expand` accepts `--local-034` with NODE_ENV=test against isolated local databases only. No Atlas target exists for it. The measured result matches the design.

| State | Application | Ledger | Automatic | Secondary | Indexes | Validators | Deferred | Applied |
|---|---|---|---|---|---|---|---|---|
| 008 | 28 | 1 | 29 | 71 | 100 | 14 | 14 | 8 |

Manifest checksums:

- 006 `415a475a82ef004b447ec2f488398080e5ceb4f79fab30b1738d4341d365cc59`
- 007 `009793211944859fa3bf215a46d3fb2a8646f5fee83807838d4c5f70c8b9e918`
- 008 `775626ea45f5abbce2c0a47a494a384eb7b7f490c206c692cc181a4f7d3024cf`

## Results

| Check | Result |
|---|---|
| Strict type check and build | Passed |
| OpenAPI validation | Passed |
| Jest unit | 131 of 131 |
| Jest integration | 96 of 96 |
| Migration 006 selection, excluding tests named `A:` | 28 of 28 |
| Settings, media, numbering, invoice, payment and boundary suites | 111 of 111 |
| Customers 028 | 42 of 42 |
| Products 034 | 43 of 43. 22 domain, 7 migration, 13 behavior, 1 contract |
| Product benchmark | 1 of 1 |

Excluding reruns, 451 tests and one benchmark passed. The contract test was added after the main run and passed separately.

| Design test group | Evidence in `backend/test/034` |
|---|---|
| T01–T07, T09 | `domain`, `products` |
| T08 | `products`: two businesses, incomplete onboarding, logout, reset, outlet and membership changes |
| T10 | `migration`: interruption at every boundary, two runners, drift, unknown 009, malformed records, 006/007/008 readiness |
| T13 | `performance.cjs` |
| Contract | `contract`: live success and error bodies of all ten operations |

T11 import and T12 screens belong to later stages.

**Benchmark.** 10,000 products in one business and 2,000 in another. Every list plan used an index without an in-memory sort and read at most 40 products for a page of 25. With 20 parallel requests on the development computer, 95th percentile times were 673 and 813 ms for lists and 699 and 839 ms for form options in two runs. These figures do not predict production capacity. The registration lock check reads every product of a business that has no tax link: 2,000 products took 25 and 28 ms.

## Corrections during the stage

- The first migration test run failed one of 29 cases. The test wrongly expected a service sold by the pack to be refused. Services can use any unit under the approved design. The test case was corrected and the validator was not changed.
- The first benchmark had no matching rows for the type filter. The synthetic data was corrected and the benchmark repeated with a check for nonempty results.

## Differences from the design

- The import line of `backend/test/028/migration.test.cjs` now reads `readiness` from its new file. The design said the 007 suite would not change. No assertion changed.
- `migrate.ts` was not changed. It already refuses 007 and later.
- The database validator also checks decimal scale, which DDD §15 had said was not possible.

## Limits

- One 016 scenario group (`A:`) needs an empty reserved database that holds retained data. It was not run. It relies on earlier evidence.
- No browser test was run because no frontend file changed.
- HSN/SAC checks cover format only. Specialist review of codes, tax units and MRP duties remains open.
- Rate limits are per process, as in the other modules.
- Atlas was not accessed. 008 on Atlas needs its own target, keys, approval and backup decision.

## Reproduction

From `backend/`, build, then set NODE_ENV=test, POINTPAL_016_ISOLATED=1 and POINTPAL_017_ISOLATED=1 with the local replica set running.

```text
node --test --test-concurrency=1 test/034/*.test.cjs
POINTPAL_034_BENCHMARK=1 node --test test/034/performance.cjs
```
