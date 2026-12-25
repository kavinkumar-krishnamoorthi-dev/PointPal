# PointPal v0.5.0 Product Management design

25 December 2026 IST · Prompt 033 · Design review · [Analysis](PRODUCT-MANAGEMENT-ANALYSIS-v0.5.0.md) · [Migration 008](PRODUCT-MANAGEMENT-MIGRATION-DESIGN.md) · [Tracker](PRODUCT-MANAGEMENT-IMPLEMENTATION.md)

Design only. No runtime, database or Atlas change.

## 1. Decision register

The owner approved P01–P08 as recommended on 25 December 2026.

| ID | Approved outcome | Trace |
|---|---|---|
| P01 | Catalog, archive, restore and activity first. CSV import is the last functional stage and can move to a later release | PM-01–11 |
| P02 | No stock quantity until Inventory exists. Keep the low-stock threshold for goods without alerts | PM-01, PM-05 |
| P03 | Keep the GST registration lock. Warn before the first tax category is assigned | PM-06 |
| P04 | Tax category and HSN/SAC are optional on save. Show "Tax not set" to GST sellers. Hide both from non-GST sellers and reject a category from them | PM-02, PM-06 |
| P05 | Store on each product whether prices include or exclude GST | PM-04 |
| P06 | Fixed unit list without conversions | PM-02, PM-05 |
| P07 | Block repeated SKUs, including archived products. Warn on repeated barcodes | PM-03, PM-07, PM-08 |
| P08 | No MRP or photos | Exclusion |

