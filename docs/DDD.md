# PointPal | Detailed Database Design (DDD)
Version 1.0 — proposed technical baseline, 6 December 2026

## 1. Scope and authority
FRD v1.0 is approved subject to its open validations. This document supersedes the collection sketches in LLD v0.2. India, retail/wholesale, B2B/B2C, returns, no negative stock and weighted average are approved. New collections and technical defaults below are proposals, not separate business approvals. MongoDB Atlas replica set, Mongoose, development only.

## 2. Storage conventions
**Important:** preserve FRD §2: monetary totals are integer paise, stored as BSON Int64 (Money), not Decimal128 totals. API serializes them as decimal strings to avoid JS safe-integer loss. Decimal128 (Qty, Cost) is used for quantities (scale 3) and INR unit costs/prices and inventory values (scale 6); use decimal.js and explicit quantization. Proposed rounding HALF_UP for illustrative tests only, subject to accountant approval. No JS Number arithmetic for money. All dates d are validated YYYY-MM-DD business dates; t is UTC BSON Date; fiscal year derives from business date in India. id = ObjectId; s = string; b = boolean; i = bounded integer; e = enum; ? = optional; [] = bounded array; object = validated embedded structure. All fields required unless marked optional; conditional draft/posting fields are enforced by state validation. Every collection has _id:ObjectId, createdAt:t; mutable collections additionally updatedAt:t and version:i (optimistic lock). Tenant and actor come from authenticated context. No client-controlled tenant scope. U = unique index; I = nonunique index; TTL = expiry index (expireAfterSeconds:0). Index keys listed in order; add _id tie-breaker to paginated sort indexes after explain testing. Use strict Mongoose schemas and MongoDB validators for structural invariants; cross-document invariants in services. Proposed bounds: 200 lines/document, 500 CSV rows/atomic batch, name 200 chars, notes 2000 chars, attachment 10 MB; validate against workload.

## 3. Embedded structures
| Type | Fields and constraints |
|---|---|
| Address | line1:s, line2:s?, city:s, stateCode:s, postalCode:s?, country:s (IN) |
| Party | legalName:s, tradeName:s?, registrationType:e, gstin:s?, address:Address?, stateCode:s?, phone:s?; immutable snapshot |
| Tax | categoryId:id?, rateVersionId:id?, treatment:e, rate:Cost, cgstMinor:Money, sgstMinor:Money, utgstMinor:Money, igstMinor:Money, cessMinor:Money, recoverableMinor:Money?; unsupported tax modes blocked |
| Line | lineId:s unique within document, productId:id, sku:s, name:s, type:e, unit:s, hsnSac:s?, quantity:Qty >0, unitPrice:Cost >=0, priceMode:e(inclusive/exclusive), discountMinor:Money, allocatedDiscountMinor:Money, taxableMinor:Money, tax:Tax, totalMinor:Money, issueCost:Cost?, inventoryValue:Cost?; snapshots on posting |
| Totals | grossMinor:Money, discountMinor:Money, taxableMinor:Money, cgstMinor:Money, sgstMinor:Money, utgstMinor:Money, igstMinor:Money, cessMinor:Money, roundingMinor:Money (signed), totalMinor:Money; total reconciles to lines + rounding |
| ReturnLine | lineId:s, originalLineId:s, quantity:Qty? (absent for value-only), taxableMinor:Money, tax:Tax, discountMinor:Money, totalMinor:Money, restock:b, inventoryValue:Cost?, valuationDifference:Cost? |
| ReturnAccumulator | originalLineId:s, returnedQty:Qty, creditedTaxableMinor:Money, creditedTaxComponents:Tax, creditedTotalMinor:Money; cumulative caps |
| Template | templateId:s, version:s, paper:e(A4/thermal), logoId:id?, terms:s?, paymentDetails:s?; snapshot at issue |
| Method | enum cash, UPI, card, bankTransfer, other |

## 4. Collection dictionary
### 4.1 `tenants`

| Field | Type |
|---|---|
| `name` | s |
| `status` | e(active / suspended / pending) |
| `onboardingStatus` | e(incomplete / complete) |
| `ownerId` | id |

**Indexes:** I(ownerId).

**Rules:** Tenant lifecycle; signup creates one tenant; future owner may belong to multiple tenants. Signup starts pending and incomplete. Email verification activates the user and tenant without completing onboarding. Only an active tenant with complete onboarding may use business operations.

### 4.2 `users`

