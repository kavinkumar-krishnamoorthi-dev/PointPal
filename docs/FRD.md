# PointPal | Functional Requirements Document
Version 1.5.0 • Suppliers and Purchases over v1.4.0

## 1. Scope and governance
Approved: India, retail and wholesale, B2B and B2C, GST and non-GST businesses, credit notes and purchase returns, no negative stock, weighted average costing, Angular/NestJS/MongoDB Atlas/AWS/GitHub. Development environment first. Single owner and outlet initially; tenant isolation from day one. All numbered requirements below are MVP unless explicitly marked pending. Detailed rules introduced here are proposed defaults, not additional user approvals.

## 2. Shared behavior and field conventions
- R = required; O = optional; C = conditional; S = system generated. All identifiers, timestamps, tenant and outlet scope are server controlled. Dates display in Asia/Kolkata; timestamps stored in UTC. Currency INR; financial year April–March.
- Lists provide search, pagination, sort, date/status filters where applicable, empty/loading/error states and permission-scoped exports. Forms preserve entered values on recoverable errors, show field-specific errors and confirm destructive actions. Archive referenced master records rather than delete. Archived masters remain visible in history.
- Server validates every mutation, recalculates totals, checks tenant membership, and rejects stale edits. Posting and reversal requests are idempotent. Concurrent requests cannot oversell or duplicate documents. Audit actor, time, reason and before/after values for sensitive changes. For Business Settings only, D12 uses action, field names and committed version in place of raw deltas and free-text reasons.
- Monetary totals use integer paise; quantities and unit costs use exact decimal arithmetic with proposed quantity precision of 3 decimals and cost precision of 6 decimals. Tax and discount rounding policy requires accountant approval. No binary floating-point for financial calculations.

## 3. Module requirements

### 3.1 Authentication
Register and securely access a business.

#### FR-AUTH-01 — Signup
- Fields: Business name R; owner name R; email R; password R; confirmation R; terms acceptance R.
- Behavior and validation: Validate email and unique account; proposed 12?128 character password; verify email before activation. Create tenant, owner membership, default outlet and settings atomically.
- Acceptance AC-AUTH-01: Valid registration creates exactly one tenant; duplicate email does not create another; unverified user cannot access business data.

#### FR-AUTH-02 — Login
- Fields: Email R; password R.
- Behavior and validation: Verify password hash and account status; rate limit; generic invalid credentials message; short-lived access JWT and rotating refresh session.
- Acceptance AC-AUTH-02: Correct credentials open dashboard or onboarding; incorrect credentials reveal no account existence.

#### FR-AUTH-03 — Forgot/reset password
- Fields: Email R; reset token S; new password R; confirmation R.
- Behavior and validation: Send single-use expiring token via email; store token hash; revoke existing sessions after reset.
- Acceptance AC-AUTH-03: Expired/reused token rejected; old password and refresh sessions no longer work.

#### FR-AUTH-04 — Logout/session
- Fields: Current session S.
- Behavior and validation: Revoke refresh session, clear browser credentials; access token expires promptly; protect every API by membership.
- Acceptance AC-AUTH-04: Logged-out user cannot refresh; cross-tenant request denied.


### Authentication and onboarding amendment (2026-12-08)

- **FR-AUTH-01 / AC-AUTH-01** ? The signup screen retains the original fields, including password confirmation and terms acceptance. Confirmation is checked in Angular. One transaction creates a pending user and tenant, owner membership, default outlet, incomplete settings, verification token hash and email outbox job. The tenant starts with onboarding status `incomplete`. Successful verification activates the user and tenant and leaves onboarding incomplete. Concurrent or repeated signup for the same normalized email cannot create another business.
- **FR-AUTH-01 / AC-AUTH-01** ? A verified owner can sign in, check onboarding status, complete onboarding and manage the current session. Business operations, including dashboard data and regular business settings, require onboarding status `complete`. Completion requires the legal name, business and default outlet addresses, business state, registration type, invoice and credit note series, template and default price tier already defined by the settings and outlet design. At completion both addresses require a six-digit PIN string whose first digit is nonzero. The business state must agree with the business address. GSTIN is required when applicable and must agree with the registration state. INR and Asia/Kolkata are fixed. Optional profile and invoice preferences remain optional. Missing information stays absent during signup. Unsupported tax treatments remain subject to existing validation gates.
- **FR-AUTH-01 / AC-AUTH-01** ? Verification links expire after 24 hours. Resend is rate-limited and returns the same acknowledgement for eligible, unknown and already verified addresses. Successful verification makes all remaining verification links for that user unusable.
- **FR-AUTH-02 / AC-AUTH-02** ? Use Argon2id, the proposed 12 to 128 character policy for new passwords, a 10-minute access JWT and a rotating refresh family with a 14-day absolute lifetime.
- **FR-AUTH-03 / AC-AUTH-03** ? Reset links expire after 15 minutes. Angular checks password confirmation. Reset consumes the token and revokes all sessions atomically.
- **FR-AUTH-04 / AC-AUTH-04** ? Refresh rotation detects reuse and revokes the family. Refreshes are coordinated across requests and browser tabs. Logout revokes the current family and clears browser credentials.
- **FR-SET-04 / AC-SET-04** ? Deliver account settings after core authentication and onboarding. Profile responses return the version required to apply a concurrent-safe edit.

### 3.2 Dashboard
Show reconciled operational indicators.

#### FR-DASH-01 — Overview
- Fields: Date range R default current month; outlet S.
- Behavior and validation: Show net issued sales, net posted purchases, expenses, receipts, supplier payments, outstanding receivables/payables; separate period flows from as-of balances. Exclude drafts and reverse posted adjustments.
- Acceptance AC-DASH-01: Cards match reports for identical date scope; unpaid balance includes older invoices.

#### FR-DASH-02 — Charts and navigation
- Fields: Period R; metric R.
- Behavior and validation: Show sales/purchases/expenses trends, recent invoices, low-stock count and shortcuts to create sale/purchase/customer. Link cards to filtered lists.
- Acceptance AC-DASH-02: Empty business displays zeros; drill-down totals reconcile; loading failure offers retry.


### 3.3 Customers
Manage retail and wholesale buyers.

#### FR-CUS-01 — Create/edit
- Fields: Name R; phone O; email O; GSTIN C; registration type R; billing address O; shipping address O; state C; credit terms O; notes O.
- Behavior and validation: Validate contact formats and GSTIN structure where applicable; warn on duplicates; preserve historical snapshots; B2B tax fields required when applicable.
- Acceptance AC-CUS-01: Valid customer appears in invoice selector; editing address does not alter issued invoice.