Products belong to the business, not to an outlet. The requirements are in [FRD §11](../FRD.md#11-product-management), boundaries in [HLD §10](../HLD.md#10-product-management), service rules in [LLD §12](../LLD.md#12-product-management) and storage in [DDD §15](../DDD.md#15-product-management).

### Technical selections

These choices implement the approved decisions. The owner can change any of them at design review.

| Topic | Selection |
|---|---|
| Clearing the GST lock | An archived product also holds the lock and cannot be edited. The owner restores it, clears the category and archives it again. The warning says so |
| Price basis after registering for GST | Products created earlier have no basis and show "GST basis not set". The next edit must choose one. Archive and restore do not require it |
| Price basis after leaving GST | The stored basis stays unchanged but hidden and unused. It applies again if the business re-registers |
| Goods units | Goods cannot use `hour` or `service`. Services can use any unit |
| HSN/SAC format | Goods use 4, 6 or 8 digits and cannot start with 99. Services use 4 or 6 digits starting with 99. Specialist review is still required |
| Purchase cost | Indicative only and entered excluding GST. It never values stock |

## 2. Field contract

Check JSON types first. Trim text, normalize it to NFC, count Unicode code points and reject control characters, blank strings and unknown fields. Prices and quantities are decimal strings, never JSON numbers. Reject signs, exponents and extra leading zeros. Remove trailing zeros before comparing or storing. For PATCH, an omitted field stays unchanged and null clears an optional field.

| Field | Rule |
|---|---|
| name | Required, 1–200. `nameKey` collapses spaces and lowercases, as for customers. Repeated names are allowed |
| sku | Required, 1–64. ASCII letters, digits, single internal spaces and `. _ / -`. Starts and ends with a letter or digit. `skuNormalized` is the uppercase form. Unique per business across active and archived products |
| type | Required, `goods` or `service` |
| unit | Required, one of `piece`, `pair`, `dozen`, `box`, `pack`, `bag`, `bottle`, `kilogram`, `gram`, `litre`, `millilitre`, `metre`, `squareMetre`, `hour`, `service` |
| category | Optional, 1–100. Free text, with suggestions from existing products. `categoryKey` follows the name rule |
| barcode | Optional, 1–64. Starts with a letter or digit, then letters, digits and `. _ / + -`. Case-sensitive, with no check-digit claim |
| retailPrice | Required, 0 to 9999999999.999999 INR |
| wholesalePrice | Optional, same range. When absent, show the retail price as inherited and do not copy it. It may exceed retail |
| priceMode | `inclusive` or `exclusive`, applying to both selling prices. Required for a GST seller on create and edit. A non-GST seller cannot set it |
| indicativePurchaseCost | Optional, same range as prices. Returned on detail only |
| hsnSac | Optional, format as above |
| taxCategoryId | Optional. Must be a category of the same business that is not retired. A GST seller only |
| lowStockThreshold | Optional, 0 to 999999999.999. Goods only |
| id, version, active and metadata | Set by the server. No client tenant, outlet, actor or stock value |

Changing goods to service requires clearing the threshold in the same edit. `hsnSac` and `unit` must also suit the new type. An already linked category that later retires stays linked and shows "Tax category retired". Other edits remain possible.

## 3. Commands

| Intent | Preconditions | Committed effect |
|---|---|---|
| Create | New key, valid product, free SKU, barcode decision if needed | Active product at version 1, one event, 201 receipt |
| Update | Active, current version, barcode decision if the barcode changes | Next version, one event, 200 receipt. An edit with no change returns `changed:false` without an event |
| Archive | Active, current version, user confirmation | Archived, next version, one event |
| Restore | Archived, current version, confirmation, fresh barcode decision | Active with the same ID, next version, one event |

A barcode override adds one `product.duplicateOverride` event. The SKU stays reserved while a product is archived, so a restore cannot collide.

**Example.** `POST /products` accepts `{"sku":"TEA-250","name":"Assam Tea 250 g","type":"goods","unit":"pack","retailPrice":"180","priceMode":"inclusive"}` and returns `{"kind":"product","resultId":"000000000000000000000001","version":1,"changed":true}`. `PATCH` with `{"version":1,"wholesalePrice":"165.5"}` sets a wholesale price. A repeated SKU returns 409 `PRODUCT_SKU_EXISTS`.

## 4. Screens

Follow the Customer screens for theme, session loss, dirty-form protection, save recovery, conflict comparison and focus. Replace the placeholder with lazy routes and declare fixed paths before `:id`.

| Route | Content |
|---|---|
| /products | Add product. Active or Archived. Search by name, SKU or barcode. Filters for type, category and tax set or not set. Columns are name, SKU, category, unit, retail price, wholesale price (marked when inherited), GST basis and tax. No stock column. Import CSV appears only once stage 036 is delivered |
| /products/new and /products/:id/edit | Groups for item, prices, tax and stock alert level. Type drives the available units, HSN or SAC label and threshold. Tax group and GST basis appear for GST sellers only. The basis starts from the Settings preference, or empty when there is none |
| /products/:id | All fields, Edit, Activity and Archive or Restore. Type and unit show as locked once used |
| /products/:id/activity | Time, action, actor, changed field names and an "Imported from CSV" label where relevant |
| /products/import | Choose file, mode, preview, confirm and result |

**Tax category warning.** Show it when `taxCategoryAssigned` is false and the owner picks a category: "After you save this, you can't change your GST registration in Settings while any product has a tax category. To change it later, clear the tax category from every product. Restore archived products first." Offer Cancel and Continue. Other records can also hold the lock, so do not promise that clearing always releases it. Add product tax categories to the explanation Settings shows when a registration change is blocked.

Test keyboard use, screen-reader announcements, 200% zoom and 320 CSS pixels.

## 5. CSV import

Built in stage 036. The receipt and activity storage are included in 008, so import needs no second migration.

- **File.** UTF-8 with an optional BOM, comma-separated with standard quoting. At most 500 data rows and 512 KiB. The browser rejects invalid UTF-8 before upload.
- **Columns.** `sku`, `name`, `type`, `unit`, `category`, `barcode`, `retail_price`, `wholesale_price`, `price_includes_gst` (yes or no), `purchase_cost`, `hsn_sac`, `tax_category` and `low_stock_threshold`. The template has the header row only. Reject unknown and repeated columns, including any stock column.
- **Modes.** `create` rejects an existing SKU. `upsert` updates active products by SKU and creates the rest. An archived match is a row error.
- **Blank cells.** On update they leave the value unchanged. Import never clears a value.
- **Tax category.** Matched by exact name. No match, more than one match or a retired category is a row error. The import screen shows the P03 warning when it applies.
- **Preview.** Returns counts, up to 100 errors and up to 100 repeated-barcode warnings, with overflow flags. Row numbers match the spreadsheet, with the header as row 1. A clean preview returns a five-minute confirmation bound to the file, mode, seller state and matched product versions.
- **Commit.** Revalidate everything in one transaction. Any error or changed evidence stops the whole import with 409 `IMPORT_REVIEW_REQUIRED`. The same key returns the original result.
- **Spreadsheet damage.** Reject barcodes and SKUs in scientific notation such as `8.90123E+12`, and explain how to format the column as text. Lost leading zeros cannot be detected.
- **Safety.** Do not store the file, evaluate cells or write their content to logs. Any future download of product text must neutralize formulas.

## 6. Verification plan

| Group | Coverage |
|---|---|
| T01 | Search, filters, paging, equal names, altered and expired cursors |
| T02 | Create, edit, clearing, exact decimals, boundary values, stale versions |
| T03 | Parallel creates and edits on one SKU, archived SKU, letter case. A SKU clash is never treated as a repeated request |
| T04 | Wholesale inheritance, price basis for each registration state, unchanged prices after a Settings change |
| T05 | Goods and service rules, type and unit lock with synthetic stock and document rows |
| T06 | Foreign, retired and ambiguous categories, registration change racing a category assignment, lock from active and archived products |
| T07 | Barcode review, stale and substituted confirmations, restore |
| T08 | Isolation between two businesses, permissions, incomplete onboarding, logout and reset races |
| T09 | Receipts, lost responses, rollback after injected failures, activity privacy, no purchase cost in lists |
| T10 | Migration 008 and readiness for Settings, Customers and Products |
| T11 | Import limits, encoding, quoting, row errors, atomicity, replay and stale preview |
| T12 | Screens on three browsers, accessibility and session loss |
| T13 | List latency and query plans with a 10,000-product synthetic catalog |

## 7. Limits

Specialist review remains open for HSN/SAC rules, tax unit codes and MRP duties. Whether some units must be whole numbers is an Inventory and Sales decision. The threshold currently accepts three decimals for every unit.

## Revision history

25 December 2026 IST · Prompt 033 · First aligned design after approval of P01–P08.