| Field | Type |
|---|---|
| `email` | s |
| `emailNormalized` | s |
| `name` | s |
| `passwordHash` | s |
| `status` | e(pending / active / disabled) |
| `verifiedAt` | t? |
| `authVersion` | i |

**Indexes:** U(emailNormalized).

**Rules:** Global identity; never expose password hash.

### 4.3 `memberships`

| Field | Type |
|---|---|
| `tenantId` | id |
| `userId` | id |
| `role` | e(owner) |
| `status` | e(active / disabled) |

**Indexes:** U(tenantId,userId); I(userId,status).

**Rules:** Active membership required for every business request.

### 4.4 `outlets`

| Field | Type |
|---|---|
| `tenantId` | id |
| `name` | s |
| `address` | Address? while incomplete, required when complete |
| `timezone` | s |
| `active` | b |

**Indexes:** I(tenantId,active).

**Rules:** Signup creates one default outlet with a server-managed name, fixed Asia/Kolkata timezone and an explicit active flag. Business access remains gated by tenant onboarding. The outlet address is required by completion.

### 4.5 `customers`

| Field | Type |
|---|---|
| `tenantId` | id |
| `name` | s |
| `phone` | s? |
| `email` | s? |
| `registrationType` | e(regular / composition / unregistered) |
| `gstin` | s? |
| `billingAddress` | Address? |
| `shippingAddress` | Address? |
| `stateCode` | s? |
| `creditDays` | i? |
| `notes` | s? |
| `active` | b |

**Indexes:** I(tenantId,active,name); I(tenantId,gstin); I(tenantId,phone).

**Rules:** Archive only; duplicate warning, not unique GSTIN.

### 4.6 `suppliers`

| Field | Type |
|---|---|
| `tenantId` | id |
| `name` | s |
| `phone` | s? |
| `email` | s? |
| `registrationType` | e(regular / composition / unregistered) |
| `gstin` | s? |
| `address` | Address? |
| `stateCode` | s? |
| `paymentDays` | i? |
| `notes` | s? |
| `active` | b |

**Indexes:** I(tenantId,active,name); I(tenantId,gstin); I(tenantId,phone).

**Rules:** Historical supplier snapshot independent of master.

### 4.7 `products`

| Field | Type |
|---|---|
| `tenantId` | id |
| `sku` | s |
| `skuNormalized` | s |
| `name` | s |
| `type` | e(goods / service) |
| `unit` | s |
| `category` | s? |
| `barcode` | s? |
| `retailPrice` | Cost |
| `wholesalePrice` | Cost? |
| `indicativePurchaseCost` | Cost? |
| `hsnSac` | s? |
| `taxCategoryId` | id? |
| `lowStockThreshold` | Qty? |
| `active` | b |

**Indexes:** U(tenantId,skuNormalized); I(tenantId,active,name); I(tenantId,barcode).

**Rules:** No stock fields writable through catalog; service has no stock.

### 4.8 `invoices`

| Field | Type |
|---|---|
| `tenantId` | id |
| `outletId` | id |
| `customerId` | id? |
| `businessDate` | d |
| `dueDate` | d? |
| `priceTier` | e(retail / wholesale) |
| `status` | e(draft / issued) |
| `number` | s? |
| `series` | s? |
| `fiscalYear` | s? |
| `registrationKey` | s? |
| `seller` | Party? |
| `buyer` | Party? |
| `placeOfSupply` | s? |
| `lines` | Line[] |
| `totals` | Totals |
| `template` | Template? |
| `notes` | s? |
| `issuedAt` | t? |

**Indexes:** U(tenantId,registrationKey,fiscalYear,number) partial issued; I(tenantId,outletId,businessDate); I(tenantId,customerId,businessDate).

**Rules:** Immutable issued content; walk-in must settle at issue or be assigned a customer (proposed).

### 4.9 `purchases`

| Field | Type |
|---|---|
| `tenantId` | id |
| `outletId` | id |
| `supplierId` | id |
| `supplierBillNumber` | s |
| `billNumberNormalized` | s |
| `fiscalYear` | s |
| `businessDate` | d |
| `dueDate` | d? |
| `status` | e(draft / posted) |
| `supplier` | Party? |
| `buyer` | Party? |
| `placeOfSupply` | s? |
| `lines` | Line[] |
| `totals` | Totals |
| `attachmentId` | id? |
| `postedAt` | t? |

**Indexes:** U(tenantId,supplierId,fiscalYear,billNumberNormalized) partial posted; I(tenantId,outletId,businessDate); I(tenantId,supplierId,businessDate).

**Rules:** Supplier bill number retained exactly; normalization proposed trim only.