#### FR-CUS-02 — List/archive
- Fields: Search O; registration/status filters O.
- Behavior and validation: Search name, phone, GSTIN; archive only for future selection; retain history.
- Acceptance AC-CUS-02: Archived customer cannot be selected for new sale but history remains.

#### FR-CUS-03 — Transactions
- Fields: Customer R; date range O.
- Behavior and validation: Show invoices, credit notes, payments, refunds, outstanding and unapplied credits; link original records.
- Acceptance AC-CUS-03: Partial receipt and credit note reduce balance once; refunds reconcile.


### 3.4 Suppliers
Maintain vendors and payable history.

#### FR-SUP-01 — Create/edit
- Fields: Name R; GST registration type R; GSTIN C; state C; address O; phone O; email O; payment terms O; notes O.
- Behavior and validation: Validate registration and address fields; duplicate warning; snapshot supplier on purchase.
- Acceptance AC-SUP-01: Supplier can be selected in purchase; changes do not alter posted bills.

#### FR-SUP-02 — List/archive
- Fields: Search O; status O.
- Behavior and validation: Filter by name/GSTIN/phone; archive preserves bills.
- Acceptance AC-SUP-02: Archived supplier unavailable for new purchase.

#### FR-SUP-03 — Transactions
- Fields: Supplier R; date range O.
- Behavior and validation: Show bills, returns, payments, refunds, credits and payable balance.
- Acceptance AC-SUP-03: Supplier ledger reconciles to payables report.


### 3.5 Products
Maintain goods and service catalog.

