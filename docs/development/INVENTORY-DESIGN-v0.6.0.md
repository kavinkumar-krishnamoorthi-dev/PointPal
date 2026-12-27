# PointPal v0.6.0 Inventory design

26 December 2026 IST · Prompt 040 · Owner approved 26 December 2026 · [Analysis](INVENTORY-ANALYSIS-v0.6.0.md) · [Migration 009](INVENTORY-MIGRATION-DESIGN.md) · [Tracker](INVENTORY-IMPLEMENTATION.md)

Design only. No runtime, database or Atlas change.

## 1. Decision register

The owner approved N01–N08 as recommended on 26 December 2026.

| ID | Approved outcome | Trace |
|---|---|---|
| N01 | Stock list, opening stock, add, remove, history and low-stock alerts. One product per entry. No CSV, stock-count sheets or transfers | IM-01–12 |
| N02 | Keep the permanent GST registration lock. Confirm before the first stock entry. Plan a dated registration change before real business use | IM-11 |
| N03 | Cost per unit when adding stock. GST sellers exclude claimable GST. Non-GST sellers include GST paid. Zero needs a confirmation. Never fill in the reference cost unasked | IM-03, IM-06 |
| N04 | Today or earlier, not before the product's latest entry, never in the future | IM-09 |
| N05 | A product with stock cannot be archived | IM-11 |
| N06 | Whole numbers for counted units, up to three decimals for measured units | IM-06 |
| N07 | Fixed reasons with an optional note. "Other" needs a note | IM-08 |
| N08 | In-app alerts at or below the level. None until opening stock is recorded. Show stock on product screens | IM-01, IM-10 |