### 4.10 `payments`

| Field | Type |
|---|---|
| `tenantId` | id |
| `outletId` | id |
| `invoiceId` | id |
| `customerId` | id? |
| `kind` | e(receipt / reversal / refund) |
| `amountMinor` | Money |
| `businessDate` | d |
| `method` | Method |
| `reference` | s? |
| `reversesId` | id? |
| `creditNoteId` | id? |
| `reason` | s? |

**Indexes:** I(tenantId,invoiceId,businessDate); U(tenantId,reversesId) partial reversal (reversesId exists).

**Rules:** Append only; refund references credit source; no gateway.

### 4.11 `supplierPayments`

| Field | Type |
|---|---|
| `tenantId` | id |
| `outletId` | id |
| `purchaseId` | id |
| `supplierId` | id |
| `kind` | e(payment / reversal / refund) |
| `amountMinor` | Money |
| `businessDate` | d |
| `method` | Method |
| `reference` | s? |
| `reversesId` | id? |
| `purchaseReturnId` | id? |
| `reason` | s? |

**Indexes:** I(tenantId,purchaseId,businessDate); U(tenantId,reversesId) partial reversal (reversesId exists).

**Rules:** Refund means cash received from supplier; append only.

### 4.12 `creditNotes`

| Field | Type |
|---|---|
| `tenantId` | id |
| `outletId` | id |
| `invoiceId` | id |
| `customerId` | id? |
| `number` | s |
| `registrationKey` | s |
| `fiscalYear` | s |
| `businessDate` | d |
| `reason` | s |
| `lines` | ReturnLine[] |
| `totals` | Totals |
| `postedAt` | t |

**Indexes:** U(tenantId,registrationKey,fiscalYear,number); I(tenantId,invoiceId,businessDate).

**Rules:** Original line reference; cumulative quantity and value caps; separate series.

### 4.13 `purchaseReturns`

| Field | Type |
|---|---|
| `tenantId` | id |
| `outletId` | id |
| `purchaseId` | id |
| `supplierId` | id |
| `number` | s |
| `businessDate` | d |
| `reason` | s |
| `lines` | ReturnLine[] |
| `totals` | Totals |
| `valuationDifference` | Cost |
| `postedAt` | t |

**Indexes:** U(tenantId,number); I(tenantId,purchaseId,businessDate).

**Rules:** Supplier credit at original value; inventory removed at current cost.

### 4.14 `documentBalances`

| Field | Type |
|---|---|
| `tenantId` | id |
| `outletId` | id |
| `sourceType` | e(invoice / purchase) |
| `sourceId` | id |
| `partyId` | id? |
| `originalMinor` | Money |
| `adjustedMinor` | Money |
| `settledMinor` | Money |
| `refundedMinor` | Money |
| `outstandingMinor` | Money |
| `creditMinor` | Money |
| `returnedLines` | ReturnAccumulator[] |
| `lastEventDate` | d |

**Indexes:** U(tenantId,sourceType,sourceId); I(tenantId,partyId,sourceType).

**Rules:** Mutable concurrency guard and current projection; historical report replays source events.

### 4.15 `stockBalances`

| Field | Type |
|---|---|
| `tenantId` | id |
| `outletId` | id |
| `productId` | id |
| `quantity` | Qty |
| `value` | Cost |
| `averageCost` | Cost |
| `lastMovementDate` | d? |
| `sequence` | i |

**Indexes:** U(tenantId,outletId,productId).

**Rules:** Quantity/value nonnegative; zero quantity implies zero value; average derived.

### 4.16 `stockMovements`

| Field | Type |
|---|---|
| `tenantId` | id |
| `outletId` | id |
| `productId` | id |
| `sourceType` | s |
| `sourceId` | id |
| `sourceLineId` | s |
| `kind` | e(opening / purchase / sale / salesReturn / purchaseReturn / adjustment) |
| `businessDate` | d |
| `sequence` | i |
| `deltaQty` | Qty |
| `deltaValue` | Cost |
| `unitCost` | Cost |
| `quantityAfter` | Qty |
| `valueAfter` | Cost |
| `reason` | s? |
| `actorId` | id |

**Indexes:** U(tenantId,outletId,productId,sequence); U(tenantId,sourceType,sourceId,sourceLineId,productId); I(tenantId,outletId,businessDate).

**Rules:** Append only; signed deltas; zero stock resets value; residual captured in delta.

### 4.17 `stockAdjustments`

