# PointPal | Detailed Database Design (DDD)
Version 1.5.0 — Suppliers and Purchases over Inventory v1.4.0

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

**Rules:** No stock fields writable through catalog; service has no stock. [§15](#15-product-management) refines this collection for v0.5.0.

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

**Rules:** Quantity/value nonnegative; zero quantity implies zero value; average derived. [§16](#16-inventory) refines this collection for v0.6.0.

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

**Rules:** Append only; signed deltas; zero stock resets value; residual captured in delta. [§16](#16-inventory) refines this collection for v0.6.0.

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

**Rules:** Opening once before movements; source for adjustment ledger. [§16](#16-inventory) refines this collection for v0.6.0.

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

- 2026-12-29 · v1.5.0 finalizes the Suppliers and Purchases amendment for [PointPal v0.7.0](releases/v0.7.0.md). S01–S10 are unchanged from 1.5.0-draft. See the [release gates](development/PURCHASES-RELEASE-READINESS.md).
- 2026-12-27 · v1.5.0-draft adds the Suppliers and Purchases design for approved decisions S01–S10. See the [design](development/PURCHASES-DESIGN-v0.7.0.md). Nothing is implemented by this revision.
- 2026-12-27 · v1.4.0 finalizes the Inventory amendment for [PointPal v0.6.0](releases/v0.6.0.md). N01–N08 are unchanged from 1.4.0-draft. See the [release gates](development/INVENTORY-RELEASE-READINESS.md).
- 2026-12-26 · v1.4.0-draft adds the approved Inventory design, N01–N08. See the [design](development/INVENTORY-DESIGN-v0.6.0.md). Nothing is implemented by this revision.
- 2026-12-25 · v1.3.0 finalizes the Product Management amendment for [PointPal v0.5.0](releases/v0.5.0.md). P01–P08 are unchanged from 1.3.0-draft. CSV import is approved but deferred to a later release. See the [release gates](development/PRODUCT-MANAGEMENT-RELEASE-READINESS.md).
- 2026-12-25 · v1.3.0-draft adds the approved Product Management design, P01–P08. See the [design](development/PRODUCT-MANAGEMENT-DESIGN-v0.5.0.md). Nothing is implemented by this revision.

- 2026-12-25 · v1.2.0 finalizes the Customer Management amendment for [PointPal v0.4.0](releases/v0.4.0.md). CM-01 through CM-12 and D01–D08 are unchanged from 1.2.0-draft. See the [release gates](development/CUSTOMER-MANAGEMENT-RELEASE-READINESS.md).

- 2026-12-22 · v1.1.1 aligns the approved Business Settings design with [PointPal v0.3.0](releases/v0.3.0.md). FR-BS-01 through FR-BS-11 and D01–D17 remain unchanged. See the [release gates](development/BUSINESS-SETTINGS-RELEASE-READINESS.md).

- 2026-12-08 ? Approved authentication and onboarding amendment. The original MVP business requirements remain in force.

- 2026-12-08. Documented the internal migration ledger and cross-collection completion check.

- 2026-12-08. Added the versioned verification and email outbox fields and indexes.

- 2026-12-08. Migration 003 adds refresh session authVersion validation. Legacy rows without an issuance version require reauthentication. Existing token hash, family, and TTL indexes remain in service.

- 2026-12-09. Added password recovery credential binding, cooldown metadata and confirmation jobs.

- 2026-12-09. Prompt 010 makes a six-digit string beginning with 1?9 mandatory on both addresses for new completions. Migration 005 constrains supplied PINs in settings and outlet validators without requiring incomplete records to supply one. Completion checks both PINs within the transaction. Dry-run counts incompatible completed records for owner-confirmed remediation. The general Address definition, indexes and migrations 001?004 retain their original rules.

- 2026-12-10. Account settings reuse users, tenants, memberships, refreshSessions, authTokens, outbox and auditLogs. Personal history uses the existing tenant/time index, tenant and actor scope, and a deterministic ObjectId tiebreaker. The account projection excludes internal audit snapshots and identifiers.

## 13. Business Settings expansion

**19 December 2026 IST · v1.0 → v1.1 · D01–D17.** Owner approved O01–O12 on 19 December 2026 IST for staged delivery. Additive 006 refines §§2–4 and 11 for Business Settings only. Existing Authentication data and incomplete signup shapes survive. DDL tested on isolated local replicas only. No backfill. See [incremental design](development/BUSINESS-SETTINGS-MIGRATION-DESIGN.md) and [approved decisions](development/BUSINESS-SETTINGS-DESIGN-v0.3.0.md). Posting, historical render payloads, automatic object deletion and live migration remain deferred.

### Binding dictionary

Existing fields and index order in §§4.1–4.4 and §§4.20–4.28 remain in force except these explicit changes. Compare backend/src/database/schemas.ts lines 13–52, 308–412 and the migration validators. Every row uses ObjectId _id, UTC Date createdAt and the automatic unique _id index. Mutable records have UTC Date updatedAt and version starting at 1. In this section i means positive integer through 9007199254740991 unless narrower bounds stated. Use BSON int for small values or safe integral long/double compatible with existing Mongoose Number, rejecting fractional, unsafe and nonfinite values. Use Decimal128 only for exact percentages here. IDs are BSON ObjectId, text s UTF-8, t BSON Date, d canonical India YYYY-MM-DD string, bin BSON binary subtype 0. Optional fields use absence, never BSON null. Enums, text caps and composite rules follow [FRD §9](FRD.md#9-business-settings). All new structured shapes are closed. Validators do not replace application-level authorization, temporal, relationship and cross-collection checks.

| Existing collection and scope | Persisted baseline and indexes in addition to _id | Approved 006 changes and validator |
|---|---|---|
| tenants · root | name s, ownerId id, status and onboardingStatus enums. I(ownerId) | Keep existing strict validator unchanged. No new fields. Identity fencing may touch updatedAt. Do not bump version for settings. |
| outlets · tenant | tenantId id, name s, address? Address, timezone s, active b. I(tenantId,active) | Extend 005 with phone? s and email? s. Address mandatory on completion, preserve PIN validation. O is version. Require scoped active _id. No default flag or new index. |
| settings · singleton | §4.20 existing seller fields, series, template, tier, optional legacy terms and paymentDetails. U(tenantId) | Extend 005 per field table below. Preserve incomplete address exceptions. V is version. Only completed tenants enter this module. No new index. |
| taxRates · tenant | tenantId and categoryId id, categoryName s, treatment enum, rate Decimal128, effectiveFrom d, effectiveTo? d. U(tenantId,categoryId,effectiveFrom) | New strict validator. Require sourceRef s 1–120. Decimal percentage, scale ≤6, range 0–100, positive iff taxable, zero for exempt/nil/nonGST. Enforce valid interval, derive status. Add I(tenantId ascending,effectiveFrom descending,_id descending) for pages. No seed. |
| counters · registration and FY | tenantId id, registrationKey, fiscalYear, documentType, series s, lastNumber numeric. U(tenantId,registrationKey,fiscalYear,documentType,series) | Read only. Preserve deferred validator and version until a separately reviewed posting module. No outlet namespace, allocation or starting value in 006. |
| refreshSessions · user, tenant and family | §4.23 userId, tenantId, familyId id, authVersion nonnegative, tokenHash s, expiresAt t, revokedAt? t, replacedBy? id. U(tokenHash), I(userId,familyId), TTL(expiresAt) | Extend 003 for optional settingsGrant on family root only. No new TTL. Session version remains internal. Never copy grant to rotated child records. |
| attachments · tenant | tenantId, uploadedBy id, objectKey, purpose, mime, checksum s, sizeBytes i, status enum. U(objectKey), I(tenantId,status) | New strict validator for logo/signature scope. Expand status and metadata below. No new index. Future purchase/expense writers require their own reviewed shapes first. |
| idempotencyKeys · tenant | tenantId id, operation/key/requestHash s, resultId id, responseCode i. U(tenantId,operation,key). Created only | New strict receipt validator. No updatedAt, version, TTL or new index. Require actorId id, digestKeyId s, settingsVersion i, changed b and optional outletVersion or rateVersion i. Preserve financial keys separately when later enabled. |
| auditLogs · tenant | actorId? id, tenantId id, action/targetType/correlationId s, targetId id, reason? s, before?/after? mixed, occurredAt t. I(tenantId,occurredAt), I(tenantId,targetType,targetId,occurredAt). Created only | Extend 001 conditionally. For settings actions require domain=settings, actorId, settingsVersion i, changedFields 1–32 distinct allowlisted names ≤64, outletId? id when applicable. Forbid reason, before, after. Add I(tenantId ascending,domain ascending,occurredAt descending,_id descending). Preserve personal records and indexes. |

### Embedded contracts

| Parent | New or refined persisted values | Absence and mutation |
|---|---|---|
| settings | constitution? s 1–80, website? s 9–2048, signatureId? id. Reuse phone, email, tradeName, legalName and logoId | No fabricated contacts or names. Unset cleared fields. Logo/signature point only to ready same-purpose tenant objects. |
| settings | registrationRevision? i, fiscalFence? nonnegative integer, firstFiscalUseAt? t | Effective 1, 0 and unknown until checked. Increment revision on protected registration change. Only future writers mark consumption. Identity presence per regular/unregistered. Preserve historical unsupported enums on read-only review paths. |
| settings | dateFormat? DD/MM/YYYY or YYYY-MM-DD, indianGrouping? b, priceMode? inclusive/exclusive | Read DD/MM/YYYY and true when absent. No inferred pricing mode. Unset for unregistered. Keep existing defaultPriceTier, INR and Asia/Kolkata. |
| settings | invoiceFormat? and creditFormat? each require separator s empty, hyphen or slash, year none/YYZZ, padding i 1–10. Prefix remains invoiceSeries or creditSeries | No duplicate prefix. Legacy prefix without format is unconfigured and can be displayed. Enforce FRD length for newly configured pairs only. |
| settings | template remains embedded templateId s, version s, paper s. New allowed triples standard-a4/1/A4 and thermal-80/1/thermal. Optional showLogo, showContact, showSignature, amountInWords b and footer s ≤240. Use existing root terms s ≤1500 | Read missing flags as false. No 58 mm value. Resolve legacy template.terms only if unambiguous and screened. Explicit clear unsets both terms sources. Do not use template.logoId as a second write path. Preserve legacy values pending review. |
| settings | payment? closed object with optional bank, upi and instructions envelopes plus required showBank, showUpi b | Both flags default false on first creation. Hide absent or replaced destinations. Group clear unsets its envelope. Absent object means no methods. Forbid new raw paymentDetails at root or in template after compatibility preflight. |
| payment group | Each envelope requires schema i=1, kid s 1–64, nonce bin 12 bytes, ciphertext bin 1–4096 bytes and tag bin 16 bytes | AES-256-GCM. No plaintext hint columns. Enforce binary lengths and authentication in service. See [security §3](development/BUSINESS-SETTINGS-SECURITY-DESIGN.md#3-payment-confidentiality). |
| refreshSessions.settingsGrant | digest s 64 lowercase hex, purpose s matching SettingsVerification, settingsVersion i, membershipId and outletId id, issuedAt and expiresAt t | Single slot bound by parent user, tenant, family and authVersion. Five-minute maximum. Replace on issue. Unset on write consumption or invalidate through family lifecycle. |
| attachments | purpose logo/signature, objectKey s 32–128 generated ASCII safe identifier, mime image/png or image/jpeg, checksum SHA-256 lowercase hex, sizeBytes i within purpose cap, width and height i under FRD limits, codecVersion s 1–32, storage s local, status pending/ready/superseded/rejected/cleanupEligible, hold? b, transitionedAt t | Insert only after validated encoding has produced metadata. No raw paths, names or bytes. Default pending and no hold. Mark immutable on ready except lifecycle, holds, timestamps and version. Preserve objectKey uniqueness. No generic binding. |
| idempotencyKeys | operation settings.v1, key s base64url 22–64, requestHash s 64 lowercase hex, digestKeyId s 1–64, responseCode 200/201 | Permanent until retention approved. resultId references settings for ordinary edits, affected rate for rate operations. Return resultId only for rate commands. Map settingsVersion to receipt.version. |
| auditLogs | targetType settings, outlet, taxRate or attachment with scoped targetId. Action enum per LLD §10 and SettingsEvent | Use settings as target for summary and payment events. Actor from authorization. Never persist proof, identifiers of payment destinations or raw field values. |

Every new validator is strict/error with explicit BSON types, required fields, enum, bounds and nested constraints. Preserve existing fields for 001–005 and enforce compatible conditional validation. Keep onboarding minimal records possible. Validate optional PIN shape whenever present. Forbid a newly written plaintext field by absence after blocking any legacy occurrence in preflight. A field explicitly cleared has no stored value. Defaults apply only to documented preferences without a clear state. Use data checks before enabling 006 where existing shapes are broader. No silent truncation or new collections.

**Verified local inventory under O11.** Existing 28 application collections plus one ledger, 29 automatic plus 57 secondary indexes and nine validators. Add two nonunique indexes, three validators and extend four validators. Result 28 + one, 29 + 59 = 88 indexes, 12 validated application collections, 16 deferred and six applied migrations. The ledger and ordering are specified in the migration design.

### Local migration record · 19 December 2026 IST

Prompt 016 implements the approved expansion through the existing model registry and nine independently verified steps. Index creation belongs exclusively to the incremental manifest. No new model for tenants or counters. Existing seller names remain in settings.legalName. The local [verification record](development/BUSINESS-SETTINGS-DATABASE-IMPLEMENTATION.md) distinguishes storage constraints from authorization, temporal and cryptographic checks. The Atlas baseline remains historical.

### Prompt 017 persistence usage · 19 December 2026 IST

No schema, index or migration changes. The [Prompt 017 implementation](development/BUSINESS-SETTINGS-PROFILE-SECURITY-IMPLEMENTATION.md) reads existing seller and outlet IDs, increments shared V on meaningful edits and O on changed outlets, and commits auditLogs and idempotencyKeys in one transaction. A no-op records only the safe receipt plus applicable authorization and proof state. Receipts have no expiry. Root-only settingsGrant remains digest-only, capped by family expiry and removed on successful protected consumption. No additional TTL. Onboarding now maps only the standard template and approved optional terms. Legacy fields remain migration blockers.

## 14. Customer Management

**Revision 23 December 2026 IST · Prompt 027 · 1.1.1 → 1.2.0-draft.** CM D01–D08 approved. This additive design extends §§4.5, 4.26, 4.27 and 13 only for the approved successor state. [Migration 007](development/CUSTOMER-MANAGEMENT-MIGRATION-DESIGN.md) is a design, with no changes applied.

### Customer document

Use §2 BSON types. All fields below are required except those marked ?. Omit optional data in storage, never persist null. Strict Mongoose and MongoDB strict/error validation use the [field rules](development/CUSTOMER-MANAGEMENT-DESIGN-v0.4.0.md#2-field-contract). Inputs cannot set derived or service-owned fields.

| Field | BSON structure and invariants |
|---|---|
| _id, tenantId | ObjectId. Automatic unique _id. Immutable server identity and tenant ownership. No outletId or mutable customer number. |
| name, nameKey, customerKind? | Display name s 1–200. Derived search s 1–600. Optional individual/business. |
| phone?, phoneKey?, email?, emailKey? | Contact strings ≤25 and ≤254 respectively. Associated normalized keys ≤16 and ≤254 respectively present iff source present. Preserve display form per design. |
| registrationType, gstin?, stateCode? | regular, unregistered or legacy composition. Registered requires uppercase matching GSTIN and supported state. Unregistered forbids GSTIN. Legacy composition read-only. No artificial tax defaults. |
| billingAddress?, shippingAddress? | Closed §3 Address without nested IDs. Country IN, supported state, optional six-digit PIN. Billing matches stated customer state when both exist. |
| preferredPriceTier?, creditDays?, notes? | retail or wholesale, integer 0–365, plain text 1–2,000. No inherited tier, due date or monetary balance persisted. |
| active, archivedAt?, archivedBy? | Boolean. New active. Archive sets UTC date and actor ObjectId together. Restore unsets both. Active forbids both. Historical inactive rows may lack both when provenance is unknown. |
| version, createdAt, updatedAt, createdBy?, updatedBy? | Positive safe integer starting at 1 and UTC dates ordered by creation then modification. New writes set actor ObjectIds from current authority. Preserve creation metadata. Missing historical actors remain absent. |

Validate bounded integral BSON numeric values (int, long or double with integral value), closed nested shapes, state allowlist, conditional GSTIN prefix, contact/key presence and lifecycle pairs. Validate exact canonical keys on service writes and in preflight. Only a real mutation changes version, updatedBy and updatedAt. Keep the three non-unique §4.5 indexes. Add only the six explicitly named [007 indexes](development/CUSTOMER-MANAGEMENT-MIGRATION-DESIGN.md#2-ordered-operations). No contact, GSTIN or name uniqueness.

### Shared collections

Keep all 006 variants and indexes intact. Add closed, disjoint customer branches in both model and database validators. Exclude reserved customer action, domain, target and revision markers from the generic legacy branch. Never let a malformed customer row fall through as a generic event.

| Collection | New variant |
|---|---|
| auditLogs | _id, tenantId, actorId, targetId ObjectIds. domain customers, targetType customer. action from the table below. occurredAt and createdAt UTC, correlationId s 1–128, customerVersion positive safe integer and changedFields array of 1–14 unique allowlisted identifiers. No other fields. Append only. |
| idempotencyKeys | _id, tenantId, actorId and resultId ObjectIds, operation customers.v1, key base64url 22–64, requestHash 64 lowercase hex, digestKeyId s 1–64, responseCode 200 or 201, customerVersion positive safe integer, changed boolean, createdAt UTC. No other fields. Existing U(tenantId,operation,key) applies. No TTL. |

| Action | Permitted changedFields |
|---|---|
| customer.create | Supplied master fields including name and registrationType, plus active. |
| customer.update | Actual changed or cleared subset of name, customerKind, registrationType, gstin, stateCode, phone, email, billingAddress, shippingAddress, preferredPriceTier, creditDays, notes. |
| customer.archive / customer.restore | Exactly active. |
| customer.duplicateOverride | Exactly duplicateOverride. Additional event in the same transaction as create, update or restore. |

Store only field identifiers, never before/after, notes, raw reasons, contact values, proofs or matched party IDs. Every target, receipt and event is scoped to the same tenant and principal. Project customerVersion as version. Creation receipts require changed=true and version 1. Preserve Settings and personal history and their original constraints. No new financial collections or indexes on posted documents.

## 15. Product Management

**Revision 25 December 2026 IST · Prompt 033 · 1.2.0 → 1.3.0-draft.** This extends §§4.7, 4.26 and 4.27. [Migration 008](development/PRODUCT-MANAGEMENT-MIGRATION-DESIGN.md) was implemented in Prompt 034 and was [applied to the Atlas Sandbox](development/ATLAS-UPGRADE-008-RECORD.md) on 25 December 2026 IST.

### Product document

Fields are required unless marked ?. Omit absent values and never store null. Validate with strict Mongoose and MongoDB strict/error rules.

| Field | BSON structure and rules |
|---|---|
| _id, tenantId | ObjectId, immutable. No outletId. |
| name, nameKey | s 1–200 and derived s 1–600. |
| sku, skuNormalized | s 1–64 each. Unique by tenantId and skuNormalized. |
| type, unit | goods or service, and one of the fifteen unit codes. Goods exclude hour and service. |
| category?, categoryKey? | s 1–100 and derived s 1–300. Present together. |
| barcode? | s 1–64. Not unique. |
| retailPrice, wholesalePrice?, indicativePurchaseCost? | Decimal128, 0 to 9999999999.999999, at most six decimals. |
| priceMode? | inclusive or exclusive. Absent means undecided or not applicable. |
| hsnSac? | Digits only, matched to type. |
| taxCategoryId? | ObjectId of a tax category in the same business. Never null. |
| lowStockThreshold? | Decimal128, 0 to 999999999.999, at most three decimals. Goods only. |
| active, archivedAt?, archivedBy? | Archive sets the pair. Restore removes it. Active forbids it. |
| version, createdAt, updatedAt, createdBy, updatedBy | Positive safe integer, UTC dates in order and ObjectId actors. |

The database cannot check that a tax category belongs to the same business. The service checks it inside the transaction, and migration verification rejects a foreign link. The 008 validator requires canonical decimals. It rejects excess decimals, trailing zeros, negative values, NaN and infinity. (Corrected in Prompt 034. The design said the database could not check scale.)

### Shared collections

Keep every 007 rule and add closed branches. Exclude product markers from the earlier branches so that a malformed product record cannot pass as another type.

| Collection | New variants |
|---|---|
| auditLogs | domain products, targetType product, productVersion, changedFields and optional importId, plus the existing scoped actor, target, time and correlation fields. Append only. |
| idempotencyKeys · products.v1 | Customer receipt shape with productVersion in place of customerVersion. |
| idempotencyKeys · products.import.v1 | resultId is the import ID. created, updated and unchanged are integers 0–500 totaling 1–500. responseCode 201. No file content. |

| Action | Permitted changedFields |
|---|---|
| product.create | Supplied fields including sku, name, type, unit and retailPrice, plus active. |
| product.update | Changed subset of the thirteen editable product fields. |
| product.archive / product.restore | Exactly active. |
| product.duplicateOverride | Exactly duplicateOverride. |

The editable fields are sku, name, type, unit, category, barcode, retailPrice, wholesalePrice, priceMode, indicativePurchaseCost, hsnSac, taxCategoryId and lowStockThreshold. An importId appears only on create, update and duplicateOverride events. Receipts have no TTL.

## 16. Inventory

**Revision 26 December 2026 IST · Prompt 040 · 1.3.0 → 1.4.0-draft.** This extends §§4.7, 4.15–4.17, 4.26, 4.27 and 7. [Migration 009](development/INVENTORY-MIGRATION-DESIGN.md) was implemented in Prompt 041 and was [applied to the Atlas Sandbox](development/ATLAS-UPGRADE-009-RUNBOOK.md) on 27 December 2026 IST.

Fields are required unless marked ?. Omit absent values and never store null. Decimals are canonical, as in [§15](#15-product-management). Validate with strict Mongoose and MongoDB strict/error rules.

### stockBalances

| Field | BSON structure and rules |
|---|---|
| _id, tenantId, outletId, productId | ObjectId, immutable. One row per product and outlet. |
| quantity | Decimal128, 0 to 999999999.999, at most three decimals. |
| value | Decimal128, 0 to 999999999999999.999999, at most six decimals. Zero when quantity is zero. |
| averageCost | Decimal128, at most six decimals. Value divided by quantity, rounded half up. Zero when quantity is zero. |
| lastMovementDate | d. Always present, because a balance exists only after a movement. |
| sequence | Positive safe integer. Number of movements, and the version used for concurrency. |
| createdAt, updatedAt | UTC dates in order. |

The unused `version` path in the runtime schema was removed in 041, because `sequence` already serves that purpose.

### stockMovements

| Field | BSON structure and rules |
|---|---|
| _id, tenantId, outletId, productId, actorId, createdAt | ObjectIds and UTC date. |
| kind | opening or adjustment in 009. Later modules add the other kinds in §4.16 with their own migration. |
| sourceType, sourceId, sourceLineId | stockAdjustment, the adjustment ID and "1". |
| sequence | Opening is exactly 1. Adjustments are 2 or more. The unique index then allows one opening per product. |
| businessDate | d, not before the previous movement. |
| deltaQty, deltaValue | Signed Decimal128 with three and six decimals. An adjustment quantity is never zero. Value never has the opposite sign to quantity. |
| unitCost | Entered cost, or the rounded average for a removal. |
| quantityAfter, valueAfter | Balance after this movement, under the balance rules. |
| reason? | Reason code. Absent for opening. |

### stockAdjustments

| Field | BSON structure and rules |
|---|---|
| _id, tenantId, outletId, productId, actorId, createdAt | ObjectIds and UTC date. |
| kind | opening, increase or decrease. |
| quantity | Decimal128, above zero, or zero for opening. |
| unitCost? | Required for an increase and for an opening above zero. Otherwise absent. |
| businessDate | d. |
| reason? | Required code for increase and decrease, matched to kind. Absent for opening. |
| note? | s 1–200. Required when the reason is other. |

This makes `reason` optional in §§4.16 and 4.17, because an opening needs none. The database cannot check that rows agree with each other. The service guarantees it in the transaction, and reconciliation tests compare every balance with its movements.

### Shared collections

| Collection | Change |
|---|---|
| products | Optional `stockFence`, a positive safe integer. Internal. Never returned, and not part of the product version or activity. |
| auditLogs | domain inventory, targetType stockAdjustment, actions inventory.opening, inventory.increase and inventory.decrease, productId, stockSequence and changedFields exactly ["stock"]. No quantity, cost, reason or note. |
| idempotencyKeys · inventory.v1 | resultId is the adjustment ID, with productId, stockSequence and responseCode 201. No TTL. |

Exclude inventory markers from the earlier branches so that a malformed record cannot pass as another type.

## 17. Suppliers and Purchases

**Revision 27 December 2026 IST · Prompt 046 · 1.4.0 → 1.5.0-draft.** This extends §§3, 4.6, 4.9, 4.11, 4.14, 4.16, 4.26, 4.27 and 7. [Migration 010](development/PURCHASES-MIGRATION-DESIGN.md) is implemented and tested on isolated local databases in Prompt 047. It is not applied to Atlas.

Fields are required unless marked ?. Omit absent values and never store null. Decimals are canonical, as in [§15](#15-product-management). Money is a non-negative Int64 unless stated. Validate with strict Mongoose and MongoDB strict/error rules.

### suppliers

| Field | BSON structure and rules |
|---|---|
| _id, tenantId | ObjectId, immutable. No outlet. |
| name, nameKey, phone?, phoneKey?, email?, emailKey?, notes? | As customers in [§14](#14-customer-management). |
| registrationType, gstin?, stateCode? | regular and composition require GSTIN and matching state. unregistered forbids GSTIN. |
| address? | Closed §3 Address. Its state matches stateCode when both exist. |
| paymentDays? | Integer 0–365. |
| purchaseFence? | Positive safe integer. Internal. Never returned, and not part of the version or activity. |
| active, archivedAt?, archivedBy?, version, createdAt, updatedAt, createdBy, updatedBy | As customers. Actors are always present, because no older rows exist. |

### purchases

| Field | BSON structure and rules |
|---|---|
| _id, tenantId, outletId, supplierId, createdBy, createdAt, updatedAt, version | ObjectIds, UTC dates and positive safe integer. |
| status | draft, posted or cancelled. Only draft to posted and posted to cancelled. |
| supplierBillNumber, billNumberNormalized | s 1–50 as typed. Normalized to NFC, upper case and no spaces. |
| fiscalYear | s such as 2026-27, April to March, from businessDate. |
| businessDate, receivedDate, dueDate? | d. Bill date, goods received date, and due date on or after the bill date. |
| priceMode | exclusive or inclusive. |
| lines | 0–100 for a draft, 1–100 otherwise. lineId is "1" to "100" by position. |
| billDiscountMinor?, roundOffMinor? | Money, and Int64 from −100 to 100. As entered. |
| supplier?, buyer?, placeOfSupply?, totals?, postedAt?, postedBy? | Absent on a draft. All required once posted. |
| cancellation? | {date:d, reason:s 1–200, valuationDifference:signed Decimal128 with six decimals, actorId:id, createdAt:t}. Required exactly when cancelled. |

A draft line holds lineId, productId, quantity, unitPrice, discountMinor? and gst? with treatment, rate? and claimable?. A posted line keeps these and adds sku, name, type, unit, hsnSac?, grossMinor, allocatedDiscountMinor, taxableMinor, tax, totalMinor and, for goods only, inventoryValue. In tax, cessMinor is zero, recoverableMinor is the claimable GST, and categoryId and rateVersionId are absent, because the rate comes from the paper bill. totals.roundingMinor holds the round-off. Posting never changes afterwards, except for status, cancellation, version and updatedAt. attachmentId stays absent.

### supplierPayments

| Field | BSON structure and rules |
|---|---|
| _id, tenantId, outletId, purchaseId, supplierId, actorId, createdAt | ObjectIds and UTC date. Append only. |
| kind | payment or reversal in 010. refund waits for v0.8.0. |
| amountMinor, method, businessDate | Money above zero, Method, d. |
| reference? | s 1–100, on payments only. |
| reversesId?, reason? | Required together on a reversal and absent on a payment. |

### documentBalances

| Field | BSON structure and rules |
|---|---|
| _id, tenantId, outletId, sourceId, partyId, createdAt, updatedAt | ObjectIds and UTC dates. partyId is the supplier. |
| sourceType | purchase in 010. |
| originalMinor, adjustedMinor, settledMinor, outstandingMinor | Bill total, cancelled amount (zero or the whole total), payments net of reversals, and original − adjusted − settled. |
| refundedMinor, creditMinor, returnedLines | Zero, zero and an empty array until v0.8.0. |
| open | b. True exactly when outstandingMinor is above zero. |
| documentDate, dueDate? | d. Copied from the posted bill and never changed. |
| lastEventDate, version | d of the latest bill, payment, reversal or cancellation, and positive safe integer. |

### stockMovements

| Kind | Rules |
|---|---|
| purchase | sourceType purchase, sourceId the purchase, sourceLineId the line. deltaQty above zero and deltaValue zero or more, equal to the line's inventoryValue. unitCost is value ÷ quantity, rounded. sequence is 1 or more. No reason. |
| purchaseCancellation | sourceType purchaseCancellation, sourceId the purchase, sourceLineId "1", one row per product. deltaQty below zero and deltaValue zero or less. unitCost is the average before removal. sequence is 2 or more. No reason. |

businessDate is the received date or the cancellation date. The unique sequence index still allows one first entry per product, whether an opening or a purchase.

### Shared collections

| Collection | Change |
|---|---|
| auditLogs · suppliers | domain suppliers, targetType supplier, actions supplier.create, supplier.update, supplier.archive, supplier.restore and supplier.duplicateOverride, supplierVersion and changedFields, as customers. |
| auditLogs · purchases | domain purchases, targetType purchase, actions purchase.create, purchase.update, purchase.discard, purchase.post, purchase.cancel, purchase.payment and purchase.reversal, purchaseVersion, paymentId for the last two, and changedFields exactly ["purchase"]. No bill number, amount, reference or reason. |
| idempotencyKeys · suppliers.v1 | As customers.v1, with supplierVersion. |
| idempotencyKeys · purchases.v1 | kind, resultId, purchaseId, purchaseVersion, changed and responseCode 200 or 201. No TTL. |

purchaseVersion is the draft version for draft actions and the balance version otherwise, as in the API receipt.

Exclude the new markers from the earlier branches so that a malformed record cannot pass as another type. The database cannot check that rows agree with each other. The service guarantees it in the transaction, and reconciliation tests compare every bill with its balance, payments and movements.