[§11](#11-product-management) governs v0.5.0 where it differs from the items below.

#### FR-PRD-01 — Create/edit
- Fields: Name R; SKU R; type goods/service R; unit R; category O; barcode O; retail price R; wholesale price O; purchase cost O; HSN/SAC C; tax category C; low-stock threshold O.
- Behavior and validation: Unique SKU per tenant; nonnegative prices; exact quantities; goods track stock, services do not. Wholesale price defaults to retail if absent; price override audited on draft. Opening stock via inventory only.
- Acceptance AC-PRD-01: Duplicate SKU rejected; service excluded from stock; wholesale price used when selected.

#### FR-PRD-02 — Bulk CSV
- Fields: CSV R; import mode R; SKU R per row.
- Behavior and validation: Provide template, preview and row errors; proposed all-or-nothing import; update by SKU; reject stock changes via catalog import.
- Acceptance AC-PRD-02: Invalid row prevents commit; retry does not duplicate SKU.

#### FR-PRD-03 — List/archive
- Fields: Search O; type/category/status O.
- Behavior and validation: Show SKU, name, price, tax and current stock; archive preserves references.
- Acceptance AC-PRD-03: Archived products excluded from new transactions.


### 3.6 Sales invoices
Issue bills and collect customer payments.

#### FR-SAL-01 — Draft create/edit
- Fields: Customer C (walk-in allowed for eligible B2C); date R; due date C; price tier R; place of supply C; lines R: product, quantity, unit price, discount, tax category; notes O.
- Behavior and validation: At least one line; positive quantity; discounts cannot exceed base; calculate tax server-side; no stock movement or number allocation until issue.
- Acceptance AC-SAL-01: Draft can be edited; stock and receivables unchanged.

#### FR-SAL-02 — Issue invoice
- Fields: Draft ID R; idempotency key R.
- Behavior and validation: Validate GST treatment and stock for all goods; atomically allocate unique series number, snapshot seller/buyer/items/tax, deduct stock, record cost and receivable. Issued document immutable.
- Acceptance AC-SAL-02: Two simultaneous sales for last unit: only one succeeds; failed issue leaves no partial records.

#### FR-SAL-03 — History and PDF
- Fields: Invoice ID R; template O; filters O.
- Behavior and validation: List draft/issued/adjusted documents; derive unpaid/partial/paid/overdue separately. PDF generated from snapshots; retry PDF without reissuing; print/download.
- Acceptance AC-SAL-03: Changing product price or settings does not change historical invoice totals.

#### FR-SAL-04 — Payments received
- Fields: Invoice R; amount R; date R; method R; reference O.
- Behavior and validation: Positive amount up to outstanding; cash/UPI/card/bank transfer/other recorded manually; no payment gateway; reverse errors with audit.
- Acceptance AC-SAL-04: Two receipts of 300 and 700 settle a 1000 invoice; duplicate request has no effect.

#### FR-SAL-05 — Credit note / sales return
- Fields: Original invoice R; lines or value adjustment R; quantity C; reason R; restock flag C; date R.
- Behavior and validation: Limit cumulative return to original quantity/value; use original tax and discount snapshots. Restock only saleable returned goods at original issue cost; price-only credit no stock movement. Reduce outstanding; excess becomes customer credit or recorded refund, not negative receivable.
- Acceptance AC-SAL-05: Return of 2 from 5 permits at most 3 more; paid invoice return creates credit/refund; non-restock return leaves stock unchanged.


### 3.7 Purchases
Record supplier bills, stock receipts and payments.

#### FR-PUR-01 — Draft bill
- Fields: Supplier R; supplier bill number R; bill date R; due date C; lines R: product, quantity, unit cost, discount, tax; place of supply C; attachment O.
- Behavior and validation: Validate positive quantities, duplicate supplier bill by supplier/financial year, tax and recoverability classification. Draft no stock/payable effect.
- Acceptance AC-PUR-01: Duplicate bill rejected at posting; draft can be edited.

#### FR-PUR-02 — Post purchase
- Fields: Draft ID R; idempotency key R.
- Behavior and validation: Atomically post bill, increase goods stock, recalculate weighted average cost, record movements and payable; services no stock. No duplicate expense recognition.
- Acceptance AC-PUR-02: Posting 10 units increases stock by 10 exactly once; failure rolls back.

#### FR-PUR-03 — History/payment
- Fields: Bill R; amount R; date R; method R; reference O.
- Behavior and validation: List and filter bills; positive payment up to payable; record reversal instead of deletion.
- Acceptance AC-PUR-03: Partial payments reduce payable; overpayment rejected.

#### FR-PUR-04 — Purchase return
- Fields: Original bill R; lines/quantity R; reason R; date R.
- Behavior and validation: Limit to unreturned original quantities and available stock; use original bill values/tax for supplier adjustment, current weighted cost for inventory removal; record valuation difference separately. Excess supplier credit tracked or refunded.
- Acceptance AC-PUR-04: Return exceeding stock rejected; paid bill return creates supplier credit; retry does not duplicate movement.


### 3.8 Inventory
Maintain accurate quantity and valuation.

#### FR-INV-01 — Stock list
- Fields: Product/category/status filters O.
- Behavior and validation: Show on-hand, unit, average cost, stock value and threshold. Goods only.
- Acceptance AC-INV-01: Quantity equals signed movement sum; zero-stock goods visible.

#### FR-INV-02 — Opening stock/adjustment
- Fields: Product R; quantity R; direction R; reason R; date R; unit cost C.
- Behavior and validation: Opening balance once per product before movements; additions require cost; reductions use current average; reject negative resulting quantity. No direct balance editing.
- Acceptance AC-INV-02: Adjustment with insufficient stock fails; reason and actor appear in history.

#### FR-INV-03 — Movement history
- Fields: Product O; date range O; movement type O.
- Behavior and validation: Show opening, purchase, sale, returns, adjustment, quantity delta, cost, source reference and running balance.
- Acceptance AC-INV-03: Every posted stock mutation has a linked movement; draft has none.

#### FR-INV-04 — Low-stock alerts
- Fields: Threshold O per product.
- Behavior and validation: Alert when on-hand <= threshold; zero threshold alerts on zero stock; resolve after replenishment.
- Acceptance AC-INV-04: Stock 3 with threshold 5 appears; replenishment to 6 removes alert.


### 3.9 Expenses
Track non-purchase operating expenditure.

#### FR-EXP-01 — Create/edit expense
- Fields: Category R; date R; amount R; payment method R; description O; payee O; receipt O; tax details C.
- Behavior and validation: Positive amount; record paid expenses only in MVP; warn against duplicate purchase bill; edit with audit; void rather than delete.
- Acceptance AC-EXP-01: Expense appears once in report; void removes net effect; purchase not counted again.

#### FR-EXP-02 — List/categories
- Fields: Date/category/method/status filters O; category name R.
- Behavior and validation: Search/filter/export; unique active category name; archive used categories; private attachment access.
- Acceptance AC-EXP-02: Archived category remains in historical reports; another tenant cannot fetch receipt.


### 3.10 Reports
Provide operational and GST summaries.

#### FR-RPT-01 — Sales and purchases
- Fields: Date range R; party/product/status filters O.
- Behavior and validation: Show gross, discounts, taxable base, tax, returns and net totals; use posting/document dates consistently per report definition.
- Acceptance AC-RPT-01: Totals match source documents; drafts excluded.

#### FR-RPT-02 — Customer/supplier balances
- Fields: As-of date R; party O.
- Behavior and validation: Show opening period balance, bills, adjustments, payments, credits/refunds and closing outstanding; aging by due date.
- Acceptance AC-RPT-02: Historical as-of excludes later payments; sum matches dashboard.

#### FR-RPT-03 — Product and stock
- Fields: Date/as-of R; category/product O.
- Behavior and validation: Show sold quantity net returns, net revenue excluding tax, cost of goods sold and indicative gross margin; stock movements and valuation.
- Acceptance AC-RPT-03: Stock report reconciles to ledger; non-restocked return does not reverse COGS.

#### FR-RPT-04 — Expense and GST
- Fields: Date range R; category/tax type O.
- Behavior and validation: Expense category totals; GST outward/inward taxable values and tax components, exempt/non-GST separately; input credit eligibility flagged, not assumed.
- Acceptance AC-RPT-04: GST report ties to posted tax snapshots and credit adjustments; non-GST documents excluded from GST liability.

#### FR-RPT-05 — Export
- Fields: Report type R; filters R.
- Behavior and validation: CSV export same filters and totals; escape spreadsheet formula injection; tenant scope enforced.
- Acceptance AC-RPT-05: Export matches screen and cannot include other tenant data.


### 3.11 Settings
Configure business identity and billing rules.

#### FR-SET-01 — Business profile
- Fields: Legal name R and trade name O (D01); address R; state R; phone/email O; logo O; registration type R; GSTIN C.
- Behavior and validation: GSTIN required for applicable registration; state consistency validation; non-GST cannot charge GST; composition treatment pending validation.
- Acceptance AC-SET-01: New invoices reflect settings; issued snapshots unchanged.

#### FR-SET-02 — Tax and numbering
- Fields: Tax category R; effective date R; rate R; invoice series R; financial year S.
- Behavior and validation: Effective-dated rates; unique document number per applicable registration/year; separate credit note series; no reuse of issued numbers.
- Acceptance AC-SET-02: Changing rate affects future drafts only after recalculation; issued totals stable.

#### FR-SET-03 — Templates/preferences
- Fields: Template R; payment details O; terms O; default price tier O; timezone S; currency S.
- Behavior and validation: A4 and 80 mm thermal with gated 58 mm (D08); validate logo and file type; preview; INR and India timezone fixed initially.
- Acceptance AC-SET-03: Preview renders sample; selected template prints required fields.

#### FR-SET-04 — Account/security
- Fields: Owner profile R; current/new password C.
- Behavior and validation: Change password with current password verification; revoke all sessions and require sign-in again; show personal account activity.
- Acceptance AC-SET-04: Incorrect current password rejected; all sessions revoked after change.

## 4. Cross-module financial rules
### 4.1 GST and document calculation
Determine tax using seller registration, supply type, place of supply, item classification and applicable effective date; do not infer solely from billing address. For eligible intrastate supply split GST into CGST and SGST/UTGST; interstate uses IGST. Non-GST seller must not charge GST. Exempt, nil-rated and non-GST categories remain distinct. Tax-inclusive base = gross / (1 + rate); exclusive tax = taxable base × rate. Allocate invoice-level discount proportionally to eligible lines with deterministic residual allocation. Store tax components and rounding adjustments. Example: 2 × INR 1,000 less 10% = 1,800 taxable; illustrative 18% tax = 324; total 2,124. Statutory invoice fields, HSN rules, composition, reverse charge, cess, e-invoice and e-way bill applicability require specialist review before launch. Unsupported transactions must be blocked or clearly excluded, not silently misclassified.

### 4.2 Weighted average inventory
Proposed perpetual moving weighted average: (old stock value + incoming inventory cost) / (old quantity + incoming quantity). Recoverable input GST excluded from cost; nonrecoverable tax included where appropriate. Example: 10 units at 100 plus 10 at 140 gives 20 at 120; sale of 5 records COGS 600 and leaves 15 valued at 1,800. Sales returns restocked at original issue cost; purchase returns remove current average cost and separately record difference from supplier credit. Zero quantity resets remaining value to zero with audited rounding residual. Backdated stock posting before later movements is blocked in MVP unless a controlled recalculation process is approved. Negative stock prohibited in all flows including reversals.

### 4.3 Document lifecycle and balances
Draft → issued/posted → partially or fully adjusted by linked documents. Draft may be discarded; posted records cannot be overwritten or hard deleted. Cancellation only through authorized audited reversal consistent with tax rules. Payment state is derived separately: unpaid, partial, paid; overdue when due date passed and outstanding positive. Customer outstanding = issued totals minus valid allocated receipts and credits; supplier outstanding analogous. Excess credits/refunds tracked separately. Proposed MVP allocation is one payment to one bill; no unallocated advance payments except credits created by returns. Refunds are recorded manually and cannot exceed available credit. No full general ledger or statutory filing engine.

### 4.4 Workflow diagrams (Mermaid)
```mermaid
flowchart TD
 A[Purchase draft] --> B[Validate and post]
 B --> C[Stock increases and average cost updates]
 B --> D[Supplier payable]
 C --> E[Sales draft]
 E --> F{Sufficient stock and valid tax?}
 F -- No --> G[Reject without changes]
 F -- Yes --> H[Issue atomically]
 H --> I[Stock decreases and COGS recorded]
 H --> J[Customer receivable]
 J --> K[Receipt or credit note]
 D --> L[Payment or purchase return]
```

## 5. Nonfunctional requirements and acceptance gates
- NFR-01 Security: TLS, password hashing, secure HttpOnly refresh cookie, CSRF protection where applicable, rate limiting, input validation, private attachments and tenant-scoped access. Test ID substitution across every resource.
- NFR-02 Reliability: atomic posting, idempotency, audit trails, backup and restore drill. Test forced transaction failure and concurrent posting.
- NFR-03 Performance (proposed targets): p95 list API under 1 second and issue under 2 seconds excluding PDF under a representative 20 concurrent-user dev workload; validate with agreed dataset and infrastructure.
- NFR-04 Accessibility: keyboard-operable forms, labeled controls, readable errors, responsive desktop/tablet layout; target WCAG 2.2 AA for core workflows.
- NFR-05 Data protection: minimize personal data, restrict exports, define retention and deletion policy before production; no secrets in Git or logs.
- NFR-06 Operations: structured logs with correlation IDs, health endpoint, monitoring and alerts; proposed daily backup and restore objectives to be agreed with budget.

## 6. Release acceptance scenarios
| ID | Scenario | Expected result |
|---|---|---|
| UAT-01 | Signup and onboarding | Tenant, owner and outlet created; business settings ready |
| UAT-02 | Purchase 10 at 100 then 10 at 140 | Stock 20; average 120 |
| UAT-03 | Sell 5 units | Stock 15; COGS 600; invoice and receivable recorded |
| UAT-04 | Concurrent sales exceed available stock | Only valid transaction commits |
| UAT-05 | Partial payment then full settlement | Outstanding reaches zero without duplicate receipts |
| UAT-06 | Return against paid sale | Credit/refund tracked; stock restored only if saleable |
| UAT-07 | Purchase return exceeds stock | Rejected without financial or inventory changes |
| UAT-08 | GST intra/interstate and non-GST sale | Correct configured tax components; no GST charged by non-GST seller |
| UAT-09 | Edit master after invoice issue | Historical invoice unchanged |
| UAT-10 | Cross-tenant ID and attachment access | Denied; no data leakage |
| UAT-11 | Dashboard/report reconciliation | Source documents, balances and stock agree |
| UAT-12 | Backup restoration | Test dataset restored and reconciled |

## 7. Open decisions and exclusions
- Accountant review: statutory GST fields, rates, place-of-supply exceptions, composition scheme, cess, reverse charge, credit-note timing, tax rounding, input credit and e-invoice/e-way bill applicability. No claim of certified compliance.
- Owner review: A4/thermal layouts, wholesale pricing overrides, payment allocation, refund handling, backdating restrictions, precision, opening balances for existing businesses, expense tax handling and performance targets.
- Deferred: mobile apps, multi-outlet/staff UI, offline billing, subscriptions, payment gateway, full accounting, statutory filing integrations unless legally required for selected customers.
- Existing local dashboard HTML/CSS and competitor workflows not reviewed; UI design pending. AWS budget, region and Git branch policy remain proposals. No implementation or infrastructure created.

## 8. Traceability and sign-off
Basis: Thought.txt; PointPal planning v0.2 Scope.md and LLD.md; user-approved technology, market, module and business-rule decisions. Each FR ID maps to its same-suffix AC ID; UAT scenarios cover cross-module integration. All detailed defaults require owner review; tax rules require specialist validation. Next: approve FRD, update HLD/LLD, finalize schema and API contracts, then build and test module by module.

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

- 2026-12-09. Prompt 010 amendment for FR-AUTH-01 and AC-AUTH-01. Verified owners complete a four-step wizard. Both business and outlet addresses require a six-digit PIN string starting with a nonzero digit when completing setup. Incomplete tenants may omit PINs. Other address consumers keep their existing rules. The wizard uses regular or unregistered GST status and the existing outlet and numbering settings.

- 2026-12-10. Prompt 011 updates FR-SET-04 and AC-SET-04. Authenticated password change revokes every session, including the current browser, invalidates recovery links and sends link-free confirmation. Versioned profile edits are limited to the owner name. Activity is personal and read-only.

## 9. Business Settings

**Revision 19 December 2026 IST · v1.0 → v1.1 · D01–D17.** Owner approved O01–O12 on 19 December 2026 IST for staged delivery. This section refines FR-SET-01–03 for v0.3.0. Personal FR-SET-04 stays separate. D01–D17 establish scope. Detailed limits and policies are proposed acceptance rules subject to [O01–O12](development/BUSINESS-SETTINGS-DESIGN-v0.3.0.md). Preserve valid onboarding values and existing documents. Prompt 017 enforces the approved onboarding payment restriction. See the implementation amendment below.

### Common workflow for FR-BS-01 through FR-BS-11

A verified owner with a current session, active membership, active tenant, completed onboarding and exactly one active outlet opens the relevant section, reads the current view, edits, validates, reviews sensitive effects and explicitly saves or cancels. Server derives all scope. A missing resource or foreign reference is indistinguishable. Deny inactive or incomplete access even through a direct URL. Empty lists and optional fields are valid read states. Cancel discards edits without a request.

Every configuration write depends on authenticated transaction revalidation, an idempotency key and positive expected settings version V. Outlet and registration also require outlet version O. Rate successor and retirement also require the targeted rate version. Apply one command per save. Success advances V once and records safe events per [LLD §10](LLD.md#10-business-settings). Advance O only for an actual outlet change. An identical current update has no business event or revision change. Stale attempts fail 409 even for matching values. Do not blindly retry. On 503 or lost response reconcile by receipt and reload. Deny unverified sensitive operations under [security §1](development/BUSINESS-SETTINGS-SECURITY-DESIGN.md). Given simultaneous submissions at V, when both edits change data, then only one commits and the loser sees a conflict without a partial edit.

Field lengths count Unicode code points after NFC and outer trimming. Reject control characters and blank strings, except normalized LF in designated multiline text. Preserve internal spacing. Required means at least one character. Omission in a section preserves that field. Supplied address, bank and numbering objects replace complete groups, omitting their optional children clears those children. Only explicitly nullable optional fields accept null to clear. Use separate actions to remove payment data or images. Never default a missing contact to personal identity. Reject out-of-contract fields with 400 and invalid combinations with 422. A legacy over-limit value remains readable and unchanged pending explicit correction. Validate edited fields and all affected cross-field invariants.

### FR-BS-01 · Business profile

Use settings.legalName from signup as confirmed during onboarding. Keep tenants.name as the original signup label. A missing legal name blocks migration review. Never populate it from an unrelated account. Required legal name 1–200, optional trade name 1–200, constitution plain text 1–80. Display trade name when present, otherwise legal name. Account business projection continues to use the legal name. Optional business email 3–254, one valid address, lowercase domain only. Phone uses the onboarding pattern, optional plus then one digit and 5–23 digits, spaces, parentheses, dots or hyphens. Website 9–2048 absolute HTTPS with host, no credentials or server fetch. These five optional fields accept null. Show current logo presence through BS-02 only.

Registered and outlet addresses require line1 1–200, optional line2 1–200, city/locality 1–100, supported two-digit State/UT, six-digit PIN beginning 1–9 and country IN. Validate complete replacement. State changes require BS-03. **AC01** Given two tenants, when one owner renames the business, then only that business projection and its profile audit change. Personal name, email, password, account version, other tenant and prior snapshots stay intact.

### FR-BS-02 · Business logo

Choose one static PNG or JPEG up to 2,097,152 bytes and 2048 × 2048, at most 4,194,304 decoded pixels. Require safe re-encoding, authenticated editor preview and purpose-specific read. Replace with a new immutable asset or explicitly remove and disable logo visibility. Preserve referenced historical versions. Follow [media controls](development/BUSINESS-SETTINGS-SECURITY-DESIGN.md#2-private-media). **AC02** Given a current logo, when an oversized, wrong-format or corrupt file is submitted, then return 413, 415 or 422 respectively and retain the old binding without a success event. Successful upload, replacement and removal each identify their action.

### FR-BS-03 · Registration and tax

Choose regular or unregistered. Require a full matching uppercase GSTIN for regular and forbid it for unregistered. Match the State/UT prefix and the existing onboarding format. Verify shape only. Registration command replaces both addresses with confirmation, derives seller state from registered address and rechecks O. Apply only on the current India business date. No backdating or scheduled transition. Before use allow either direction, same-entity GSTIN correction and supported state change with fresh verification. Unregistering removes GSTIN and the GST pricing preference, prevents charging GST and preserves historical rates. Block unsupported cross-state moves, existing drafts, unresolved product tax dependencies, changed legal entity and use or uncertain history per LLD fiscal guard. No profile or outlet bypass.

Manage tax categories with a name 1–100 for the first row, otherwise a scoped category and predecessor version. Supply a non-secret provenance reference 1–120, treatment, percentage and effective date. Use exact decimal percentage points 0–100 inclusive at up to six decimals. Taxable requires positive rate. Exempt, nil and nonGST each require zero and remain distinct. Zero-rated supplies are unsupported. Do not infer a statutory treatment from a value. Active intervals include the starting day and exclude the ending day. Append successors or retire prospectively without destructive correction. Only regular sellers configure rates. Finance alone owns pricing mode.

**AC03** Given no prior use, when the verified owner submits a consistent transition, then apply registration and any outlet change atomically with a registration audit. Given financial use or a consumed number, when replacing GSTIN or state, then return 409 even after reversal. Given overlapping or negative rates, when saved, then reject without a partial predecessor edit. Preserve original amounts and rate references.

### FR-BS-04 · Single outlet

Edit existing name 1–120, complete address and nullable phone/email under BS-01 limits. Copy business address once after confirmation by submitting the complete copied value. Display future differences without automatic synchronization. Preserve identity, status, timezone and scope. **AC04** Given a changed outlet version, when saving a stale copy, then neither record changes. A successful edit updates the same outlet and creates an outlet event. No additional outlet, delete, switch, code or status operation.

### FR-BS-05 · Financial preferences

Edit defaultPriceTier retail/wholesale, dateFormat DD/MM/YYYY or YYYY-MM-DD, indianGrouping boolean, and for regular sellers only priceMode inclusive/exclusive. These affect presentation or future draft defaults. Preserve existing tier. Absent priceMode remains undecided. Require explicit basis for taxable drafts if no applicable default. Product or explicit draft choices require future contract review. **AC05** Given a display change, when reloaded, then the financial event and preference persist while India, INR, Asia/Kolkata, April–March, Int64 paise, quantity scale three, cost scale six, perpetual moving weighted average and blocked negative stock stay fixed. Reject invariant fields. No payment terms.

### FR-BS-06 · Document numbering

Configure both invoice and credit formats using distinct 1–6 uppercase letters, empty separator, hyphen or slash, no year or four-digit compact fiscal year and 1–10 digit padding. Retain INV/CN and existing overrides. An absent format stays unconfigured. Show a synthetic sequence only. Apply the provisional 16-character maximum at full capacity and require recent verification. LLD defines series locks and the future allocation interface. **AC06** Given an overlong format or used-series change, when submitted, then return 422 or 409 respectively. A valid change audits the two formats by field name. Preview creates no record. PR remains reserved for later review with purchase returns. No starting-number control, reset, supplier renumbering or issuance.

### FR-BS-07 · Invoice preferences

Select Standard A4 or thermal 80 mm. Edit logo, optional contact, signature and amount-in-words booleans. Display payment visibility from BS-08 with a link to its editor. Enabling a mark requires its active binding. Changing signature visibility requires verification. Optional nullable terms up to 1500 characters and 20 lines, footer 240 and three. Normalize CRLF/CR to LF. Escape text without HTML, scripts, network loads or expressions. Keep applicable seller, buyer, document, supply, line, tax, totals and authorization particulars visible. **AC07** Given a long synthetic GST or non-GST sample, when layout or toggles change, then mandatory rows remain legible, text stays inert and no business write occurs until save. Audit preference changes and identify default template changes. Transaction PDFs are deferred.

### FR-BS-08 · Bank and UPI instructions

Allow one optional account and one optional UPI ID. With recent verification explicitly replace or remove one group at a time. Require holder and bank names 1–120 each, optional branch 1–120, account number 6–34 ASCII digits preserving initial zeroes, IFSC uppercase four letters, zero and six alphanumerics. Confirm account number locally. UPI maximum 128, one @, nonempty ASCII letter/digit/dot/hyphen sides, underscore also allowed before @. Preserve case. Require letters or digits on each side. These checks imply no ownership or existence verification. Replace plain-text instructions up to 500 characters and eight lines through their own encrypted command. Remove explicitly. Separate visibility command supplies both flags. New or replaced destinations default hidden until confirmed. Removing a method hides it. Show instructions in future output only with a visible method.

**AC08** Given a configured method, when reading Settings, then receive presence and masked hints only. Reject masked submissions, null replacements and visibility for absent methods. A successful change creates only redacted field events. Key failure leaves stored values unchanged. No full reveal, collection, QR or gateway.

### FR-BS-09 · Business activity

Read tenant history in reverse time order, filter by event and page with an opaque scoped cursor. Default 25, maximum 100. Display actor ID, UTC instant localized for display, action, optional outlet, field names and committed revision. **AC09** Given equal timestamps and two tenants, when paging a stable result, then every authorized event appears once without snapshots or personal activity. Foreign cursors disclose nothing. No edits or history-of-read events.

### FR-BS-10 · Authorized signature image

Use BS-02 workflow with distinct signature permission and verification for every change and protected editor access. Maximum 1,048,576 bytes, 1600 × 800 and 1,280,000 pixels, static PNG or JPEG. Preserve ownership and historical bindings. **AC10** Given only logo access or a stale grant, when accessing signature bytes, then deny without disclosure. Explicit removal clears display and records a removal event. A visual mark provides no digital signing or integrity proof.

### FR-BS-11 · Thermal preview

Require 80 mm alongside A4. Keep 58 mm outside selectable values until the [readability gate](development/BUSINESS-SETTINGS-DESIGN-v0.3.0.md#rendering) passes and a reviewed contract revision enables it. **AC11** Given all stress samples, when previewing 80 mm, then mandatory content, amount alignment and wrapping pass the same gate. A failed 58 mm test leaves that option unavailable. No native, silent or hardware printing.

### Scope and release gates

No additional outlets, designer, currencies, payment terms, QR, payment integration, financial posting, transaction PDF or printer integration. Specialist approval of dates, rates, rounding, numbering, required particulars and signature treatment remains a production gate. Statutory applicability is unverified. Unsupported composition, reverse charge, cess, e-invoice, e-way bill and other unsupported tax cases stay blocked. [Validation planning](VALIDATION.md#business-settings-acceptance-matrix) extends §5 without changing existing targets.

### Prompt 017 delivery · 19 December 2026 IST

FR-BS-01 and FR-BS-04 owner profile and single-outlet APIs, FR-BS-09 business history and the recent password verification foundation are available on verified 006 with configured independent keys. The [Prompt 017 implementation](development/BUSINESS-SETTINGS-PROFILE-SECURITY-IMPLEMENTATION.md) records server-only scope, contact clears, same-state replacement, optimistic conflicts and one-time confirmed copy. FR-AUTH-01 now rejects plaintext payment fields during onboarding. Public mutation support is limited to profile and outlet. Future feature commands, browser screens and Atlas rollout remain deferred.

## 10. Customer Management

**Revision 23 December 2026 IST · Prompt 027 · 1.1.1 → 1.2.0-draft.** Owner approved CM D01–D08 with safeguards. This amendment governs customer scope over §§2 and 3.3. See the [decision register and screens](development/CUSTOMER-MANAGEMENT-DESIGN-v0.4.0.md) and [implementation tracker](development/CUSTOMER-MANAGEMENT-IMPLEMENTATION.md). No functionality shipped by this revision.

### Directory and profile requirements

| ID | Behavior | Acceptance |
|---|---|---|
| CM-01 · FR-CUS-02 | Show current tenant summaries, default active, separate archived view. Distinguish loading, no data, no matches and error. | AC-CM-01 · With two tenants and mixed states, only the selected tenant partition appears. Detail links survive a page change. |
| CM-02 · FR-CUS-01 | Require name and registration. Create active at version 1 with unique system ID. Warn before duplicate creation. | AC-CM-02 · A minimal unregistered buyer saves once despite a lost response. No supplied scope or financial value is accepted. |
| CM-03 · FR-CUS-01 | Read active or archived detail. Correct editable fields on active profiles for future use. Require latest version and preserve omitted fields. | AC-CM-03 · Of two conflicting edits at one version, one commits. The other can be reviewed. Existing snapshots and unrelated buyers stay unchanged. |
| CM-04 · FR-CUS-01 | Optional individual or business classification, independent of registration, B2B/B2C transaction treatment and pricing. | AC-CM-04 · Save registered individual and unregistered business. Omit or clear kind without changing other fields. |
| CM-05 · FR-CUS-01 | Regular entry requires matching state and GSTIN. Unregistered forbids GSTIN. Preserve existing composition rows read-only pending specialist review. | AC-CM-05 · Reject missing, invalid and inconsistent tax fields. A valid structural match never claims external verification. No seller settings change. |
| CM-06 · FR-CUS-01 | Billing and shipping are independently optional. Offer a one-time copy with confirmation before overwrite. | AC-CM-06 · Shipping may differ by state. Omitted PIN works, supplied invalid PIN fails, editing billing after copy leaves shipping unchanged. |
| CM-07 · FR-CUS-01, FR-BS-05 | Optional retail/wholesale preference overrides the current business default. Clearing restores inheritance. | AC-CM-07 · Changing the default updates inherited projections only. Preserve an explicit preference and any future approved transaction selection. |
| CM-08 · FR-CUS-02 | Filter status and registration. Search normalized name prefix, exact phone or GSTIN. Use stable sorts and opaque cursor pages. | AC-CM-08 · Equal names paginate once each on stable data. Reject changed, expired and foreign cursors. No raw terms in URLs. |
| CM-09 · FR-CUS-02 | Confirm archive and restore separately. Exclude archived customers from new selection. Preserve scoped detail, references and activity. Never hard delete. | AC-CM-09 · Archive removes active eligibility. Restore the same ID after current duplicate review. Reject stale transitions and edits while archived. |
| CM-10 · FR-CUS-01/02 | Warn for matching name, phone or email across both states. Elevate a matching GSTIN to strong warning. Require a deliberate, submission-bound override. | AC-CM-10 · An altered submission or stale review cannot authorize a save. Deliberate confirmation commits the mutation and its override evidence together. |
| CM-11 · FRD §2 | Show private customer activity in reverse time order. D05 replaces sensitive raw deltas and free text for these events with actor, action, time, field identifiers and revision. | AC-CM-11 · Create, update, archive, restore and override are traceable. No personal values, unrelated events or duplicate events on replay. |
| CM-12 · FR-CUS-03, FR-SAL-01/02, FR-RPT-02 | Keep scoped buyer selection and immutable issue contracts ready. Optional credit days are future terms only. | AC-CM-12 · Selection rejects archived/foreign IDs. No financial mutation, invented zero, simulated transaction history or repricing of issued records. |

### Input and lifecycle rules

Use the [field contract](development/CUSTOMER-MANAGEMENT-DESIGN-v0.4.0.md#2-field-contract). Name is the personal or legal buyer name. Optional fields include kind, phone, email, notes, tier, credit days and each address. State is conditional for registered buyers. A supplied billing state agrees with the recorded state when both exist. Validate supplied contact and address formats. A change to unregistered explicitly clears a previous GSTIN. Seller onboarding PIN rules remain unchanged. No external verification, place-of-supply inference or statutory certification. Future invoice issue checks its own required fields and tax rules.

No disposable customer is created for an eligible anonymous walk-in. Keep a different legal buyer on a separate profile. Correcting a master never reassigns posted documents. Defer CSV and Excel export under D06 despite the general §2 list convention. No opening balances, limits, payment allocations, collections or posting. The active lookup and synthetic snapshot cover only the customer side of AC-CUS-01/02. Leave actual invoice issue, AC-CUS-03 reconciliation and historical reports open for their owning modules.

## 11. Product Management

**Revision 25 December 2026 IST · Prompt 033 · 1.2.0 → 1.3.0-draft.** The owner approved P01–P08. This section governs products over §§2 and 3.5. See the [decision register, fields and screens](development/PRODUCT-MANAGEMENT-DESIGN-v0.5.0.md) and [tracker](development/PRODUCT-MANAGEMENT-IMPLEMENTATION.md). No functionality is delivered by this revision.

| ID | Behavior | Acceptance |
|---|---|---|
| PM-01 · FR-PRD-03 | List the business's products by active or archived state. Search by name, SKU or exact barcode. Filter by type, category and tax status. Show no stock figure. | AC-PM-01 · With two businesses and equal names, each page shows only the owner's products, once each. No stock value or zero appears. |
| PM-02 · FR-PRD-01 | Require name, SKU, type, unit and retail price. Keep exact decimals up to six places. Tax category and HSN/SAC stay optional. | AC-PM-02 · Values survive save and reload exactly. Of two conflicting edits, one commits and the other can be reviewed. A GST seller sees "Tax not set" where it applies. |
| PM-03 · FR-PRD-01 | Keep SKU unique in a business, ignoring letter case and including archived products. | AC-PM-03 · Two simultaneous creates with one SKU produce one product and one clear error. |
| PM-04 · FR-PRD-01, FR-BS-05 | An absent wholesale price inherits retail. GST sellers record on each product whether prices include GST. | AC-PM-04 · Changing the Settings preference changes no existing product. Changing retail changes the inherited wholesale price only where none is set. |
| PM-05 · FR-PRD-01 | Goods can hold a low-stock threshold. Services cannot. Lock type and unit once a stock record or document uses the product. | AC-PM-05 · A service with a threshold is rejected. A used product refuses a type or unit change but accepts a price change. |
| PM-06 · FR-PRD-01, FR-BS-03 | Link a current tax category of the same business. Only GST sellers can. Warn before the first assignment that it locks GST registration changes. | AC-PM-06 · Foreign and retired categories are rejected. A simultaneous registration change and first assignment cannot both commit. |
| PM-07 · FR-PRD-01 | Warn when a barcode is already used by an active or archived product. Allow a deliberate override. | AC-PM-07 · A changed request or stale review cannot authorize the save. |
| PM-08 · FR-PRD-03 | Archive and restore with confirmation. Never delete. Exclude archived products from new selection. | AC-PM-08 · Restore keeps the ID and history and rechecks the barcode. Archived products cannot be edited. |
| PM-09 · FRD §2 | Record action, time, actor and changed field names. Show purchase cost on detail only. | AC-PM-09 · Activity and lists contain no cost. A repeated request adds no event. |
| PM-10 · FR-PRD-02 | Import up to 500 rows with a template, preview, row errors and a create or update mode. Commit all rows or none. | AC-PM-10 · One invalid row, a stock column or a changed preview stops the import. A retry creates no duplicate. |
| PM-11 · NFR-01 | Scope every operation to the current business and its permissions. | AC-PM-11 · Another business cannot read, change, link or infer a product by ID, cursor, key or confirmation. |

**Amendments to §3.5.** Current stock leaves the product list until Inventory is delivered. Activity stores changed field names in place of the before and after values described in §2. Purchase cost is indicative and never values stock. MRP, photos, exports and unit conversions are excluded. Sales keeps the draft price-override audit and will require tax details when issuing an invoice.

## 12. Inventory

**Revision 26 December 2026 IST · Prompt 040 · 1.3.0 → 1.4.0-draft.** The owner approved N01–N08. This section governs stock over §§3.8 and 4.2. See the [decision register, fields and screens](development/INVENTORY-DESIGN-v0.6.0.md) and [tracker](development/INVENTORY-IMPLEMENTATION.md). No functionality is delivered by this revision.

| ID | Behavior | Acceptance |
|---|---|---|
| IM-01 · FR-INV-01 | List active goods with quantity, unit, average cost, value and alert level. Tell zero apart from not recorded. Search, and filter by category and stock state. | AC-IM-01 · Zero-stock goods stay visible. Services never appear. Each page shows only the owner's products, once each. |
| IM-02 · FR-INV-02 | Record opening stock once per product, before any other entry. Zero is allowed. | AC-IM-02 · Of two simultaneous openings, one is recorded. Add and remove are refused before the opening. |
| IM-03 · FR-INV-02 | Add stock with a quantity and cost per unit. Update the weighted average. | AC-IM-03 · 10 at ₹100 plus 10 at ₹140 gives 20 at ₹120. |
| IM-04 · FR-INV-02 | Remove stock at the current weighted average. Removing everything clears the value. | AC-IM-04 · Removing 5 of 20 at ₹120 removes ₹600 and leaves ₹1,800. Removing all leaves exactly zero. |
| IM-05 · FR-INV-02 | Never allow negative stock. | AC-IM-05 · Two simultaneous removals of the last unit record one. The other changes nothing. |
| IM-06 · FR-INV-01 | Keep quantity and value exact. Counted units use whole numbers. | AC-IM-06 · Balance equals the sum of the history for every product. 2.5 bottles is refused. |
| IM-07 · FR-INV-02 | Make retries safe. | AC-IM-07 · A lost response followed by a retry leaves one entry. |
| IM-08 · FR-INV-03 | Show date, type, reason, note, person, change, cost and running balance. Entries are permanent. | AC-IM-08 · No operation edits or deletes an entry. "Other" without a note is refused. |
| IM-09 · FR-INV-02 | Accept today in India or an earlier date that is not before the product's latest entry. | AC-IM-09 · Future dates and dates before the latest entry are refused. |
| IM-10 · FR-INV-04 | Alert in the app when recorded stock is at or below the product's level. | AC-IM-10 · Stock 3 with level 5 appears, and 6 clears it. Level zero alerts at zero. No level or no opening stock means no alert. |
| IM-11 · FR-PRD-03, FR-BS-03 | Refuse services and archived products. Refuse to archive a product with stock. Confirm the permanent GST registration lock before the first stock entry. | AC-IM-11 · An archive or registration change cannot race a stock entry. The first entry fails without the confirmation. |
| IM-12 · NFR-01 | Scope every operation to the current business, outlet and permissions. | AC-IM-12 · Another business cannot read, change or infer stock by ID, cursor or key. |

**Amendments.** PM-01 excluded stock from the product list. Product screens now show quantity, without cost or value. PM-08 allowed any active product to be archived. Goods with stock must now reach zero first. The §3.8 fields direction and reason become the entry types and fixed reasons in the design. Email alerts, CSV, stock-count sheets and transfers are excluded. A dated GST registration change is required before real business use and remains to be planned.

## 13. Suppliers and Purchases

**Revision 27 December 2026 IST · Prompt 046 · 1.4.0 → 1.5.0-draft.** The owner approved S01–S10. This section governs suppliers and purchases over §§3.4, 3.7 and 4. See the [decision register, calculation and screens](development/PURCHASES-DESIGN-v0.7.0.md) and [tracker](development/PURCHASES-IMPLEMENTATION.md). No functionality is delivered by this revision.

| ID | Behavior | Acceptance |
|---|---|---|
| PU-01 · FR-SUP-01/02 | Add, find, edit, archive and restore suppliers. Warn about possible duplicates. | AC-PU-01 · An archived supplier cannot be used on a new bill. Posted bills never change when a supplier does. |
| PU-02 · FR-PUR-01 | Save, edit and discard drafts, complete or not. | AC-PU-02 · No draft action changes stock or an amount owed. |
| PU-03 · FR-PUR-02 | Post a reviewed bill. It may be a product's first stock entry, after a warning. | AC-PU-03 · A bill for 10 units adds 10 once. Any failure changes nothing. |
| PU-04 · FR-PUR-02 | Update the weighted average cost. Services never enter stock. | AC-PU-04 · 10 at ₹100 plus 10 at ₹140, before claimable GST, gives 20 at ₹120. |
| PU-05 · FR-PUR-01 | Require an explicit claimable choice from a GST registered shop. Keep claimable GST out of cost and include all other GST. | AC-PU-05 · 10 at ₹100 plus 18% cost ₹100 each when claimable and ₹118 when not. |
| PU-06 · FR-PUR-01 | Use the printed rate. Split GST by supplier and shop state. Refuse GST from composition and unregistered suppliers, reverse charge and cess. | AC-PU-06 · Same state gives CGST with SGST or UTGST. Different states give IGST. Components equal the bill's GST. |
| PU-07 · FR-PUR-01 | Match the paper bill with line discounts, one bill discount and a round-off of up to ₹1. | AC-PU-07 · Lines plus round-off equal the total to the paisa. Stock value equals line cost even when the unit cost does not divide evenly. |
| PU-08 · FR-PUR-01 | Accept one posted bill per supplier, bill number and financial year. | AC-PU-08 · Letter case and spaces do not matter. Of two simultaneous posts, one succeeds. A cancelled bill frees its number. |
| PU-09 · FR-PUR-03 | Record full or part payments against one bill and correct them by reversal. | AC-PU-09 · ₹400 on ₹1,000 leaves ₹600. Simultaneous payments cannot overpay. A reversal restores the amount once. |
| PU-10 · FR-PUR-02 | Cancel a whole posted bill with a reason. Remove stock at current average cost and record the difference. | AC-PU-10 · Stock and amount owed are removed once. Refused with an active payment or insufficient stock. |
| PU-11 · FR-SUP-03 | Show the amount owed and overdue for each supplier, and its transactions. | AC-PU-11 · A supplier's balance equals the sum of its bills, cancellations, payments and reversals. Overdue starts the day after the due date in India. |
| PU-12 · FR-PUR-02/03 | Make retries safe. | AC-PU-12 · A lost response followed by a retry leaves one bill, payment, reversal or cancellation. |
| PU-13 · FR-BS-03 | Confirm the permanent GST registration lock before the first financial entry. | AC-PU-13 · A product, supplier, registration or stock change cannot race a posting. |
| PU-14 · NFR-01 | Scope every operation to the current business, outlet and permissions. | AC-PU-14 · Another business cannot read, change or infer suppliers, bills or payments. |

**Amendments.** IM-02 required opening stock before any other entry. A purchase can now be the first entry, after which opening stock is refused. IM-08 gains purchase and cancellation entries. §3.7 used one bill date, and a goods received date now sets the stock entry. §4.3 gains the cancelled state for purchases, described by PU-10. The bill attachment in FR-PUR-01 is excluded. FR-PUR-04 returns, and refunds from suppliers, follow in v0.8.0.
