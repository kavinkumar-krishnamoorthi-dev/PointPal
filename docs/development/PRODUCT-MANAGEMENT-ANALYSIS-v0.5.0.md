# PointPal v0.5.0 Product Management analysis and plan

25 December 2026 IST · Prompt 032 · Analysis only. No code, contract or database change. **The owner approved P01–P08 as recommended on 25 December 2026.** The [design](PRODUCT-MANAGEMENT-DESIGN-v0.5.0.md) and [tracker](PRODUCT-MANAGEMENT-IMPLEMENTATION.md) govern from Prompt 033. The text below is the analysis as approved.

Deliver a product and service catalog that future invoices, purchases and stock can rely on. The owner selected Products as the next module on 25 December 2026.

## 1. Baseline

Baseline `main` at `b005daa`. Sources are [FRD §3.5](../FRD.md#35-products), [DDD §4.7](../DDD.md#47-products), LLD rows PRD-01 to PRD-03, the [OpenAPI contract](../openapi.yaml) and current code. No live data was inspected.

| Area | Today | Consequence |
|---|---|---|
| Screens | `/products` is a placeholder | New list, detail, form and activity screens |
| API | Eight product operations are drafted as `planned`. `ProductsRead` and `ProductsWrite` permissions exist. The module has no operations | The drafts lack closed query rules, clear-field semantics, idempotency, restore and activity. Refine them before coding |
| Database | `products` has a schema and three indexes from the foundation. Its server validator was deferred to this module | A strict validator is mandatory before any write |
| Tax | `taxCategoryId` points to a Settings tax category. No other field states whether a price includes GST | See P03, P04 and P05 |
| Stock | Inventory is not built | See P02 |
| Readiness | Settings and Customers accept only migration states 006 and 007 | Migration 008 must extend both checks, or those modules return 503 after the upgrade |

## 2. Findings that affect the business

1. **A tax category on any product locks GST registration changes.** [fiscal-use.ts](../../backend/src/modules/settings/fiscal-use.ts) blocks a registration change when any product, active or archived, has a tax category. This follows the approved Settings rule on unresolved product tax dependencies. Owners need a clear warning.
2. **A price is ambiguous for GST sellers.** Settings holds one inclusive or exclusive preference for future drafts. If it changes, every stored price would silently change meaning. FRD FR-BS-05 left product choices to a later contract review, which is now.
3. **Current stock cannot be shown yet.** FR-PRD-03 asks for it, but no stock records exist. Showing zero would be false.
4. **Units are free text.** "pc", "PCS" and "piece" would become three units and break later stock and tax reports.

## 3. Decisions for the owner

| ID | Question | Recommendation | Consequence |
|---|---|---|---|
| P01 | What is in v0.5.0? | Add, edit, search, filter, archive, restore and activity. Build CSV import last, as its own stage | The catalog can be reviewed before import. Import can move to a later release without affecting the rest |
| P02 | How should stock appear? | Leave stock out until Inventory is built. Keep the low-stock threshold for goods as a setting with no alerts | Amends FR-PRD-03 for this release. No false zero |
| P03 | Keep the GST registration lock? | Keep it. Warn before the first tax category is assigned and explain that clearing the category from every product removes this cause | Safest for tax records |
| P04 | Must products have a tax category and HSN/SAC? | Optional when saving. Show "Tax not set" for GST sellers. Invoicing will require them later. Hide both tax choices from non-GST sellers and reject a category from them | Owners can build a catalog first. HSN/SAC gets a format check only, not verification |
| P05 | Do prices include GST? | Store "includes GST" or "excludes GST" on each product for GST sellers, starting from the Settings preference. The owner must choose if there is no preference | Adds one field. Later Settings changes never alter existing prices |
| P06 | Which units? | A fixed list: piece, pair, dozen, box, pack, bag, bottle, kilogram, gram, litre, millilitre, metre, square metre, hour and service. No conversions | Consistent reports. New units need a release. Tax unit codes need specialist review |
| P07 | What about duplicates? | Block a repeated SKU, ignoring letter case and including archived products. Warn on a repeated barcode and let the owner continue | SKU rule is already required. Some shops share a barcode between variants |
| P08 | Add MRP or product photos? | Leave both out. Neither is in the approved requirements | MRP matters for packaged retail goods, so review it before the Sales module. Both can be added later without changing existing products |

Specialist review stays open for HSN/SAC rules, tax unit codes and MRP obligations.

## 4. Proposed acceptance criteria

| ID | Covers | Outcome |
|---|---|---|
| PM-01 | Directory | Search by name, SKU or exact barcode. Filter by type, category, tax status and active or archived. Stable paging. Empty and failed states differ |
| PM-02 | Create and edit | Name, SKU, type, unit and retail price are required. Prices are zero or more, exact, with up to six decimals. A stale edit never overwrites |
| PM-03 | SKU | Two simultaneous creates with the same SKU produce one product |
| PM-04 | Pricing | An absent wholesale price shows as inherited from retail and is not copied. Price basis follows P05 |
| PM-05 | Goods and services | Services reject stock thresholds. Type and unit lock once a document or stock movement uses the product |
| PM-06 | Tax link | Only a category from the same business is accepted. The change is serialized with registration changes. The P03 warning appears |
| PM-07 | Barcode | A repeated barcode needs a fresh confirmation |
| PM-08 | Archive and restore | Archived products stay readable and cannot be chosen for new documents. Restore rechecks the barcode |
| PM-09 | Activity and privacy | Record action, time, actor and changed field names. Purchase cost appears only on detail, never in lists or activity |
| PM-10 | CSV import | Template, preview and row errors. One bad row stops the whole import. A retry creates no duplicates. Stock columns are rejected |
| PM-11 | Isolation | Another business cannot read, change, link or infer a product. Every operation is tested with real guarded requests |

## 5. Technical direction

- Reuse the Customer patterns for scoped transactions, optimistic versions, idempotency receipts, duplicate confirmation, encrypted cursors, activity and save recovery.
- Store prices as Decimal128 and exchange them as decimal strings. Never use floating point.
- Assigning or changing a tax category uses the existing `reserveFiscalUse` guard, without marking financial use.
- Migration `008-product-management-expand` adds the `products` validator, revised audit and receipt validators and the indexes that measured queries need. Existing products must pass a compatibility check first.
- Applying 008 to Atlas needs a new guarded target, temporary access and separate approval. Atlas still has no backup, so review that before the upgrade.
- CSV import treats files as untrusted. Set row and size limits in design, and keep spreadsheet formulas from running in any downloaded file.

## 6. Delivery stages

| Prompt | Stage | Done when |
|---|---|---|
| 032 | Analysis and plan | Owner decides P01–P08 |
| 033 | Design | FRD, HLD, LLD, DDD, OpenAPI and trace agree. 008 is designed |
| 034 | Database and backend | Migration, isolation, concurrency and recovery tests pass on isolated local data |
| 035 | Screens | List, form, detail, archive, restore and activity pass on three browsers |
| 036 | CSV import | PM-10 passes. Skip if deferred under P01 |
| 037 | Integrated testing and owner UAT | Regression, security and performance evidence recorded. Owner accepts |
| 038 | Release | Separately authorized |

Each stage needs the owner's go-ahead. None authorizes Atlas changes, publication or deployment.

## 7. Out of scope

Stock quantities, opening stock, valuation and alerts belong to Inventory. Invoices, purchases, discounts, price lists beyond retail and wholesale, variants, batches, expiry, serial numbers, barcode printing and exports are not included.
