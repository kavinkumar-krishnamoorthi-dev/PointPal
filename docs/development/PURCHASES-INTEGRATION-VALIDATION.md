# PointPal Suppliers and Purchases integration validation

28 December 2026 IST · v0.7.0 · Prompt 050 · Automated checks passed. Accepted by the owner on 29 December 2026 IST

[Tracker](PURCHASES-IMPLEMENTATION.md) · [Backend record](PURCHASES-BACKEND-IMPLEMENTATION.md) · [Screens record](PURCHASES-FRONTEND-IMPLEMENTATION.md) · [Owner trial](PURCHASES-MANUAL-UAT.md)

All data was local and synthetic. No application code changed in this stage. The scale benchmark `backend/test/050/performance.cjs` is new. No Atlas access, dependency change or push took place.

Migration 010 is frozen from this stage. Its checksum is `9f7c6a60259f1072ba2e80da44bacbe8f8c3cfee99bfef6840a9882524738244`, unchanged since 047. Any later change needs migration 011.

## Owner acceptance

On 29 December 2026 the owner wrote: "yes, accept stage 050 and commit it locally". Individual trial results, browsers and devices were not reported, and no defect was reported. This does not cover specialist review, Atlas or release.

## Results

Windows, loopback rs0 with a new database, Mailpit. Suites ran in small groups because this computer has limited memory.

| Check | Result |
|---|---|
| Backend type check, build and OpenAPI | Passed. 111 operations, 92 paths, 196 schemas |
| Backend unit and integration | 131 of 131 and 96 of 96. Integration needed one rerun |
| Migration 006 | 31 of 31, two after reruns |
| Settings 017 to 020B and 024 boundaries | 111 of 111 |
| Customers 028, Products 034, Inventory 041 | 42 of 42, 49 of 49 and 38 of 38 |
| Suppliers 047 and Purchases 048 | 20 of 20 and 26 of 26 |
| Angular unit tests | 174 of 174 |
| Production and browserTest builds | Passed. 366.60 kB initial |
| Browser suite on Chromium and Firefox | 92 of 92 on each, by module |
| Browser suite on WebKit | 92 of 92 passed at least once. Two cases failed first and passed when their files were rerun |
| Cross-module journey, run alone | 1 of 1 on each browser |
| Benchmarks 028, 034, 041, 048 and 050 | Passed |

## Performance at size

1,000 suppliers, 20,000 bills and 100,000 stock history entries in one business. Times are 95th percentile milliseconds on this computer and do not predict production capacity.

| Request | One at a time | Ten at once |
|---|---:|---:|
| Supplier list, 25 and 100 rows | 74 and 57 | 105 and 135 |
| Supplier with 2,500 bills | 59 | 111 |
| Bill list | 52 | 118 |
| Owed and overdue | 53 and 52 | 125 and 162 |
| Bill number, and bill number with owed | 75 and 100 | 182 and 477 |
| Page 21 of 100 rows | 53 | 176 |
| One bill | 52 | 118 |
| Cancellation check | 82 | 319 |
| Supplier transactions | 54 | 145 |
| Stock history, all and purchases only | 54 and 76 | 115 and 142 |
| Record a payment | 66 | 804 |
| Post a 100-line bill | 161 | Not measured at this size |

A single request is limited to one second and a 100-line bill to two. Normal pages under load are limited to one second. Filtered lists and saves under load are reported without a limit, as in Inventory.

The 010 reconciliation read every record of this data set and passed in 15 seconds. It passed again after 20 more bills and 30 payments.

The repeated 048 benchmark posted a 100-line bill in 211 ms. Ten posts at once of the same 100 products took 2,006 ms. This was 1,445 ms earlier the same day and has no limit.

## Security review

Read-through of the purchase routes, input rules, commands, queries and repository, and of the supplier routes, repository, list and purchase-facing service.

- Every read and write is scoped to the signed-in business, and bills, payments and balances also to its outlet. Business, outlet and person are never taken from the request.
- Each route declares its permission and consumes a rate limit. Current authorization is checked again inside each transaction.
- Unknown fields are refused. Page positions are protected and tied to the person and filters.
- A bill, its stock, balance, activity record and receipt share one transaction. A repeated key with other content, or from another person, is refused.
- Activity records hold no amounts, references or reasons.

No finding. The supplier command service, Settings and Products code were not read again. Their automated cases for two businesses, sign-out, reset and membership changes passed.

**Dependencies.** No known vulnerability in production packages of either project, or in the full frontend tree. The backend test tools still have the ten moderate entries described in the [dependency record](DEPENDENCY-SECURITY.md). The owner accepted them for v0.3.0 only, so 051 needs a fresh decision.

## Failures and reruns

| Run | Cause | Outcome |
|---|---|---|
| Integration, 13 failures | One setup step passed its five-second limit. The purchase suite was running at the same time by mistake | 96 of 96 when run alone |
| Migration 006 sign-in case | It ran before the file that prepares its database | Passed afterwards |
| Migration 006 restore case, twice | Its settings were missing, then the test project name had the wrong length | Passed on a correctly named new database |
| WebKit customer case | A visible link did not become steady within ten seconds | 6 of 6 repeats and the full file passed |
| WebKit purchase case | After a payment reversal, the amount owed did not update within five seconds | See below |
| Journey | The filter matched no test, so nothing ran | Corrected, then 1 of 1 on each browser |

**WebKit purchase case.** The cause of the first failure is not proven, because its page was not kept. The case then passed eight repeats and the full file. With all but one processor thread kept busy on purpose, four of eight repeats failed at other steps. Of the three examined, one was a slow page load, one was a supplier search still waiting for its answer, and one page showed the expected entries just after the limit. This points to a slow computer. Watch for it during the owner trial. Assertions and limits were not changed.

## Limits

- The owner accepted the stage without itemized trial results.
- Screen readers, physical devices and native browser zoom are unverified. No accessibility conformance is claimed.
- Specialist review of input credit, GST on discounts and freight, rounding, and cancelling after a tax period remains open. Do not use these bills for tax filing before it.
- This stage did not use Atlas. Migration 010 was [applied there](ATLAS-UPGRADE-010-RUNBOOK.md) in stage 051.

## Reproduction

Follow the [backend](PURCHASES-BACKEND-IMPLEMENTATION.md#reproduction) and [screens](PURCHASES-FRONTEND-IMPLEMENTATION.md#reproduction) instructions. For the scale benchmark also set POINTPAL_050_BENCHMARK to 1 and run `node --test test/050/performance.cjs` from `backend/`. The restore case needs a test project named `pp016` followed by eight hexadecimal characters.