| Field | Type |
|---|---|
| `tenantId` | id |
| `outletId` | id |
| `productId` | id |
| `kind` | e(opening / increase / decrease) |
| `quantity` | Qty |
| `unitCost` | Cost? |
| `businessDate` | d |
| `reason` | s |
| `actorId` | id |

**Indexes:** I(tenantId,outletId,businessDate).

**Rules:** Opening once before movements; source for adjustment ledger.

### 4.18 `expenses`

| Field | Type |
|---|---|
| `tenantId` | id |
| `outletId` | id |
| `categoryId` | id |
| `categoryName` | s |
| `businessDate` | d |
| `amountMinor` | Money |
| `method` | Method |
| `description` | s? |
| `payee` | s? |
| `tax` | Tax? |
| `receiptId` | id? |
| `status` | e(active / void) |
| `voidReason` | s? |

**Indexes:** I(tenantId,outletId,businessDate,status); I(tenantId,categoryId,businessDate).

**Rules:** Paid operating expenses only; edits audited; no duplicate purchase expense.

### 4.19 `expenseCategories`

| Field | Type |
|---|---|
| `tenantId` | id |
| `name` | s |
| `normalizedName` | s |
| `active` | b |

**Indexes:** U(tenantId,normalizedName) partial active.

**Rules:** Archive used categories; expense snapshot preserved.

### 4.20 `settings`

| Field | Type |
|---|---|
| `tenantId` | id |
| `legalName` | s |
| `tradeName` | s? |
| `address` | Address? while incomplete, required when complete |
| `stateCode` | s? while incomplete, required when complete |
| `registrationType` | e(regular / composition / unregistered)? while incomplete, required when complete |
| `gstin` | s? unless applicable to the completed GST registration |
| `phone` | s? |
| `email` | s? |
| `logoId` | id? |
| `currency` | s |
| `timezone` | s |
| `invoiceSeries` | s? while incomplete, required when complete |
| `creditSeries` | s? while incomplete, required when complete |
| `template` | Template? while incomplete, required when complete |
| `defaultPriceTier` | e(retail / wholesale)? while incomplete, required when complete |
| `terms` | s? |
| `paymentDetails` | s? |

**Indexes:** U(tenantId).

**Rules:** INR and Asia/Kolkata fixed; unsupported GST modes blocked until validated. At signup, legalName is initialized from the owner-supplied business name and confirmed or corrected on completion. Business address, state, registration type and GSTIN are captured from the owner. Series, template and price tier must be valid by completion. Default outlet address is required by completion. A supplied address must always satisfy the Address structure. Business state matches the business address and applicable GSTIN. Optional fields retain their existing rules.

### 4.21 `taxRates`

| Field | Type |
|---|---|
| `tenantId` | id |
| `categoryId` | id |
| `categoryName` | s |
| `treatment` | e(taxable / exempt / nil / nonGST) |
| `rate` | Cost |
| `effectiveFrom` | d |
| `effectiveTo` | d? |

**Indexes:** U(tenantId,categoryId,effectiveFrom).

**Rules:** No overlapping effective periods; serialize updates via settings version.

### 4.22 `counters`

| Field | Type |
|---|---|
| `tenantId` | id |
| `registrationKey` | s |
| `fiscalYear` | s |
| `documentType` | s |
| `series` | s |
| `lastNumber` | i |

**Indexes:** U(tenantId,registrationKey,fiscalYear,documentType,series).

**Rules:** Increment in posting transaction; never reuse issued number.

### 4.23 `refreshSessions`

| Field | Type |
|---|---|
| `userId` | id |
| `tenantId` | id |
| `familyId` | id |
| `authVersion` | i, required for session issuance and validation |
| `tokenHash` | s |
| `expiresAt` | t |
| `revokedAt` | t? |
| `replacedBy` | id? |

**Indexes:** U(tokenHash); I(userId,familyId); TTL(expiresAt).

**Rules:** Persist only the token hash. Rotation atomically replaces the predecessor and creates its successor. Every member shares the original 14-day absolute expiry and issuance authVersion. The original row uses _id equal to familyId. This row is the stable session identity and the write fence for rotations and revocation. Retain replaced and revoked rows until that expiry so recognized replay can revoke the entire family. Logout revokes the current family. Concurrent rotation, logout, replay and password changes must serialize or retry against current state.

### 4.24 `authTokens`

| Field | Type |
|---|---|
| `userId` | id |
| `purpose` | e(verify / reset) |
| `tokenHash` | s |
| `expiresAt` | t |
| `consumedAt` | t? |

**Indexes:** U(tokenHash); TTL(expiresAt).

