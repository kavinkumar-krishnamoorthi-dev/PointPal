# PointPal Product Management Angular implementation

25 December 2026 IST · v0.5.0 · Prompt 035 · Local evidence for owner review

[Design](PRODUCT-MANAGEMENT-DESIGN-v0.5.0.md) · [Tracker](PRODUCT-MANAGEMENT-IMPLEMENTATION.md) · [Backend record](PRODUCT-MANAGEMENT-BACKEND-IMPLEMENTATION.md) · [Operation trace](../API-traceability.md#product-management-design-trace)

## Screens

| Path | Behavior |
|---|---|
| /products | Active or archived list. Search by name, SKU prefix or exact barcode. Filter by type, category and, for GST sellers, tax set or not set. Shows inherited wholesale prices, GST basis and tax state. No stock |
| /products/new, /products/:id/edit | Item, prices, tax and stock alert groups. Type decides the units, the HSN or SAC label and whether an alert level applies. GST basis starts from Settings or stays empty |
| /products/:id | Details, Edit, Activity, Archive and Restore. Type and unit show as locked after first use |
| /products/:id/activity | Time, action, actor and changed field names. Import label ready for stage 036 |

- GST fields are hidden from non-GST sellers. Stored values are left alone, except that changing the type also clears a hidden HSN/SAC code that would no longer fit.
- The form waits for current Settings before it opens. After a 422 reply it reads them again, because registration may have changed.
- Assigning the first tax category shows a warning on the form and asks for confirmation on save, using the approved text.
- A repeated SKU keeps the draft and marks the field. A repeated barcode opens a review.
- If a product is used while it is being edited, the saved type and unit return and lock.
- Amounts stay exact decimal strings. They are never converted to JavaScript numbers.
- The Settings tax page now explains that product tax categories can hold the registration lock.

## Shared code

The Customer editor held the draft, conflict, duplicate review and save recovery logic. It moved to `frontend/src/app/features/records` and `core/records` so that Customers and Products use one copy. Customer templates, text and tests were not changed. The Customer browser suite passed before any Product screen was added.

## Results

| Check | Result |
|---|---|
| Application, Jasmine and browser-test type checks | Passed |
| Angular unit tests | 139 of 139, including 11 new |
| Production build | Passed. 366.23 kB initial. Product route 38.20 kB |
| Chromium full suite | 69 of 69 |
| Firefox full suite | 69 of 69 |
| WebKit full suite | 69 of 69 |

The 69 browser cases are 60 existing and 9 new. All ran on migration 008 with the real local API. Tests cover 320, 768, 1100 and 1440 pixel widths, 200% text size, keyboard use and focus return.

## Corrections during the stage

- The first Product browser run passed 5 of 8. Two failures were test selectors. The third expected a real sign-out after a simulated 401. The tests were corrected and the signed-out check became its own case.
- A Chromium path override stopped the unit test runner from starting. It passed with the default installed Chrome.
- During the owner trial, a portal whose server has no product service showed "This product is unavailable" for the whole list. The list now says that products are not available on this server yet.
- The filter buttons were moved to their own row after a visual review.

## Approval

The owner replied "Products approved" on 25 December 2026 IST. The local trial database held no products or product events when checked afterwards. Hands-on testing by the owner is therefore not evidenced and should be completed in stage 037.

## Limits

- The lock that starts during an edit is tested with a simulated reply. The backend suite covers the real rule.
- Screen readers, physical devices and native browser zoom were not tested. No accessibility conformance is claimed.
- CSV import is not included and no import button is shown.
- Atlas is on 007, so product operations are not available there.

## Reproduction

Build the backend and the `browserTest` frontend. From `frontend/`, set NODE_ENV=test and set POINTPAL_016_ISOLATED, POINTPAL_017_ISOLATED, POINTPAL_020A_ISOLATED, POINTPAL_029_ISOLATED and POINTPAL_035_ISOLATED to 1. Set POINTPAL_020A_TEST_ROOT to a private folder outside the repository. Select the engine with POINTPAL_BROWSER_ENGINE, then run `node test/browser/run.cjs`. This mode builds a new empty 008 database and uses ports 3349 and 4349. The owner trial portal uses 3339 and 4339.
