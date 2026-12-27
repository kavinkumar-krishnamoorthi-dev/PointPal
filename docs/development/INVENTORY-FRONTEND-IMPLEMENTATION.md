# PointPal Inventory Angular implementation

26 December 2026 IST · v0.6.0 · Prompt 042 · Local evidence for owner review

[Design](INVENTORY-DESIGN-v0.6.0.md) · [Tracker](INVENTORY-IMPLEMENTATION.md) · [Backend record](INVENTORY-BACKEND-IMPLEMENTATION.md) · [Operation trace](../API-traceability.md#inventory-design-trace)

## Screens

| Path | Behavior |
|---|---|
| /inventory | Active goods with quantity, average cost, value, alert level and a Low mark. Search by name, SKU or barcode. Filter by category and stock state |
| /inventory/alerts | Goods at or below their level, with a note on what does not appear |
| /inventory/history | All entries, newest first. Filter by type and dates |
| /inventory/products/:id | Current stock and that product's history. Record opening stock, or Add stock and Remove stock |
| /inventory/products/:id/entry | Entry form, then a review of before, change and after, then Save |

- The first entry of a business shows the approved registration warning with Cancel and Continue. A zero cost asks for its own confirmation.
- Cost hints, the reference cost button and the GST credit warning follow the design and differ for GST and non-GST sellers.
- If stock changed after the review, the draft stays, current stock is shown and a new review is needed.
- An unknown save result can only be checked, or repeated with the same request key. Nothing is sent again automatically.
- Product lists and details show quantity only. Services show a dash. Archiving goods with stock explains why it is refused.
- The Settings tax page now says that stock entries lock registration permanently.
- Quantities and amounts stay exact decimal strings.

Text and number rules moved from Products to `features/records/input.ts`, so both modules use one copy. The browser runner gained an isolated 009 mode, `POINTPAL_041_ISOLATED=1`.

## Results

All browser runs used new empty 009 databases and the real local API.

| Check | Result |
|---|---|
| Application, Jasmine and browser-test type checks | Passed |
| Angular unit tests | 148 of 148, including 9 new |
| Production build | Passed. 366.24 kB initial. Inventory route 50.80 kB |
| Chromium | 76 of 76 in one run. Inventory 7 of 7 again after the focus correction. Cross-module journey 1 of 1, run alone |
| Firefox | 76 of 76 passed at least once, across smaller groups with reruns. No single clean full run |
| WebKit | 73 of 76 passed at least once, across smaller groups with reruns. **Three open failures** |

The 76 cases are 69 existing and 7 new. They cover 320, 768, 1100 and 1440 pixel widths, 200% text size, keyboard use and focus return.

**Open WebKit failures.** Logo upload, signature upload and preview timing failed in all three attempts. The image cases stop while waiting for the saved private image. The timing case measured 1,100 to 1,350 ms at the 95th percentile, against a limit of 1,000 ms. This stage did not change that code, and the cases pass on Chromium and Firefox. The computer had under 0.2 GB of free memory, which is a likely cause but not proven. Assertions and limits were not changed. Repeat them in stage 043 with enough free memory.

**Other failures that passed on rerun.** Firefox: one inventory case waited over five seconds for a message, then passed 6 of 6 repeats. One product case froze before its first step, then passed 3 of 3. One account case reached its time limit, then passed. WebKit: one product case waited too long after a save, then passed 3 of 3.

## Corrections during the stage

- WebKit does not focus a clicked button, so cancelling a confirmation lost the keyboard position. Focus now returns to Save entry.
- One new test left a page before the previous navigation had finished. It now waits for that page.
- Review and history spacing was corrected after a visual check.

## Environment

- The local test database stopped once for lack of memory. It held 369 leftover synthetic databases. Nothing was deleted. The container is stopped and a new empty one is in use.
- Several browser runs were stopped by memory limits or run time and were repeated in smaller groups.

## Limits

- The owner has not tried the screens yet.
- Screen readers, physical devices and native browser zoom were not tested. No accessibility conformance is claimed.
- Atlas is on 008, so stock cannot be recorded there until stage 044.

## Reproduction

Follow the [Products instructions](PRODUCT-MANAGEMENT-FRONTEND-IMPLEMENTATION.md#reproduction) and also set POINTPAL_041_ISOLATED to 1.