Requirements are in [FRD §12](../FRD.md#12-inventory), boundaries in [HLD §11](../HLD.md#11-inventory), service rules in [LLD §13](../LLD.md#13-inventory) and storage in [DDD §16](../DDD.md#16-inventory).

### Technical selections

These choices implement the approved decisions. The owner can change any of them at design review.

| Topic | Selection |
|---|---|
| Opening stock of zero | Allowed, without a cost. It turns "Not recorded" into zero so alerts can start |
| First entry for a product | Must be opening stock. Add and Remove appear afterwards |
| Extent of the GST lock | The existing rule also blocks changes to the GSTIN and to the business or shop state. The warning names all of them |
| Review before saving | The server calculates the result and the screen shows it. If stock changed since the review, the save stops and the owner reviews again |
| Correcting a wrong quantity | Add or remove the difference with the reason "Count correction" |
| Correcting a wrong cost | Remove all the stock, then add it again at the right cost, both as "Count correction". Both entries stay in the history |
| Stock on product screens | Quantity and low-stock mark only. Cost and value appear only in Inventory |

## 2. Field contract

Apply the text and decimal input rules of the [Products design](PRODUCT-MANAGEMENT-DESIGN-v0.5.0.md#2-field-contract). Quantities and costs are decimal strings, never JSON numbers.

| Field | Rule |
|---|---|
| productId | Active goods product of the same business |
| kind | `opening`, `increase` or `decrease` |
| quantity | Up to 999999999.999. Greater than zero, except that opening accepts zero. Whole numbers only for piece, pair, dozen, box, pack, bag and bottle |
| unitCost | 0 to 9999999999.999999 INR. Required for an increase and for an opening above zero. Rejected for a decrease and for an opening of zero |
| reason | Increase: `found`, `countCorrection`, `other`. Decrease: `damaged`, `expired`, `lostOrStolen`, `ownUse`, `freeSample`, `countCorrection`, `other`. Rejected for opening |
| note | Optional, 1–200. Required when the reason is `other`. Never logged or copied to the audit record |
| businessDate | Valid date from 2000-01-01 to today in India, and not before the product's latest entry |
| version | Stock version shown at review. Zero when stock is not recorded |
| acknowledge | Required confirmations: `registrationLock` for the first stock entry of the business, `zeroCost` for a zero cost |
| id, sequence, average, value, actor and scope | Set by the server and rejected in the request |

On-hand quantity cannot exceed 999999999.999, and stock value cannot exceed 999999999999999.999999 INR. An entry that would pass either limit is refused.

## 3. Costing

Q is quantity on hand and V is stock value.

| Entry | Effect |
|---|---|
| Opening, increase | Add quantity × unit cost, rounded to six places, to V. Add quantity to Q |
| Decrease, part of the stock | Remove quantity × V ÷ Q from V. Calculate it in one step and round once to six places. Never multiply by the rounded average |
| Decrease, all of the stock | Remove all of V, so quantity and value both become exactly zero |
| Average cost | V ÷ Q rounded to six places for storage and display. Zero when Q is zero |

Round half up, subject to specialist approval. Calculate with integers scaled to three places for quantity and six for value. This replaces the `decimal.js` mention in DDD §2 for this module, because that package is not installed and is not needed. History stores the exact signed change, so its sum always equals the balance.

**Worked example.** Three units at ₹10 plus three at ₹11 gives 6 units, ₹63 and an average of ₹10.50. Removing 4 removes ₹42 and leaves 2 units worth ₹21. Removing the last 2 leaves zero.

## 4. Commands

| Intent | Preconditions | Committed effect |
|---|---|---|
| Opening | Active goods, nothing recorded, acknowledgements | Balance and first history entry, 201 receipt |
| Increase | Active goods, recorded, current version | New balance and next history entry, 201 receipt |
| Decrease | As above, with enough stock | As above |

`POST /inventory/adjustments` accepts `{"productId":"000000000000000000000001","kind":"decrease","quantity":"2","reason":"damaged","businessDate":"2026-12-26","version":3}` and returns `{"kind":"stock","resultId":"000000000000000000000002","productId":"000000000000000000000001","sequence":4}`. There is no edit or delete.

## 5. Screens

Follow the Product screens for theme, session loss, unsaved changes, save recovery and focus. Replace the placeholder with lazy routes.

| Route | Content |
|---|---|
| /inventory | Active goods with SKU, unit, quantity, average cost, value, alert level and a Low mark. Search by name, SKU or barcode. Filters for category and stock: all, in stock, zero or not recorded |
| /inventory/alerts | Products at or below their level. Explains that products without a level or without opening stock do not appear |
| /inventory/history | All entries, newest first. Filters for type and dates |
| /inventory/products/:id | Current stock, history of that product, and Record opening stock, or Add stock and Remove stock |
| /inventory/products/:id/entry | Entry form, then a review with before, change and after, then Save |

On `/products`, goods show their quantity or "Not recorded", and services show a dash. The product page links to its stock. Archive explains when stock blocks it.

**First stock entry warning.** "After you save your first stock entry, you can't change your GST registration, GSTIN, business state or shop state in PointPal. This can't be undone. If you plan to register for GST soon, do that first." Offer Cancel and Continue.

**Cost hint.** GST sellers see "Cost for one unit, without GST you can claim back." Non-GST sellers see "Cost for one unit, including GST you paid." If the product has a reference cost, offer a "Use reference cost" button. For a non-GST seller, warn that the reference cost was entered without GST.

**Loss reasons.** For damaged, expired, lost or stolen, own use and free sample, GST sellers see "This may affect GST credit you claimed. PointPal does not calculate it. Ask your tax adviser."

Test keyboard use, screen-reader announcements, 200% zoom and 320 CSS pixels.

## 6. Verification plan

| Group | Coverage |
|---|---|
| T01 | List, filters, paging, zero against not recorded, altered and expired cursors |
| T02 | Opening once, opening of zero, parallel openings, entry before opening |
| T03 | FRD costing examples, rounding, full removal, limits, and random sequences checked against an independent exact calculation |
| T04 | Parallel removals of the last unit, stale review, insufficient stock |
| T05 | Whole and decimal units, reasons, notes, cost rules and acknowledgements |
| T06 | Future dates, dates before the latest entry, and the change of day in India |
| T07 | Races between a first entry and an archive, unit change, type change or registration change |
| T08 | Isolation between two businesses, permissions, incomplete onboarding, logout and reset races |
| T09 | Receipts, lost responses, rollback after injected failures, no quantity, cost or note in audit records or logs |
| T10 | Migration 009 and readiness for Settings, Customers, Products and Inventory |
| T11 | Alerts at, above and below the level, a changed level, zero level and restocking |
| T12 | Screens on three browsers, accessibility and session loss |
| T13 | Latency and query plans with 10,000 products and 100,000 history entries |

## 7. Limits

Specialist review remains open for stock valuation, rounding and input credit on lost, damaged or gifted goods. Every stock entry briefly locks the business settings record, so entries for one business run one at a time. That suits one owner. Measure it again before Sales.

## Revision history

26 December 2026 IST · Prompt 041 · Backend implemented locally. The [backend record](INVENTORY-BACKEND-IMPLEMENTATION.md) lists two technical differences.

26 December 2026 IST · Prompt 040 · First aligned design after approval of N01–N08.
