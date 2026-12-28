# PointPal Purchases Angular implementation

28 December 2026 IST · v0.7.0 · Prompt 049 · Local evidence, accepted by the owner

[Tracker](PURCHASES-IMPLEMENTATION.md) · [Design](PURCHASES-DESIGN-v0.7.0.md#5-screens) · [Backend record](PURCHASES-BACKEND-IMPLEMENTATION.md) · [Operation trace](../API-traceability.md#suppliers-and-purchases-design-trace)

## Screens

| Path | Behavior |
|---|---|
| /purchases | Bills with supplier, dates, total, amount owed and status. Tabs for all, drafts, owed, overdue and cancelled. Filters for supplier, bill number and dates |
| /purchases/new, /purchases/:id/edit | Supplier, dates, price basis, up to 100 lines, discounts and round-off. Save a draft at any point once the supplier, bill number and dates are entered |
| /purchases/:id/review | GST split, stock and average cost before and after, problems with a Fix button for each, then the confirmations and Post |
| /purchases/:id | The bill, amount owed and payments. Record payment, Reverse and Cancel bill. For a draft: Edit, Review and Discard |
| /suppliers/:id/transactions | Bills, cancellations, payments and reversals with a date range, linked to each bill |

- A supplier or product counts only when it is chosen from the search list. A typed or scanned code followed by Enter chooses the only match.
- Enter moves from the product to the quantity, and from other text boxes to the next line. It adds a line at the end and never saves the bill.
- The due date follows the supplier's payment days until the owner changes it.
- The GST claim question starts empty and one answer covers every taxed line, unless the owner chooses "Different for some lines".
- GST is not asked for composition and unregistered suppliers. A shop without GST can choose "Not shown on the bill".
- The calculated total on the entry page is a guide, worked out with exact integers. The server calculates every saved, reviewed and posted amount. The browser tests compare both for five supplier and price combinations.
- An unknown save result can only be checked, or repeated with the same request key. Nothing is sent again automatically.
- If a draft was saved in another tab, the owner chooses which version to keep.
- Links to add a supplier or product open a new tab, so the bill stays open.
- Stock history now names purchase entries and links them to the bill. The tax settings page names purchase bills among the reasons for a registration lock.

## Contract correction

`PurchaseLine.unit` in the published contract listed only goods units. The API has always returned `hour` and `service` for services, so the contract was wrong and the API was right. The contract now lists both, and the 048 contract test covers a service line on a draft and a posted bill. Paths, operations and runtime code did not change.

## Results

All browser runs used new empty 010 databases and the real local API, one module at a time.

| Check | Result |
|---|---|
| Application, Jasmine and browser-test type checks | Passed |
| Angular unit tests | 174 of 174, including 18 purchase cases |
| Production build | Passed. 366.60 kB initial. Purchase route 84.29 kB |
| Purchases on Chromium, Firefox and WebKit | 8 of 8 on each. Chromium passed again on the final build |
| Inventory and Suppliers on the three browsers, final build | 7 of 7 and 8 of 8 on each |
| Settings, Customers and Products on Chromium, final build | 6 of 6, 11 of 11 and 9 of 10. One product case is skipped by its own condition |
| `npm.cmd run openapi:validate` | Passed. 111 operations, 92 paths, 196 schemas |
| Purchases backend tests (048) with the contract correction | 26 of 26 |

The purchase cases cover the full bill cycle with stored records checked separately, a 100-line bill entered by keyboard alone, two tabs, refused and repeated saves, a supplier change after review, filters and paging, 320 pixels, 200% text size, session loss and another business.

## Failures and corrections

- The first unit run had 2 failures of 173. One expected value was wrong. The other showed that the search box could lose typed text when it was not focused, so the order of two steps was changed.
- The first Chromium run had 4 failures of 8, all from test data: a wrongly calculated CGST amount, an unsupported test GSTIN state, a search term equal to the full name, and a wrong inventory address. The second had 1 failure from a wrong page address. All 8 then passed.
- One earlier start failed because the media folder name did not match the guarded pattern. No test ran.
- A visual check found the supplier filter slightly out of line. It was corrected.
- Review of the code found that a draft for a supplier without GST could keep a hidden "Not charged" answer after a change of supplier. It is now cleared, with a unit test.
- One combined regression run was stopped because the computer ran low on memory. Its contract tests and builds had finished. The browser part was repeated in small groups and passed.

## Limits

- The owner accepted this stage from the report. Hands-on results for these screens are not recorded.
- Screen readers, physical devices and native browser zoom were not tested. Enlarged text was tested at 200% in a 320-pixel window. No accessibility conformance is claimed.
- The full browser suite was not run in this stage. It belongs to stage 050.
- Atlas is on 009, so these screens show that purchases are unavailable there until stage 051.
- Specialist review of tax treatment and rounding is still open. Do not use these bills for tax filing before it.

## Reproduction

Follow the [Products instructions](PRODUCT-MANAGEMENT-FRONTEND-IMPLEMENTATION.md#reproduction), and also set POINTPAL_041_ISOLATED and POINTPAL_047_ISOLATED to 1. The media folder must be named `pp020a` followed by eight hexadecimal characters. Run `node test/browser/run.cjs purchases.spec.cjs`.