**Rules:** Single use and purpose-bound. Store hashes only. Verification links live 24 hours and reset links live 15 minutes. Enforce expiry in the conditional consume operation even before TTL deletion. Successful verification or reset invalidates other outstanding tokens of the same purpose for that user.

### 4.25 `attachments`

| Field | Type |
|---|---|
| `tenantId` | id |
| `objectKey` | s |
| `purpose` | s |
| `mime` | s |
| `sizeBytes` | i |
| `checksum` | s |
| `status` | e(pending / ready / rejected) |
| `uploadedBy` | id |

**Indexes:** U(objectKey); I(tenantId,status).

**Rules:** Private S3; verify upload before use; tenant-scoped signed URLs.

### 4.26 `idempotencyKeys`

| Field | Type |
|---|---|
| `tenantId` | id |
| `operation` | s |
| `key` | s |
| `requestHash` | s |
| `resultId` | id |
| `responseCode` | i |

**Indexes:** U(tenantId,operation,key).

**Rules:** Persist with mutation; same hash replay, different hash conflict; no TTL for financial posting.

### 4.27 `auditLogs`

| Field | Type |
|---|---|
| `tenantId` | id |
| `actorId` | id? |
| `action` | s |
| `targetType` | s |
| `targetId` | id |
| `reason` | s? |
| `before` | object? |
| `after` | object? |
| `correlationId` | s |
| `occurredAt` | t |

**Indexes:** I(tenantId,occurredAt); I(tenantId,targetType,targetId,occurredAt).

**Rules:** Append only; redact secrets and minimize personal data.

### 4.28 `outbox`

| Field | Type |
|---|---|
| `tenantId` | id |
| `eventType` | s |
| `aggregateId` | id |
| `dedupeKey` | s |
| `payload` | object |
| `status` | e(pending / processing / done / failed) |
| `attempts` | i |
| `nextAttemptAt` | t |
| `leaseUntil` | t? |
| `deliverySecret` | authenticated encryption envelope? for pending auth email delivery |
| `deliverySecretExpiresAt` | t? paired with deliverySecret, set to the corresponding token expiry |

**Indexes:** U(tenantId,dedupeKey); I(status,nextAttemptAt).

**Rules:** Post-commit email/PDF jobs use lease and dedupe. Auth email secret envelopes contain ciphertext, nonce, authentication tag and key identifier. Use a separate key outside MongoDB, and keep plaintext out of payload and logs. Remove envelope and expiry after recorded delivery or expiry, including expired unclaimed or failed jobs. Keep nonsecret job metadata according to retention policy. No external calls in transactions.

## 5. Relationships and ownership
```mermaid
erDiagram
 TENANTS ||--o{ MEMBERSHIPS : owns
 USERS ||--o{ MEMBERSHIPS : joins
 TENANTS ||--o{ OUTLETS : owns
 TENANTS ||--o{ PRODUCTS : owns
 TENANTS ||--o{ CUSTOMERS : owns
 TENANTS ||--o{ SUPPLIERS : owns
 CUSTOMERS o|--o{ INVOICES : buys
 SUPPLIERS ||--o{ PURCHASES : supplies
 INVOICES ||--o{ PAYMENTS : settles
 PURCHASES ||--o{ SUPPLIER_PAYMENTS : settles
 INVOICES ||--o{ CREDIT_NOTES : adjusts
 PURCHASES ||--o{ PURCHASE_RETURNS : adjusts
 PRODUCTS ||--o{ STOCK_BALANCES : holds
 PRODUCTS ||--o{ STOCK_MOVEMENTS : tracks
 OUTLETS ||--o{ STOCK_BALANCES : scopes
```
All business references are validated with tenantId, and outletId where applicable. No cascade delete. Master archive does not invalidate historical snapshots. Global auth records accessible only via auth service.

