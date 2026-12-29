# PointPal v0.7.0 Suppliers and Purchases design

27 December 2026 IST · Prompt 046 · Owner approved 27 December 2026 · [Analysis](PURCHASES-ANALYSIS-v0.7.0.md) · [Migration 010](PURCHASES-MIGRATION-DESIGN.md) · [Tracker](PURCHASES-IMPLEMENTATION.md)

Design only. No runtime, database or Atlas change.

## 1. Decision register

The owner approved S01–S10 as recommended on 27 December 2026.

| ID | Approved outcome | Trace |
|---|---|---|
| S01 | Suppliers, bills, payments, amounts owed and cancellation. Returns and supplier refunds follow in v0.8.0 | PU-01–14 |
| S02 | Cancel a whole wrong bill with a reason, then enter it again. Refuse with an active payment or missing stock. Remove stock at current average cost and show the difference | PU-10 |
| S03 | Suppliers follow the customer pattern, and add composition | PU-01 |
| S04 | Type the printed GST rate per line. Choose per bill whether GST is claimable, with line exceptions. Refuse reverse charge and cess | PU-05, PU-06 |
| S05 | A purchase can be a product's first stock entry, after a warning | PU-03 |
| S06 | Separate bill date and goods received date | PU-03, PU-11 |
| S07 | Line discounts, one bill discount, freight as service lines, round-off up to ₹1 | PU-07 |
| S08 | Full or part payments against one bill, corrected by reversal | PU-09 |
| S09 | Drafts, then review, then post. Up to 100 lines | PU-02, PU-03 |
| S10 | No bill photos | Excluded |

