# Product Management v0.5.0 · integration validation

25 December 2026 IST · Prompt 037 · [Tracker](PRODUCT-MANAGEMENT-IMPLEMENTATION.md) · [Owner checklist](PRODUCT-MANAGEMENT-MANUAL-UAT.md) · [Backend](PRODUCT-MANAGEMENT-BACKEND-IMPLEMENTATION.md) · [Screens](PRODUCT-MANAGEMENT-FRONTEND-IMPLEMENTATION.md)

All selected automated checks passed. The owner's hands-on results are pending. CSV import (PM-10, T11) is deferred and was not tested. All data was local and synthetic. No Atlas access, dependency change or push took place.

## Results

Windows, Node 22.23.5, loopback rs0, Mailpit, one test process at a time.

| Check | Result |
|---|---|
| Backend type check, unit and integration | Passed, 131/131 and 96/96 |
| 016 migration suites | 30 of 31 passed. H was not run, see below |
| Settings 017 to 020B and 024 | 111/111 |
| Customers 028 | 42/42 |
| Products 034 | 45/45, including two new restore cases |
| Angular type checks and unit tests | Passed, 139/139 |
| Production and browserTest builds | Passed. Production initial 366.23 kB |
| OpenAPI | Passed. 98 operations, 79 paths, 155 schemas |
| Browser, Chromium, Firefox and WebKit | 69/69 on each engine, plus the separate journey 1/1 on each |

Case A and the dependent sign-in case of 016 need an empty reserved database. Both passed on the new container, which closes a gap carried since v0.4.0. Case H rehearses a mongodump archive and accepts only a container named for stage 016. The new BSON restore cases cover data compatibility for 008. They are not a backup exercise.

## New coverage

- [Restore](../../backend/test/034/restore.test.cjs). A populated 007 copy upgrades to 008 with every business record unchanged. A populated 008 catalog restores into a clean 008 and passes full verification.
- [Journey](../../frontend/test/browser/products.spec.cjs). An archived product with a tax category keeps GST registration locked. After the owner restores it, clears the category and leaves GST, the GST fields are hidden, stored values are kept and ordinary edits work.
- [Workload](../../backend/test/034/workload.cjs). Opt-in, twenty clients.

## Performance

29,000 products in ten businesses and 20,000 activity events. One minute of warm-up, then a five-minute sample. 7,440 requests, no errors.

| Operation | Requests | p50 ms | p95 ms | p99 ms | p95 target ms |
|---|---:|---:|---:|---:|---:|
| browse | 2604 | 166 | 437 | 618 | 1000 |
| search | 1860 | 166 | 434 | 621 | 1000 |
| options | 744 | 176 | 458 | 652 | 1000 |
| detail | 744 | 180 | 475 | 665 | 750 |
| activity | 744 | 171 | 452 | 632 | 1000 |
| review | 372 | 179 | 473 | 661 | 750 |
| write | 372 | 187 | 491 | 681 | 1500 |

These are single-computer figures and do not predict production capacity.

## Security review

Read-through of the product controller, repository, commands, queries, tax service and shared record code. Every query is scoped to the signed-in business. Each route declares its permission and rate limit. Writes, activity and receipts share one transaction. Purchase cost appears on detail only. Request content is not logged. No finding. Registry audits were not repeated and belong to stage 038.

## Failed and interrupted runs

| Run | Cause | Outcome |
|---|---|---|
| First workload: 40 requests without a reply, time limit reached | Windows entered standby at 18:35:19 and 18:35:27, during the 18:29 to 18:39 run | Repeated without standby. Passed |
| Customers 37/42, Products 22/45 and all browser runs | MongoDB was stopped by the 2 GB Docker memory limit. About 700 old test databases had accumulated | Repeated in full on a new container. The old container is stopped and its data kept |
| First Firefox run, stopped after 43 passing cases | Windows was low on memory | Repeated in full. Passed |
| Journey failed in the full Chromium run | Reproduced. The 20 password confirmations allowed per address in 15 minutes were used up, and the server answered 429 as designed | The case now runs alone on a new server. The limit is unchanged |
| First restore case | The comparison included indexes and validators, which an upgrade changes | The test now compares records only |

The journey is reported as one skipped case in a normal full run. Run it with `POINTPAL_037_JOURNEY=1` and `-g "consistent across"`.

## Limits

- Hosted CI skips the browser cases that need the isolated local fixture, including every product case.
- Screen readers, physical devices and native browser zoom are unverified.
- Specialist review of HSN/SAC rules, tax unit codes and MRP duties is still open.