## 6. Atomic operations and concurrency
| Operation | Transaction read/write set | Guard |
|---|---|---|
| Signup | users, tenants, memberships, outlets, settings, authTokens, outbox | unique email; one tenant per signup |
| Complete onboarding | users, tenants, memberships, outlets, settings | verified owner, expected tenant version, mandatory fields, transition incomplete to complete |
| Verify email / resend | users, tenants, authTokens, outbox | conditional single use and activation, or rate-limited resend for pending identity |
| Refresh / logout / reset | users, tenants, memberships, authTokens, refreshSessions | atomic rotation/revocation, replay detection and password reset |
| Issue sale | draft, settings/taxRates, products, stockBalances, stockMovements, counters, documentBalances, invoices, auditLogs, idempotencyKeys, outbox | draft version; aggregate repeated product quantities; sufficient stock; number unique |
| Post purchase | purchase, supplier, products, stockBalances/movements, documentBalances, audit, idempotency | unique posted supplier bill; valid cost |
| Payment/refund/reversal | source, documentBalances, payment collection, audit, idempotency | amount <= outstanding or available credit; reversal once |
| Credit note | original invoice, documentBalances, stockBalances/movements, counter, creditNotes, audit, idempotency | cumulative return limits; original tax/cost |
| Purchase return | original purchase, documentBalances, stockBalances/movements, purchaseReturns, counter, audit, idempotency | cumulative return limits and available stock |
| Adjustment | product, stockBalances/movements, stockAdjustments, audit, idempotency | opening once; no negative stock |
| Bulk catalog | products, audit, idempotency | all rows validated; unique SKU; no stock changes |

Use session.withTransaction with snapshot read concern and majority write concern. Pass session to every query. Sort product IDs for consistent update order; do not parallelize session operations. Read and conditionally update stock balance by version and quantity >= aggregated demand; write conflict retries re-read all values. Update documentBalances on every payment or return to serialize concurrent financial changes. Conditional update failure aborts entire transaction. Insert idempotency result within same transaction; on duplicate key re-read committed result, compare canonical request hash (includes actor, resource, body); unknown commit outcome handled by driver commit retry then lookup. No PDF, S3 or email network calls inside transaction. Drafts have no counter or balance. Posted content immutable; derived status belongs to projection. No hard delete posted data.

## 7. Inventory algorithm
Maintain quantity Q and value V; average A = V/Q when Q>0, else 0. For receipts, V'=V+incoming cost, Q'=Q+quantity. Incoming cost excludes recoverable GST, includes nonrecoverable tax as appropriate; discounts allocated before costing. For sales and negative adjustments, remove quantity × current average (compute from V/Q at high precision, quantize value at 6 decimals); when entire quantity removed, remove all V to avoid residual. Sales returns restore original allocated issue cost proportionally, final returned quantity receives residual. Purchase returns remove current average; difference between original supplier credit net of relevant tax and inventory removal recorded separately, not silently treated as COGS. Damaged/non-restocked returns do not reverse stock or COGS. Block backdated stock movements earlier than last movement date; same-day order by sequence. Opening only if no prior movement. Store signed delta and after-state. Example: 10×100 + 10×140 = Q20,V2400,A120; sell 5 => Q15,V1800, COGS600; restock 2 => Q17,V2040; return 3 to supplier at original 140 => Q14,V1680, supplier base credit420, inventory removal360, difference60. All INR values illustrative.

## 8. Financial projections and reporting
For a document let T=original total, C=posted credits/returns, P=net valid receipts/payments after reversals, R=net refunds. Net = T-C-P+R; outstanding=max(Net,0), credit=max(-Net,0). Receipt/payment cannot exceed outstanding; refund cannot exceed credit; reversal that invalidates an existing refund or creates unsupported state is rejected pending corrective workflow. Refund reversals require explicit reference and same method/amount; payment reversal uses original kind to determine sign. No cross-document credit allocation or advance payments in MVP (proposed). Walk-in credit requires a named customer before issue or immediate refund on return; exact workflow pending. As-of reports replay immutable events by business date, not current projection; restrict financial backdating before later events on same document (proposed). Expense historical as-of edits require audit reconstruction if requested; period expense report uses current active records. Due-date aging based on outstanding only. Sales/purchase reports net posted adjustments by their own business dates; receipts and payments are cash flows, not revenue or expense. GST report aggregates stored tax snapshots by treatment and period; input credit eligibility flag only, not statutory filing. Stock report uses latest movement at cutoff per product; reconcile sums to current balance. Product gross margin = net revenue excluding tax minus COGS net restocked returns. Dashboard calls same report services. Use tenant-first indexed aggregation, cursor pagination, bounded date ranges, streaming CSV with formula-injection protection.

## 9. GST and precision gates
Tax determination uses registration, classification, effective date and place of supply. Distinguish exempt/nil/non-GST; nonregistered seller cannot charge GST. Tax-inclusive base = gross/(1+rate); exclusive tax = base×rate. Allocate invoice discount by eligible taxable basis with deterministic largest remainder, stable lineId tie-break. Credit notes reuse original line tax/discount allocations; cumulative residual assigned to final eligible return, no recalculation using current rates. Statutory rounding, HSN, composition, cess, reverse charge, e-invoice/e-way bill, input credit and credit-note timing are unverified; block unsupported scenarios and obtain accountant sign-off before release. No tax rate catalog is asserted current.