Requirements are in [FRD §13](../FRD.md#13-suppliers-and-purchases), boundaries in [HLD §12](../HLD.md#12-suppliers-and-purchases), service rules in [LLD §14](../LLD.md#14-suppliers-and-purchases) and storage in [DDD §17](../DDD.md#17-suppliers-and-purchases).

### Technical selections

These choices implement the approved decisions. The owner can change any of them at design review.

| Topic | Selection |
|---|---|
| Prices on the bill | Each bill is entered either without GST or with GST included, matching the paper bill. Discounts use the same basis |
| Bill discount | Shared across all lines, including freight, in proportion to their amounts. If the paper bill discounts only some lines, use line discounts |
| Shop without GST | GST can be entered as printed, or marked "Not shown on the bill". Either way it becomes part of the cost |
| Claimable choice | Starts empty. The screen applies one answer to every taxable line and allows exceptions. Nothing is assumed |
| Due date | Filled from the supplier's payment days and can be changed. A bill without a due date never becomes overdue. A bill is overdue from the day after its due date |
| Payment dates | From the bill date to today, and not before the last payment, reversal or bill date already recorded on that bill |
| Cancellation date | Not before the bill's own dates, its last payment event, or the latest stock entry of any product on it |
| Archived supplier | Cannot be used on a new or posted draft. Existing bills can still be paid, reversed or cancelled |
| Discarding a draft | Deletes it. Only the fact that a draft was discarded stays in the internal audit record |
| Stock history | One entry per bill line when posting. One entry per product when cancelling |

## 2. Field contract

Supplier fields follow the [customer field rules](CUSTOMER-MANAGEMENT-DESIGN-v0.4.0.md#2-field-contract) with these differences.

| Field | Rule |
|---|---|
| registrationType | regular, composition or unregistered. GSTIN and state are required for the first two, and GSTIN is refused for the last |
| address | One address. Its state must match the supplier's state when both exist |
| paymentDays | Optional, 0–365. Zero means due on the bill date |

There is no customer kind, price tier or shipping address.

**Bills.** Quantities, prices and amounts are decimal strings. Amounts are whole paise.

| Field | Rule |
|---|---|
| supplierId | Active supplier of the same business |
| billNumber | 1–50 characters, kept as typed. Duplicates are compared in upper case without spaces |
| billDate | 2000-01-01 to today in India. Sets the financial year, April to March, stored as `2026-27` |
| receivedDate | 2000-01-01 to today, and not before the latest stock entry of any goods on the bill |
| dueDate | Optional, on or after the bill date |
| priceMode | `exclusive` or `inclusive` of GST, for the whole bill |
| lines | Up to 100. At least one to post. The same product may repeat |
| quantity | Above zero, up to 999999999.999. Whole numbers for counted units, as in Inventory |
| unitPrice | 0 to 9999999999.999999 INR |
| discountMinor | Optional. Not more than the line amount |
| gst | Treatment `taxable`, `exempt`, `nil`, `nonGST` or `notCharged`. Rate above 0 and up to 100 for taxable only |
| gst.claimable | Required for a taxable line when the shop is GST registered. Refused otherwise |
| billDiscountMinor | Optional. Not more than the sum of the lines after line discounts |
| roundOffMinor | Optional, −100 to 100 paise. The total cannot fall below zero |

For a composition or unregistered supplier, `gst` is refused and every line is treated as `notCharged`. `notCharged` can be typed only by a shop without GST.

**Payments.** An amount above zero and not above the outstanding amount, a date, a method (cash, UPI, card, bank transfer or other) and an optional reference of 1–100. Cancellations and reversals need a reason of 1–200. References and reasons are never logged or copied to the audit record.

## 3. Calculation

Use whole paise and scaled integers. Round half up, subject to specialist approval. Calculate line by line, in this order.

1. Amount = quantity × unit price, rounded to the paisa. Subtract the line discount.
2. Share the bill discount in proportion to these amounts. Round each share down, then give the leftover paise to the largest remainders, earliest line first.
3. **Exclusive prices.** The result is the taxable amount. In the same state, CGST and SGST are each half the rate, rounded separately, as bills print them. Otherwise IGST uses the full rate.
4. **Inclusive prices.** Taxable = result ÷ (1 + rate), rounded. GST is the remainder, so the line never drifts from the printed price. If it splits unevenly, CGST takes the extra paisa.
5. Bill total = taxable + GST + round-off.
6. Stock value of a goods line = taxable, plus its GST when not claimable. Add that exact value to stock. The unit cost shown in history is this value divided by quantity, and is never used to calculate the value.

Same state means the supplier's state equals the shop's state, which is the place of supply. UTGST replaces SGST when that state is Andaman and Nicobar, Chandigarh, Dadra and Nagar Haveli and Daman and Diu, Ladakh or Lakshadweep.

**Worked example.** A GST shop and supplier in the same state, prices without GST, bill discount ₹100, all GST claimable.

| Line | Amount | Discount share | Taxable | CGST | SGST | Line total | Stock value |
|---|---|---|---|---|---|---|---|
| 10 bags at ₹1,000, 5% | 10,000.00 | 89.29 | 9,910.71 | 247.77 | 247.77 | 10,406.25 | 9,910.71 |
| 3 boxes at ₹333, 18% | 999.00 | 8.92 | 990.08 | 89.11 | 89.11 | 1,168.30 | 990.08 |
| Freight ₹200, 18% | 200.00 | 1.79 | 198.21 | 17.84 | 17.84 | 233.89 | None |
| Total | 11,199.00 | 100.00 | 11,099.00 | 354.72 | 354.72 | 11,808.44 | 10,900.79 |

The paper bill says ₹11,808, so the round-off is −44 paise. Three boxes average ₹330.026667 each, but their stock value stays exactly ₹990.08. If the GST were not claimable, the boxes would enter stock at ₹1,168.30.

**Cancelling.** For each product, remove the bill's quantity at the current average, using the Inventory rule. Difference = value the bill added − value removed. It is recorded on the cancellation and is not posted as an expense.

**Amount owed.** Outstanding = bill total − payments + reversals, and zero once cancelled.

## 4. Commands

| Intent | Preconditions | Committed effect |
|---|---|---|
| Save or edit draft | Valid structure, known supplier and products, current version | Draft only, 201 or 200 |
| Discard draft | Draft, current version | Draft deleted, 200 |
| Post | No problems, reviewed total and versions unchanged, acknowledgements given | Bill, stock, amount owed, 200 |
| Pay | Posted, current balance version, amount within outstanding | Payment and new balance, 201 |
| Reverse payment | Not already reversed, current balance version | Reversal and new balance, 201 |
| Cancel | Posted, no active payment, enough stock, reviewed difference unchanged | Cancelled bill, stock removed, amount owed zero, 200 |

Acknowledgements are `registrationLock` for the business's first financial entry, `startsStock` when a goods line has no recorded stock, and `zeroCost` when goods enter at no cost.

Paying ₹400 of a ₹1,000 bill sends `{"version":1,"amountMinor":"40000","date":"2026-12-27","method":"UPI"}` and returns `{"kind":"payment","resultId":"000000000000000000000002","purchaseId":"000000000000000000000001","version":2,"changed":true}`. Outstanding becomes ₹600.

## 5. Screens

Follow the Customer and Product screens for theme, session loss, unsaved changes, save recovery and focus.

| Route | Content |
|---|---|
| /suppliers, /suppliers/new, /suppliers/:id, /suppliers/:id/edit, /suppliers/:id/activity | As the customer screens. The list and detail also show the amount owed and overdue |
| /suppliers/:id/transactions (operation in 048, screen in 049) | Bills, cancellations, payments and reversals with a date range, linked to each bill |
| /purchases | Bills with supplier, number, dates, total, owed and status. Tabs for all, drafts, owed, overdue and cancelled. Filters for supplier, bill number and dates |
| /purchases/new, /purchases/:id/edit | Supplier, bill number, dates and price basis, then lines, then discount and round-off. Shows the calculated total beside "Total on the paper bill" and offers the round-off when they differ by ₹1 or less |
| /purchases/:id/review | Totals, GST split, stock and average cost before and after, problems linked to their field, and the required confirmations. Then Post |
| /purchases/:id | The bill as posted, its balance, payments and any cancellation. Actions: Record payment, Reverse, Cancel bill |

The paper total helps the owner check entry and is not saved. Save long bills as a draft from any point. A new supplier can be added in a separate page without losing a saved draft.

**First financial entry.** "After you post your first purchase bill, you can't change your GST registration, GSTIN, business state or shop state in PointPal. This can't be undone. If you plan to register for GST soon, do that first." Offer Cancel and Continue. A saved draft also blocks these changes until it is discarded.

**No recorded stock.** "These products have no stock recorded: [names]. Posting starts them from zero and adds this bill. If you already have some on the shelf, record opening stock first. You can't record it afterwards." Offer Go back and Post anyway.

**Claimable GST.** "Can you claim back the GST on this bill? If you're not sure, ask your tax adviser. This changes your stock cost." Options: Yes, all of it. No. Different for some lines.

**Unsupported bills.** Beside GST: "PointPal can't record bills with reverse charge or cess yet."

**Cancel bill.** "This removes the stock and the amount owed. The bill stays in your history as cancelled. This can't be undone." When the difference is not zero, add: "Your average cost has changed since this bill. The stock leaving is worth ₹[removed], and the bill added ₹[added]." For a bill with claimed GST, add: "Ask your tax adviser if you already claimed GST on this bill."

**Refused cancellation.** With payments: "Reverse the payments on this bill first." Without enough stock: "Some of these goods have already left your stock, so this bill can't be cancelled."

Test keyboard entry of a 100-line bill, screen-reader announcements, 200% zoom and 320 CSS pixels.

## 6. Verification plan

| Group | Coverage |
|---|---|
| T01 | Supplier create, edit, archive, restore, search, duplicate review, activity and paging |
| T02 | Supplier registration, GSTIN, state and address rules, including composition |
| T03 | Draft save, edit, discard and incomplete drafts. No stock or amount owed changes |
| T04 | Calculation: the worked example, PU-04 and PU-05 values, inclusive and exclusive prices, IGST, SGST and UTGST, and random bills checked against an independent exact calculation |
| T05 | GST choices for each shop and supplier type, refused combinations, claimable exceptions |
| T06 | Posting: goods, services, repeated products, first stock entry, acknowledgements, stale review, rollback after injected failures at each write |
| T07 | Dates: future, before the latest entry, due date, change of day in India and change of financial year |
| T08 | Duplicate numbers with different case and spaces, two simultaneous posts, reuse after cancellation |
| T09 | Payments, reversals, overpayment, two simultaneous payments, date order |
| T10 | Cancellation: exact and changed average, all stock, insufficient stock, active payment, race with a payment or stock removal |
| T11 | Balances equal the sum of events for every bill and supplier. Owed and overdue lists |
| T12 | Receipts and lost responses for every command. No amounts, references or reasons in audit records or logs |
| T13 | Races with product archive, unit change, supplier edit or archive, registration change and stock entries |
| T14 | Isolation between two businesses, permissions, incomplete onboarding, logout and reset races |
| T15 | Migration 010, malformed rows refused by the database, and readiness of every existing module on 009 and 010 |
| T16 | Screens on three browsers, accessibility and session loss |
| T17 | Posting 1, 25 and 100 lines, ten simultaneous posts, and lists and query plans with 1,000 suppliers, 20,000 bills and 100,000 history entries |

**Posting target.** A 100-line bill posts within 2 seconds at the 95th percentile on the development computer. Measure it first in 048. If batching misses the target, stop and ask the owner before lowering the line limit.

## 7. Limits

Specialist review remains open for input credit, GST on discounts and freight, rounding, uneven inclusive splits and cancelling after a tax period. Bills entered in v0.7.0 must not be used for tax filing before that review. Everything in [analysis §7](PURCHASES-ANALYSIS-v0.7.0.md#7-out-of-scope) stays excluded.

## Revision history

27 December 2026 IST · Prompt 046 · First design after approval of S01–S10. The owner approved it, with its technical selections, on 27 December 2026.

27 December 2026 IST · Prompt 047 · Supplier transactions moved from 047 to 048 and 049, because no bills or payments can exist before then.
