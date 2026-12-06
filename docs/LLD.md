# PointPal | Low-Level Design v1.0
6 December 2026 — proposed technical baseline; supersedes LLD v0.2.

## 1. Component structure
Angular standalone lazy feature routes; core auth/session/interceptor/error services, shared forms/tables, feature state and API clients. NestJS modules auth, tenants, users, outlets, customers, suppliers, products, sales, purchases, inventory, expenses, reports, dashboard, settings, plus shared audit/attachments/outbox/numbering/balances/tax. Each module contains controller, DTO, application service, domain rules, repository/schema and tests. Controllers never perform financial calculations. Repositories require tenant context and session for mutations. DDD v1.0 defines all collections and indexes.

```text
frontend/src/app/{core,shared,layouts,features}/
backend/src/{modules,common,config,database}/
backend/src/modules/sales/{controllers,dto,services,domain,repositories}/
backend/test/{integration,e2e}/
infrastructure/
.github/workflows/
docs/
```

## 2. API conventions
Base /api/v1; JSON, Bearer access token; refresh cookie only auth routes. ObjectId strings, money paise strings, decimal quantity/cost strings, ISO business dates. DTO allowlist rejects unknown fields. Server recalculates all totals; never trusts client tax/stock/balance. GET lists cursor/limit (default 25 max 100), search and explicit filters, stable sort with _id tie-breaker. PATCH requires expected version or If-Match; stale 409. Posting/payment/return/adjustment/import require Idempotency-Key header. Success 200/201, async jobs 202, validation 400/422, auth 401, permission 403, missing or foreign resource 404, conflicts 409, rate 429. Error envelope {code,message,fieldErrors,correlationId}; no internal stack. OpenAPI generated from DTOs; full machine-readable spec next phase.

## 3. Endpoint and screen map
| FRD | Angular route | API (relative to /api/v1) | Contract / validation |
|---|---|---|---|
| AUTH-01 | /signup | POST /auth/signup; POST /auth/verify-email | businessName, ownerName, email, password, termsAccepted; verify token; atomic onboarding |
| AUTH-02 | /login | POST /auth/login | email/password; access token + refresh cookie; generic failure |
| AUTH-03 | /forgot-password, /reset-password | POST /auth/forgot-password; POST /auth/reset-password | email or token/newPassword; single use |
| AUTH-04 | shell | POST /auth/refresh; POST /auth/logout | rotate/revoke session |
| DASH-01/02 | /dashboard | GET /dashboard?from=&to= | period totals, asOf balances, trends, recent, alerts |
| CUS-01/02 | /customers, /customers/:id | GET/POST /customers; GET/PATCH /customers/:id; POST /customers/:id/archive | master fields DDD; archive not delete |
| CUS-03 | /customers/:id/transactions | GET /customers/:id/transactions | from/to, source links, balances |
| SUP-01/02 | /suppliers, /suppliers/:id | GET/POST /suppliers; GET/PATCH /suppliers/:id; POST /suppliers/:id/archive | supplier master and validation |
| SUP-03 | /suppliers/:id/transactions | GET /suppliers/:id/transactions | bills, returns, payments, credits |
| PRD-01/03 | /products, /products/:id | GET/POST /products; GET/PATCH /products/:id; POST /products/:id/archive | SKU unique; no stock mutation |
| PRD-02 | /products/import | GET /products/import-template; POST /products/import-preview; POST /products/bulk-import | CSV preview then revalidate and atomic commit |
| SAL-01 | /invoices/new, /invoices/:id/edit | POST /invoices; PATCH /invoices/:id; DELETE /invoices/:id | draft only; customer, date, tier, lines, discounts |
| SAL-02 | /invoices/:id | POST /invoices/:id/issue | version, optional immediate payment for walk-in; atomic issue |
| SAL-03 | /invoices | GET /invoices; GET /invoices/:id; GET /invoices/:id/pdf | status filters; PDF from snapshot; 202 if pending |
| SAL-04 | /invoices/:id/payments | POST /invoices/:id/payments; POST /payments/:id/reverse; POST /invoices/:id/refunds | amountMinor, date, method, reference; refund credit reference |
| SAL-05 | /invoices/:id/credit-note | POST /invoices/:id/credit-notes; GET /credit-notes/:id | originalLineId, quantity/value, reason, restock, date |
| PUR-01 | /purchases/new, /purchases/:id/edit | POST /purchases; PATCH /purchases/:id; DELETE /purchases/:id | draft; supplier bill, lines, cost, tax, attachment |
| PUR-02 | /purchases/:id | POST /purchases/:id/post | version; atomic stock/payable |
| PUR-03 | /purchases | GET /purchases; GET /purchases/:id; POST /purchases/:id/payments; POST /supplier-payments/:id/reverse; POST /purchases/:id/refunds | amount/date/method; no overpay |
| PUR-04 | /purchases/:id/return | POST /purchases/:id/returns; GET /purchase-returns/:id | originalLineId, quantity, reason/date; stock guard |
| INV-01/03/04 | /inventory, /inventory/history, /inventory/alerts | GET /inventory; GET /inventory/movements; GET /inventory/alerts | product/category/date/type filters |
| INV-02 | /inventory/adjust | POST /inventory/adjustments | product, kind, quantity, cost conditional, reason/date |
| EXP-01 | /expenses/new, /expenses/:id | POST /expenses; PATCH /expenses/:id; POST /expenses/:id/void | paid expense, category, amount, method, receipt |
| EXP-02 | /expenses | GET /expenses; GET/POST /expense-categories; PATCH /expense-categories/:id; POST /expense-categories/:id/archive | filters, category uniqueness |
| RPT-01..04 | /reports/:type | GET /reports/:type | sales,purchases,receivables,payables,products,stock,expenses,gst; from/to or asOf |
| RPT-05 | /reports/:type | GET /reports/:type/export | same query, streamed CSV |
| SET-01/03 | /settings/business, /settings/templates | GET/PATCH /settings; POST /settings/template-preview | profile, template, preferences; snapshots unchanged |
| SET-02 | /settings/tax | GET/POST /settings/tax-rates; PATCH /settings/numbering | effective dates, series, no overlap/reuse |
| SET-04 | /settings/account | GET/PATCH /auth/profile; POST /auth/change-password; GET /audit | owner only; revoke other sessions |
| Shared | upload control | POST /attachments; POST /attachments/:id/complete; GET /attachments/:id/download | signed upload, verify object, authorize download |