## 10. Sample BSON Extended JSON (illustrative IDs)
```json
{"_id":{"$oid":"000000000000000000000001"},"tenantId":{"$oid":"000000000000000000000002"},"outletId":{"$oid":"000000000000000000000003"},"productId":{"$oid":"000000000000000000000004"},"quantity":{"$numberDecimal":"15.000"},"value":{"$numberDecimal":"1800.000000"},"averageCost":{"$numberDecimal":"120.000000"},"lastMovementDate":"2026-12-06","sequence":3,"version":3,"createdAt":{"$date":"2026-12-06T00:00:00Z"},"updatedAt":{"$date":"2026-12-06T00:10:00Z"}}
```
```json
{"originalMinor":{"$numberLong":"100000"},"adjustedMinor":{"$numberLong":"20000"},"settledMinor":{"$numberLong":"100000"},"refundedMinor":{"$numberLong":"5000"},"outstandingMinor":{"$numberLong":"0"},"creditMinor":{"$numberLong":"15000"}}
```
Second example is a projection fragment: INR 1000 paid, INR 200 credit, INR 50 refunded, INR 150 remaining credit.

## 11. Migration, security and operations
Version-controlled migration scripts create collections, validators and indexes before traffic; disable automatic index creation outside local development. Dry-run duplicate checks before unique indexes; never silently drop financial fields. Use expand/migrate/contract, backup before destructive change, restore to isolated environment and reconcile counts, balances and stock. Atlas TLS, least privilege application user, separate migration identity, restricted network, secrets outside Git. Daily backup proposed subject to Atlas tier; proposed RPO 24h/RTO 4h pending budget and restore test. No TTL on financial/audit records until retention policy approved. TTL on auth tokens/sessions only. Monitor slow queries, transaction conflicts, connection pool, storage, backup status, outbox backlog. Test tenant ID substitution, concurrent sales/payments/returns, duplicate keys, abort/retry, rounding residuals, zero stock, archived masters, historical reports and restore. For auth and onboarding, versioned MongoDB validators enforce field types, enums, required common fields and complete nested address shape when supplied. Onboarding completeness spans collections and is checked by the completion transaction and authorization gate. Verify existing data and indexes before activation and report any ambiguous legacy state. This amendment specifies migrations and validators for implementation.

Migration 001 records its identifier and application time in the internal `_pointpalMigrations` collection. MongoDB validators enforce each record shape, including complete nested addresses when supplied. A shared application predicate and migration preflight check completion across the tenant, settings and default outlet because MongoDB collection validators cannot read related collections. The onboarding completion workflow must call that check within its transaction.

Migration 002 extends users with optional `verificationResentAt`, authTokens with optional `invalidatedAt`, and outbox with optional `leaseId` and sanitized `failureCode`. Verification outbox payloads reference the token by its ObjectId where available and store only the intended recipient and token reference. The encrypted envelope remains separate. Logical cancellation uses the existing `failed` state with an `obsolete` failure code. Retrying jobs return to `pending`. It adds `(userId,purpose)` on authTokens and `(eventType,status,nextAttemptAt)`, `(eventType,status,leaseUntil)`, and `(eventType,deliverySecretExpiresAt)` on outbox. Migration 001 and its ledger record are preserved.

Migration 004 adds optional user passwordRecoveryRequestedAt and passwordChangedAt dates and optional authTokens authVersion for issuance binding. Reset-purpose tokens without a binding are ineligible. It extends users and authTokens validators without adding indexes or collections. The outbox reuses its existing job shape for auth.reset, with an encrypted token envelope, and auth.reset.confirmed, with only the recipient and no delivery secret.

