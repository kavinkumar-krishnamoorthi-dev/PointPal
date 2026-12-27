# PointPal v0.7.0 Suppliers and Purchases analysis and plan

27 December 2026 IST · Prompt 045 · Analysis only. No code, contract or database change. **The owner approved S01–S10 as recommended on 27 December 2026.** The text below is the analysis as approved.

Let a shop record what it buys, from whom, at what cost and what it still owes. Posting a purchase bill adds stock through the Inventory service delivered in v0.6.0. The owner asked for this analysis on 27 December 2026.

## 1. Baseline

Baseline `main` at `d8f59c7`. Sources are [FRD §3.4](../FRD.md#34-suppliers), [FRD §3.7](../FRD.md#37-purchases), [FRD §4](../FRD.md#4-cross-module-financial-rules), [DDD §7](../DDD.md#7-inventory-algorithm), the drafted [OpenAPI](../openapi.yaml) operations and current code.

| Area | Today | Consequence |
|---|---|---|
| Screens | `/suppliers` and `/purchases` are placeholders | New supplier list and form, bill list, bill entry, bill detail and payment screens |
| API | 17 operations are drafted as `planned`. Supplier and purchase permissions exist | Drafted bill lines carry no tax rate, received date or input credit choice. Retry behavior needs design |
| Database | `suppliers`, `purchases`, `supplierPayments`, `purchaseReturns` and `documentBalances` have schemas and indexes but no server validators | Strict validators are mandatory before any write |
| Inventory | One service writes stock. It handles only single-product entries typed by the owner, and the 009 rules refuse a purchase entry | The service and its rules must be extended, not copied |
| Customers | Contact details, GSTIN checks, duplicate review, archive and activity are finished | Suppliers can reuse the same patterns |

Already approved: weighted average cost, no negative stock, posted records are never edited or deleted, drafts have no stock or payable effect, exact paise totals, supplier details copied onto the posted bill, and one bill number per supplier per financial year.

## 2. Findings that affect the business

1. **PointPal's tax rates cannot price an older supplier bill.** A tax rate can only start today or later ([tax-rate.service.ts](../../backend/src/modules/settings/tax-rate.service.ts)). A bill dated last week may have no matching rate. A shop without GST has no rates at all, but still pays GST to suppliers. The bill must therefore carry the rate printed on it. See S04.
2. **There is no way to undo a posted bill.** The database knows only draft and posted. Returns alone do not fix a bill entered by mistake. See S02.
3. **A bill's date and the day goods arrive can differ.** Stock entries cannot be dated before a product's latest entry. With a single date, a bill that arrives late could not be posted. See S06.
4. **A purchase needs opening stock first.** Today every product refuses other entries until opening stock is recorded. A shop buying a new product would have to record an opening of zero first. See S05.
5. **The paper bill may not match a calculated total.** Suppliers round differently and add freight or packing. The amount owed must match the paper bill. See S07.
6. **Purchases also lock GST registration.** Posting the first bill locks it permanently, as stock entries do. An unposted draft blocks the change too, until it is discarded.
7. **Claiming input credit is a tax decision.** It changes both cost and the GST report. The FRD says PointPal must not assume it. See S04.

## 3. Decisions for the owner

| ID | Question | Recommendation | Consequence |
|---|---|---|---|
| S01 | What is in v0.7.0? | Suppliers, purchase bills, payments to suppliers, amounts owed, and cancelling a wrong bill. Purchase returns and supplier refunds follow in v0.8.0 | A full milestone that is useful on its own. Until v0.8.0, goods sent back cannot be recorded as a return |
| S02 | How is a wrong bill corrected? | Cancel the whole bill with a reason, then enter it again. Refuse if any payment on it is still active, or if the stock is no longer there. Remove stock at the current average cost and show any difference | Both the bill and its cancellation stay in the history. If some goods are already used, the bill stays until returns arrive |
| S03 | How are suppliers recorded? | As customers are: name required, optional phone, email, address, notes and payment days. Types are GST registered, composition and unregistered. GSTIN is required for the first two. Warn about possible duplicates | Familiar screens. Adds composition, which customers do not offer |
| S04 | How is GST entered? | Type the GST rate printed on the bill for each line. PointPal splits it into CGST and SGST, or IGST, from the two states. A GST shop must choose for each bill whether the GST is claimable, with exceptions by line. Claimable GST stays out of cost, and all other GST is included. No GST from composition or unregistered suppliers. Refuse reverse charge and cess | Matches the paper bill for both kinds of shop. Bills with reverse charge or cess cannot be entered yet |
| S05 | Can a purchase be a product's first stock entry? | Yes. The product then starts from zero, and opening stock can no longer be recorded for it. Warn before posting when a goods line has no recorded stock | Changes the v0.6.0 rule. A shop with uncounted goods on the shelf must record opening stock first |
| S06 | Which dates are used? | A bill date and a goods received date, the same by default. The bill date sets the financial year and due date. The received date sets the stock entry. Neither can be in the future, and received cannot be before the product's latest stock entry | Late paperwork can still be entered, with a later received date |
| S07 | How does the total match the paper bill? | Line discounts and one bill discount. Enter freight and packing as service lines, which add to the amount owed but not to stock cost. Allow a round-off of up to ₹1 either way | The amount owed matches the supplier's bill. Product cost excludes freight in this version |
| S08 | How do payments work? | Record full or part payments against one bill: cash, UPI, card, bank transfer or other. No overpayment, advance or single payment across several bills. Correct a mistake with a reversal | Simple and exact. A lump-sum payment is entered bill by bill |
| S09 | How are drafts handled? | Save, edit and discard drafts. Post only after a review of stock, cost and amount owed. Up to 100 lines per bill, and a product may appear more than once | Long bills can be finished later. An open draft blocks a GST registration change |
| S10 | Are bill photos attached? | Not in v0.7.0 | Keep the paper bill. Private file storage for purchases needs its own security design |

**Specialist review stays open** for input credit rules, GST on discounts and freight, rounding, and cancelling a bill after its tax period. Bills entered in v0.7.0 must not be used for tax filing before that review.

## 4. Proposed acceptance criteria

| ID | Covers | Outcome |
|---|---|---|
| PU-01 | Suppliers | Add, find, edit, archive and restore. An archived supplier cannot be used on a new bill. Old bills never change |
| PU-02 | Drafts | Saving, editing and discarding a draft changes no stock and no amount owed |
| PU-03 | Posting | A bill for 10 units adds 10 units once. Any failure changes nothing |
| PU-04 | Cost | 10 at ₹100 plus 10 at ₹140, before claimable GST, gives 20 at ₹120 |
| PU-05 | GST in cost | 10 at ₹100 plus 18% GST costs ₹100 each when claimable and ₹118 each when not |
| PU-06 | GST split | Same state gives CGST and SGST or UTGST. Different states give IGST. Components always add up to the bill |
| PU-07 | Exactness | Line amounts, discounts and round-off equal the bill total to the paisa. Stock value equals the line cost, even when the unit cost does not divide evenly |
| PU-08 | Duplicates | The same supplier, bill number and financial year posts once, ignoring letter case and spaces. A cancelled bill's number can be used again |
| PU-09 | Payments | ₹400 on a ₹1,000 bill leaves ₹600 owed. Two simultaneous payments cannot overpay. A reversal restores the amount |
| PU-10 | Cancellation | Removes the stock and the amount owed once. Refused with active payments or insufficient stock |
| PU-11 | Amount owed | Each supplier's balance equals the sum of its bills, payments and reversals. Overdue follows the due date in India time |
| PU-12 | Retry safety | A lost response or repeated request posts one bill, one payment or one cancellation |
| PU-13 | Races | Archiving a product or supplier, a registration change, or another stock entry cannot race a posting |
| PU-14 | Isolation | Another business cannot read, change or infer suppliers, bills or payments. Every operation is tested with real guarded requests |

## 5. Technical direction

- Extend the internal stock service to post a line from its exact cost, not from a rounded unit cost, and to accept several lines in one transaction. Purchases never writes stock collections.
- Post the bill, stock, amount owed, activity and receipt in one transaction. Lock products in a fixed order. Reserve financial use so a registration change cannot race.
- Keep GST and discount arithmetic in one exact module that Sales can reuse. Store the full tax result on the posted bill and never recalculate it.
- Update `documentBalances` on every posting, payment, reversal and cancellation, so simultaneous payments serialize.
- Share supplier screens and checks with Customers where the rules are the same.
- Migration `010` adds validators for suppliers, purchases, supplier payments and document balances. It extends the stock history, activity and receipt rules, and adds the received date and cancelled state. It must refuse unexpected existing records. `purchaseReturns` keeps waiting for v0.8.0.
- Every module accepts only known migration states, so 010 must extend each check. v0.6.0 will not run on a 010 database, and the portal must stop during the upgrade.
- **Measure posting early.** A single stock entry took 110 ms at the 95th percentile on the development computer. A 100-line bill cannot simply repeat that work 100 times. The FRD target for issuing a document is under 2 seconds. Batch the reads and writes, and lower the line limit if the target is missed.

## 6. Delivery stages

| Prompt | Stage | Done when |
|---|---|---|
| 045 | Analysis and plan | Owner decides S01–S10 |
| 046 | Design | FRD, HLD, LLD, DDD, OpenAPI and trace agree. 010 is designed |
| 047 | Suppliers: database, backend and screens | Supplier tests pass on isolated local data and three browsers |
| 048 | Purchases: backend | Tax, costing, posting, payment, cancellation, concurrency and isolation tests pass. Posting time measured |
| 049 | Purchases: screens | Bill entry, review, list, detail and payments pass on three browsers |
| 050 | Integrated testing and owner UAT | Regression, security and performance evidence recorded. Owner accepts |
| 051 | Atlas upgrade and release | 010 applied to Atlas and verified. Release separately authorized |

The owner asked on 25 December 2026 for every database change to be made in Atlas as well, so 010 for Atlas is part of this module. The Sandbox still has no backup. Decide again before 010, because bills and payments cannot be rebuilt from other records.

Each stage needs the owner's go-ahead.

## 7. Out of scope

Purchase returns, supplier refunds and credits, advances, payments across several bills, unpaid balances from before PointPal, purchase orders, goods received notes, freight spread into product cost, reverse charge, cess, imports, bill attachments, CSV, GST filing or reconciliation, payment gateways, and the dated GST registration change.