## 4. Representative request/response
POST /invoices (draft):
```json
{"customerId":"000000000000000000000001","businessDate":"2026-12-06","dueDate":"2026-12-20","priceTier":"retail","placeOfSupply":"33","lines":[{"productId":"000000000000000000000002","quantity":"2.000","unitPrice":"1000.000000","discountMinor":"20000","priceMode":"exclusive"}]}
```
Illustrative configured 18% intrastate tax; response fragment:
```json
{"id":"000000000000000000000003","status":"draft","version":1,"totals":{"taxableMinor":"180000","cgstMinor":"16200","sgstMinor":"16200","totalMinor":"212400"}}
```
POST /invoices/:id/issue with Idempotency-Key and {"version":1}; response issued ID/number/version and payment status. Insufficient stock 409 STOCK_INSUFFICIENT with product and available quantity; no partial writes. Duplicate key same body returns original result, different body 409 IDEMPOTENCY_CONFLICT. Examples are illustrative, not executable contracts or tax advice.

## 5. Service sequences
```mermaid
sequenceDiagram
 participant UI as Angular
 participant API as Sales controller
 participant S as Sales service
 participant DB as MongoDB
 participant W as Outbox worker
 UI->>API: Issue draft + key + version
 API->>S: Validated DTO and tenant context
 S->>DB: Begin transaction / check idempotency
 S->>DB: Read draft, masters, tax, stock
 S->>DB: Allocate number, update stock and movements
 S->>DB: Save issued snapshot, balance, audit, outbox, key
 S->>DB: Commit
 S-->>UI: Issued document
 W->>DB: Claim committed PDF job
 W->>W: Render immutable snapshot
```
Purchase posting mirrors issuance with supplier bill uniqueness and inbound weighted cost. Payments and refunds serialize on documentBalances; return checks cumulative quantity/value and stock, writes adjustment and projection atomically. Inventory adjustment requires reason and opening uniqueness. All posting algorithms and formulae defined in DDD §§6–9. Draft edits use optimistic version; finalization revalidates active masters and tax rules, returns conflict if pricing/tax changed materially and requires user review (proposed). No network calls inside transaction.

## 6. Authentication sequence
Signup hashes password, creates pending user/tenant/owner membership/outlet/settings and verification outbox atomically; activation after valid token. Login verifies active status, issues proposed 10-minute access JWT and 14-day refresh session (review). JWT includes sub, tenant, session, authVersion, issuer/audience/expiry; guard verifies signature, membership and current account status. Refresh rotates token hash atomically, reuse revokes family; cookie Secure HttpOnly SameSite=Lax, path auth, CSRF/origin check. Reset token proposed 15 min, verification 24h; store hashes only; password reset increments authVersion and revokes sessions. Logout revokes refresh; access expires promptly (or reject revoked session via guard). Rate limit auth and sensitive endpoints. No secrets in logs.

## 7. UI and state
Route guard for UX only; backend is authority. Reactive forms with required/conditional rules, server field errors, loading/empty/error states, preserve inputs on recoverable failure. Draft save and issue separate; disable repeated submit while pending but rely on server idempotency. Show preview before posting; immutable history read-only. Retail/wholesale toggle; walk-in eligible only, named customer for credit (proposed). A4/thermal template preview; PDFKit proposed; embedded font coverage for INR and supported scripts tested. Report date range vs as-of clearly labeled. Existing local HTML/CSS not available; design pending.

## 8. Testing and delivery
Unit tests decimal rounding, tax split, discount residual, return cap, weighted average, balance formula, DTO. Integration tests against replica set: simultaneous last-unit sales, concurrent payments/returns, transaction abort, duplicate key, unknown commit retry, stock zero, supplier duplicate, tenant substitution, archive snapshots, date cutoff. Playwright UAT-01..12 from FRD; restore drill and reconciliation, not browser-only. CI lint/typecheck/test/build; migration tests and dependency scan. Observability correlation IDs, structured errors, health checks and outbox retry metrics. Performance targets and AWS topology per HLD. No tests executed because implementation not created.

## 9. Open technical decisions
Confirm payment allocation, walk-in refunds, opening balances, backdating, quantity/cost precision, template layouts, tax treatment and rounding, retention, region/budget, session durations and API limits. GST accountant review is a release gate. DDD v1.0 supersedes v0.2 collection sketch; FRD remains unchanged. Full OpenAPI, executable Mongoose schemas and UI design are next deliverables, not included here.