## 12. Traceability
| FRD requirement | Data ownership |
|---|---|
| FR-AUTH-01 / Signup, verification and onboarding | users, tenants, memberships, outlets, settings, authTokens, outbox |
| FR-AUTH-02 / Login | users, tenants, memberships, refreshSessions |
| FR-AUTH-03 / Forgot/reset password | users, tenants, refreshSessions, authTokens, outbox |
| FR-AUTH-04 / Logout/session | users, tenants, memberships, refreshSessions |
| FR-DASH-01 — Overview | report aggregations, documentBalances, stockBalances |
| FR-DASH-02 — Charts and navigation | report aggregations, documentBalances, stockBalances |
| FR-CUS-01 — Create/edit | customers, invoices, payments, creditNotes, documentBalances |
| FR-CUS-02 — List/archive | customers, invoices, payments, creditNotes, documentBalances |
| FR-CUS-03 — Transactions | customers, invoices, payments, creditNotes, documentBalances |
| FR-SUP-01 — Create/edit | suppliers, purchases, supplierPayments, purchaseReturns, documentBalances |
| FR-SUP-02 — List/archive | suppliers, purchases, supplierPayments, purchaseReturns, documentBalances |
| FR-SUP-03 — Transactions | suppliers, purchases, supplierPayments, purchaseReturns, documentBalances |
| FR-PRD-01 — Create/edit | products, taxRates, stockBalances |
| FR-PRD-02 — Bulk CSV | products, taxRates, stockBalances |
| FR-PRD-03 — List/archive | products, taxRates, stockBalances |
| FR-SAL-01 — Draft create/edit | invoices, payments, creditNotes, counters, documentBalances, stockMovements, outbox |
| FR-SAL-02 — Issue invoice | invoices, payments, creditNotes, counters, documentBalances, stockMovements, outbox |
| FR-SAL-03 — History and PDF | invoices, payments, creditNotes, counters, documentBalances, stockMovements, outbox |
| FR-SAL-04 — Payments received | invoices, payments, creditNotes, counters, documentBalances, stockMovements, outbox |
| FR-SAL-05 — Credit note / sales return | invoices, payments, creditNotes, counters, documentBalances, stockMovements, outbox |
| FR-PUR-01 — Draft bill | purchases, supplierPayments, purchaseReturns, documentBalances, stockMovements |
| FR-PUR-02 — Post purchase | purchases, supplierPayments, purchaseReturns, documentBalances, stockMovements |
| FR-PUR-03 — History/payment | purchases, supplierPayments, purchaseReturns, documentBalances, stockMovements |
| FR-PUR-04 — Purchase return | purchases, supplierPayments, purchaseReturns, documentBalances, stockMovements |
| FR-INV-01 — Stock list | stockBalances, stockMovements, stockAdjustments |
| FR-INV-02 — Opening stock/adjustment | stockBalances, stockMovements, stockAdjustments |
| FR-INV-03 — Movement history | stockBalances, stockMovements, stockAdjustments |
| FR-INV-04 — Low-stock alerts | stockBalances, stockMovements, stockAdjustments |
| FR-EXP-01 — Create/edit expense | expenses, expenseCategories, attachments |
| FR-EXP-02 — List/categories | expenses, expenseCategories, attachments |
| FR-RPT-01 — Sales and purchases | posted source documents, payments, returns, stockMovements, expenses |
| FR-RPT-02 — Customer/supplier balances | posted source documents, payments, returns, stockMovements, expenses |
| FR-RPT-03 — Product and stock | posted source documents, payments, returns, stockMovements, expenses |
| FR-RPT-04 — Expense and GST | posted source documents, payments, returns, stockMovements, expenses |
| FR-RPT-05 — Export | posted source documents, payments, returns, stockMovements, expenses |
| FR-SET-01 — Business profile | settings, taxRates, users, refreshSessions, auditLogs |
| FR-SET-02 — Tax and numbering | settings, taxRates, users, refreshSessions, auditLogs |
| FR-SET-03 — Templates/preferences | settings, taxRates, users, refreshSessions, auditLogs |
| FR-SET-04 / Account/security | users, tenants, memberships, refreshSessions, auditLogs |

## Revision history

- 2026-12-08 ? Approved authentication and onboarding amendment. The original MVP business requirements remain in force.

- 2026-12-08. Documented the internal migration ledger and cross-collection completion check.

- 2026-12-08. Added the versioned verification and email outbox fields and indexes.

- 2026-12-08. Migration 003 adds refresh session authVersion validation. Legacy rows without an issuance version require reauthentication. Existing token hash, family, and TTL indexes remain in service.

- 2026-12-09. Added password recovery credential binding, cooldown metadata and confirmation jobs.

- 2026-12-09. Prompt 010 makes a six-digit string beginning with 1?9 mandatory on both addresses for new completions. Migration 005 constrains supplied PINs in settings and outlet validators without requiring incomplete records to supply one. Completion checks both PINs within the transaction. Dry-run counts incompatible completed records for owner-confirmed remediation. The general Address definition, indexes and migrations 001?004 retain their original rules.

- 2026-12-10. Account settings reuse users, tenants, memberships, refreshSessions, authTokens, outbox and auditLogs. Personal history uses the existing tenant/time index, tenant and actor scope, and a deterministic ObjectId tiebreaker. The account projection excludes internal audit snapshots and identifiers.
