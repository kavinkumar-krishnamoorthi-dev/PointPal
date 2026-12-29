# PointPal Suppliers implementation

28 December 2026 IST · v0.7.0 · Prompt 047 · Local evidence, screens accepted by the owner

[Tracker](PURCHASES-IMPLEMENTATION.md) · [Design](PURCHASES-DESIGN-v0.7.0.md) · [Migration design](PURCHASES-MIGRATION-DESIGN.md) · [Operation trace](../API-traceability.md#suppliers-and-purchases-design-trace)

## Delivered

Ten operations under /api/v1/suppliers: list, search, duplicate check, receipt lookup, create, detail, edit, archive, restore and activity. Screens for the list, new supplier, details, edit and activity. Migration 010 covers suppliers and all planned purchase records.

- Suppliers can be regular, composition or unregistered. Regular and composition need a GSTIN and matching state.
- The list and details show the amount owed and overdue. Both stay at zero until bills exist. A bill is overdue from the day after its due date, in India time.
- Duplicate checks compare suppliers only. The same party can also be a customer without a warning.
- Adding suppliers never locks GST registration.
- `common/party.ts` and `features/records/party.ts` hold the rules shared with Customers. `purchases/payables-read.ts` is the only purchase data Suppliers can read. It sums exact integers in the database and returns text.

## Configuration

Set PURCHASES_ACTIVE_KID, PURCHASES_RECEIPT_KEYRING, PURCHASES_CURSOR_KEY and PURCHASES_REVIEW_KEY together. Each key must be independent of every other application key. Without all four, or below migration 010, supplier operations return 503 while other modules continue. Incomplete or reused keys stop startup.

## Migration 010

`010-purchases-expand` accepts `--local-047` with NODE_ENV=test against isolated local databases only. It has no Atlas target until stage 051.

| State | Application | Ledger | Automatic | Secondary | Indexes | Validators | Deferred | Applied |
|---|---|---|---|---|---|---|---|---|
| 010 | 28 | 1 | 29 | 86 | 115 | 21 | 7 | 10 |

The 010 checksum is `9f7c6a60259f1072ba2e80da44bacbe8f8c3cfee99bfef6840a9882524738244`. It is frozen since 050 began on 28 December 2026 IST.

The tests cover fresh and populated 009 databases, a row in each checked collection, interruption at every boundary, two runners, drift, a repeated run, an invented 011 and malformed rows of every new kind. Existing stock data stayed unchanged.

## Differences from the design

| Design | Implemented | Reason |
|---|---|---|
| Supplier transactions with the supplier screens | Operation moved to 048, screen to 049 | No bill or payment can exist before 048 |
| Verification of a completed 010 | Stops if any bill, payment, return or balance exists | 048 adds the checks that compare them |

## Backend results

All runs used isolated local databases with synthetic data. Atlas was not used.

| Check | Result |
|---|---|
| Strict type check, build and OpenAPI validation | Passed. 111 operations |
| Jest unit and integration | 131 of 131 and 96 of 96 |
| Migration 006 | 31 of 31, including the archive rehearsal |
| Settings, media, numbering, invoice, payment and boundary suites (017–020B, 024) | 111 of 111 |
| Customers 028 | 42 of 42 |
| Products 034 | 49 of 49 |
| Inventory 041 | 38 of 38 |
| Suppliers and migration 010 (047) | 20 of 20 |

Excluding reruns, 518 tests passed. With 1,000 suppliers, each list and search used its intended index without sorting and read at most one row more than the page. The amount owed was read from its index alone.

## Screen results

| Check | Result |
|---|---|
| Application, Jasmine and browser-test type checks | Passed |
| Angular unit tests | 156 of 156, including 8 new |
| Production build | Passed. 366.25 kB initial. Supplier route 29.95 kB |
| Chromium, Firefox and WebKit | 35 of 35 on each: 8 supplier, 11 customer, 9 product, 7 inventory |

The product journey was skipped because it must run alone. The supplier cases cover 320 and 768 pixel widths, 200% text size, focus return, session loss, a change from another tab and an unknown save result.

## Failures and reruns

- The first full backend run lost its database for lack of memory. 24 inventory and 18 supplier tests failed. Both suites passed in full on a new empty container with a smaller cache. The old container is stopped and nothing was deleted.
- The same run lacked setup for two 006 cases, 12 media cases and two invoice cases. The media folder permissions then needed two corrections. All passed once the setup was right.
- A combined browser run was stopped for low memory. The browsers were then run one suite at a time.
- The first Chromium supplier run started before the database was ready and ran no test. The next one failed one case, because the test signed in outside a page that remembered being signed out. The case was split in two. No product code changed.
- Two new backend tests needed corrections to their setup: a missing GST basis and a rate limit already used up.

## Limits

- The owner accepted the screens on 28 December 2026 IST after a local trial was provided. No individual trial results were reported.
- Not run: account, sign-in and Settings browser suites, the product journey and the performance benchmarks. They belong to stage 050.
- Screen readers, physical devices and native browser zoom were not tested. No accessibility conformance is claimed.
- Atlas is on 009, so suppliers are unavailable in the owner's portal until stage 051.

## Reproduction

Backend: build, set NODE_ENV=test, POINTPAL_016_ISOLATED and POINTPAL_017_ISOLATED to 1, then run `node --test --test-concurrency=1 test/047/*.test.cjs`. Browsers: follow the [Inventory instructions](INVENTORY-FRONTEND-IMPLEMENTATION.md#reproduction) and also set POINTPAL_041_ISOLATED and POINTPAL_047_ISOLATED to 1.
