# PointPal Inventory integration validation

26–27 December 2026 IST · v0.6.0 · Prompt 043 · Automated checks passed. Owner accepted the screens

[Tracker](INVENTORY-IMPLEMENTATION.md) · [Backend record](INVENTORY-BACKEND-IMPLEMENTATION.md) · [Screens record](INVENTORY-FRONTEND-IMPLEMENTATION.md)

All data was local and synthetic. No application code changed in this stage. No Atlas access, dependency change, commit or push took place.

## Owner acceptance

On 27 December 2026 the owner wrote: "i accept the inventory screens". Individual results, browsers and devices were not itemized, and no defect was reported. This does not cover specialist review, Atlas or release.

## Results

27 December 2026, Windows, Node 22.23.5, loopback rs0, Mailpit, one test process at a time, after a computer restart.

| Check | Result |
|---|---|
| Backend type check and build | Passed |
| OpenAPI | Passed. 101 operations, 82 paths, 162 schemas |
| Backend unit and integration | 131 of 131 and 96 of 96 |
| Migration 006 selection, excluding `A:`, `H:` and the authentication file | 28 of 28 |
| Settings 017 to 020B and 024 boundaries | 111 of 111 |
| Customers 028 | 42 of 42 |
| Products 034 | 49 of 49 |
| Inventory 041 | 34 of 34 |
| Angular unit tests | 148 of 148 |
| Production and browserTest builds | Passed. 366.24 kB initial |
| Browser, full run on each of Chromium, Firefox and WebKit | 76 of 76 on each. The journey is skipped in full runs |
| Cross-module journey, run alone | 1 of 1 on Chromium |
| Inventory benchmark | 1 of 1 |

The verification-email failure seen once in Prompt 041 did not recur.

## The three WebKit cases left open by Prompt 042

| Case | Finding | State |
|---|---|---|
| Preview timing | 73 ms at the 95th percentile for 200 rows on WebKit, against a limit of 1,000 ms | Closed |
| Logo and signature upload | 12 of 12 across the three browsers, two repeats each, then passed again in each full run | Closed |

The image cases had also failed on Chromium on 26 December. The server processes each image in a restricted child process with a five-second limit, and on Windows also starts PowerShell to apply that limit and check file permissions. Uploads took 8.3 to 11.2 seconds then and 2 to 3 seconds after the restart, with no code change. This points to load on the computer, not a product defect. Limits and assertions were not changed.

## Performance

10,000 products and 99,800 history entries in one business, plus a second business. Every checked list and history plan used an index without sorting. Times are 95th percentile milliseconds on this computer and do not predict production capacity.

| Request | One at a time | Ten at once |
|---|---:|---:|
| Stock list | 114 | 185 |
| In stock | 138 | 438 |
| Zero | 95 | 310 |
| Not recorded | 181 | 686 |
| Low-stock alerts | 112 | 753 |
| History | 118 | 288 |
| One product | 74 | 382 |
| Save an entry | 110 | 1371 |

Single requests, and normal pages under load, are limited to one second. Filtered lists and saves under load are reported without a limit. Saves for one business run one at a time by design. Measure both again before Sales.

## Security review

Read-through of the files in `backend/src/modules/inventory`. Business reads and writes are scoped to the signed-in business, and stock and history also to its outlet. Each route declares its permission and consumes a rate limit. Current authorization is checked again inside each transaction. The stock balance, entry, history, activity record and receipt share one transaction. Repeating a request key with different content, or as another person, is refused. No finding.

The supporting Products and Settings services were not read again. The automated cases for two businesses, logout, reset, and outlet and membership changes passed. Registry audits were not repeated and belong to stage 044.

## Failed and interrupted runs

| Run | Cause | Outcome |
|---|---|---|
| Image cases, 4 failures, then 8 failures, on Chromium and WebKit | Test setup. The private folder was inside the system temporary directory, then allowed files to inherit execute permission. The server refused both, as designed | Folder corrected and checked against the storage code. 12 of 12 passed |
| Regression stopped during Inventory 041, after 28 passing results | The computer ran low on memory. No test had failed | Test database restarted. Inventory repeated in full, then the remaining checks |

## Limits

- Not run: 006 cases `A:` and `H:` and the authentication file that depends on `A:`. The journey ran on Chromium only.
- Screen readers, physical devices and native browser zoom are unverified. No accessibility conformance is claimed.
- Specialist review of valuation, rounding and input credit remains open.
- Atlas is on 008, so stock cannot be recorded there until stage 044.
