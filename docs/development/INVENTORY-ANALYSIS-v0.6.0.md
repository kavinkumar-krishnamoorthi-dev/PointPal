# PointPal v0.6.0 Inventory analysis and plan

25 December 2026 IST · Prompt 039 · Analysis only. No code, contract or database change. **The owner approved N01–N08 as recommended on 26 December 2026.** The text below is the analysis as approved.

Deliver accurate stock quantity and value for goods, so that Purchases and Sales can post against it. The owner asked for this analysis on 25 December 2026.

## 1. Baseline

Baseline `main` at `754d947`. Sources are [FRD §3.8](../FRD.md#38-inventory), [FRD §4.2](../FRD.md#42-weighted-average-inventory), [DDD §7](../DDD.md#7-inventory-algorithm), the drafted [OpenAPI](../openapi.yaml) operations and current code. No live stock data exists.

| Area | Today | Consequence |
|---|---|---|
| Screens | `/inventory` is a placeholder | New stock list, stock entry, history and alert screens |
| API | Four operations are drafted as `planned`. `InventoryRead` and `InventoryAdjust` permissions exist | The drafts use a category ID, but product categories are text. Query rules, receipts and retry behavior need design |
| Database | `stockBalances`, `stockMovements` and `stockAdjustments` have schemas and indexes. Their server validators were deferred to this module | Strict validators are mandatory before any write |
| Products | Type and unit already lock when a stock record exists. Archive does not look at stock | See N05 |
| Readiness | Modules accept exact migration states up to 008 | Migration 009 must extend every check, or those modules return 503 |

Already approved: weighted average cost, no negative stock, three-decimal quantities, six-decimal costs, goods only, a linked history entry for every change, and one opening entry per product before any other movement.

## 2. Findings that affect the business

1. **The first stock entry permanently locks GST registration.** [fiscal-use.ts](../../backend/src/modules/settings/fiscal-use.ts) blocks a registration change when any stock movement or adjustment exists. Stock history can never be deleted, so this lock cannot be undone. A non-GST shop that records stock and later registers for GST could not switch in PointPal. The first invoice will cause the same lock. PointPal has no dated registration change yet.
2. **Cost depends on GST status.** A GST seller normally excludes GST they can claim back. A non-GST seller includes the GST they paid. The entry form must say which cost to enter.
3. **"No stock recorded" is not zero.** Every product starts without a stock record. Showing zero, or a low-stock alert, would be misleading.
4. **Some stock reductions can affect tax.** Lost, damaged or gifted goods may require a GST seller to reverse input credit. PointPal does not calculate this. It needs specialist review.
5. **Wrong entries cannot be edited or deleted.** The owner corrects them with another entry, so the form must show the result before saving.

## 3. Decisions for the owner

| ID | Question | Recommendation | Consequence |
|---|---|---|---|
| N01 | What is in v0.6.0? | Stock list, opening stock, add stock, remove stock, history and low-stock alerts. One product per entry. Leave out CSV, stock-count sheets and transfers | A shop with many products enters opening stock one by one. A file import can follow with the product import |
| N02 | Keep the permanent GST registration lock? | Keep it. Require a clear confirmation before the first stock entry. Plan a dated registration change before real business use | Safest for tax records. A shop expecting to register for GST soon should do so first |
| N03 | Which cost is entered? | Cost per unit, required when adding stock. GST sellers enter it without claimable GST. Non-GST sellers include GST paid. Allow zero after a confirmation. Never fill it in from the product's reference cost without the owner choosing it | Correct stock value for both kinds of shop |
| N04 | Can entries be backdated? | Allow today or an earlier date, but not before that product's latest entry. Never a future date | Follows the approved costing rule. Forgotten older entries use a later date and a note |
| N05 | Can a product with stock be archived? | No. The owner must bring stock to zero first | Changes the current Products rule. No hidden stock value |
| N06 | Can quantities have decimals? | Whole numbers for piece, pair, dozen, box, pack, bag and bottle. Up to three decimals for weight, volume, length and area | Prevents entries such as 2.5 bottles. Existing alert levels stay as saved |
| N07 | How are reasons recorded? | A fixed list plus an optional note. Adding: found, count correction, other. Removing: damaged, expired, lost or stolen, own use, free sample, count correction, other. "Other" needs a note | Consistent reports. Supports the later tax review |
| N08 | How do alerts and product screens behave? | Alert inside PointPal when stock is at or below the product's level. No email. No alert until opening stock is recorded. Show stock on product screens, with "Not recorded" where it applies | Completes the stock display deferred in v0.5.0 |

Specialist review stays open for input credit on lost, damaged and gifted goods, and for stock valuation.

## 4. Proposed acceptance criteria

| ID | Covers | Outcome |
|---|---|---|
| IM-01 | Stock list | Goods only. Quantity, unit, average cost, value and alert level. Zero and "Not recorded" differ. Search, filters and stable paging |
| IM-02 | Opening stock | Once per product and only before other movements. Two simultaneous attempts record one |
| IM-03 | Add stock | 10 at ₹100 plus 10 at ₹140 gives 20 at ₹120 |
| IM-04 | Remove stock | Uses the current average cost. Removing everything leaves a value of exactly zero |
| IM-05 | No negative stock | Two simultaneous removals of the last unit let only one succeed |
| IM-06 | Exactness | Quantity and value always equal the sum of the history. No floating point |
| IM-07 | Retry safety | A lost response or repeated request records one entry |
| IM-08 | History | Date, reason, person, change, cost and running balance. Entries cannot be changed or removed |
| IM-09 | Dates | Future dates and dates before the product's latest entry are refused. Dates follow India time |
| IM-10 | Alerts | Stock 3 with level 5 appears. Restocking to 6 clears it. A zero level alerts at zero |
| IM-11 | Product and tax rules | Services and archived products are refused. Archiving and registration changes cannot race a stock entry |
| IM-12 | Isolation | Another business cannot read, change or infer stock. Every operation is tested with real guarded requests |

## 5. Technical direction

- Post the adjustment, movement, balance, activity and receipt in one transaction. Refuse a stale balance version and retry with fresh values.
- Build one internal posting service with the costing rules. Purchases and Sales will reuse it instead of writing stock themselves.
- Use Decimal128 storage and exact decimal arithmetic. Keep any rounding remainder visible in the history.
- Touch the selected product in the same transaction so archive, type and unit changes cannot race. Call `reserveFiscalUse` so registration changes cannot race either.
- Reuse the shared list, form, activity, receipt and cursor components from Customers and Products.
- Migration `009` adds validators for the three stock collections, extends the audit and receipt validators, and adds only the indexes that measured queries need. It must refuse unexpected existing stock records.
- v0.5.0 will not run on a 009 database, so the portal must stop during the upgrade.

## 6. Delivery stages

| Prompt | Stage | Done when |
|---|---|---|
| 039 | Analysis and plan | Owner decides N01–N08 |
| 040 | Design | FRD, HLD, LLD, DDD, OpenAPI and trace agree. 009 is designed |
| 041 | Database and backend | Costing, migration, concurrency, isolation and recovery tests pass on isolated local data |
| 042 | Screens | List, entry, history and alerts pass on three browsers |
| 043 | Integrated testing and owner UAT | Regression, security and performance evidence recorded. Owner accepts |
| 044 | Atlas upgrade and release | 009 applied to Atlas and verified. Release separately authorized |

The owner asked on 25 December 2026 for every database change to be made in Atlas as well, so 009 for Atlas is part of this module. It keeps the guarded runner, dry-run and typed owner confirmation. Atlas has no backup. Take one before 009, because stock history cannot be rebuilt from other records.

Each stage needs the owner's go-ahead.

## 7. Out of scope

Purchases, sales, returns, suppliers, stock transfers, multiple outlets, batches, expiry dates, serial numbers, reservations, stock-count sheets, CSV, exports and automatic reordering.
