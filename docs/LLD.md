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
Base /api/v1; JSON, Bearer access token; refresh cookie only auth routes. ObjectId strings, money paise strings, decimal quantity/cost strings, ISO business dates. DTO allowlist rejects unknown fields. Server recalculates all totals; never trusts client tax/stock/balance. GET lists cursor/limit (default 25 max 100), search and explicit filters, stable sort with _id tie-breaker. PATCH requires expected version or If-Match; stale 409. Posting/payment/return/adjustment/import require Idempotency-Key header. Success 200/201, async jobs 202, validation 400/422, auth 401, permission 403, missing or foreign resource 404, conflicts 409, rate 429. Error envelope {code,message,fieldErrors,correlationId}; no internal stack. The checked-in OpenAPI contract defines explicit operation status codes and schemas.

## 3. Endpoint and screen map
| FRD | Angular route | API (relative to /api/v1) | Contract / validation |
|---|---|---|---|
| AUTH-01 | /signup | POST /auth/signup; POST /auth/verify-email | businessName, ownerName, email, password, termsAccepted; verify token; atomic onboarding |
| AUTH-01 | /verify-email, /onboarding | POST /auth/resend-verification; GET /auth/onboarding; POST /auth/onboarding/complete | generic resend; bearer owner; versioned completion |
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
| SET-04 | /settings/account | GET/PATCH /auth/profile; POST /auth/change-password; GET /audit | owner only; revoke every session |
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
**Signup and verification.** Normalize email consistently and rely on the unique email index. Validate a proposed 12?128 character password, use Argon2id, and create the pending user and tenant, owner membership, outlet, incomplete settings, verification token hash and outbox event atomically. Angular validates confirmation for signup and reset and omits it from the request. Successful verification consumes the 24-hour token, invalidates other verification tokens for the user and activates the user and tenant. Resend accepts an email, is rate-limited by trusted client IP and normalized identity, and returns a generic acknowledgement. An eligible resend supersedes the outstanding verification links and cancels their queued jobs in the same transaction. Resend and activation both update the user row to serialize concurrent decisions. A persisted user timestamp enforces cooldown even across processes. Per-process limits apply equally to known and unknown email keys.

**Onboarding.** A verified owner receives sessions while onboarding is incomplete. A bearer-authenticated status endpoint returns `onboardingStatus`, the tenant version, and owner-scoped prefill while incomplete. Completion accepts that version and the mandatory settings and outlet fields in OpenAPI. In one transaction, validate ownership, current status, expected version, GST registration rules and complete addresses, then save outlet and settings and mark the tenant complete. Reject stale or already completed writes with 409. Only explicit identity, session and onboarding operations are available before completion. Business APIs return 403 with `ONBOARDING_REQUIRED` for an otherwise authorized incomplete tenant. Account settings are a later slice.

**Sessions.** Login issues a 600-second access JWT containing subject, tenant, session, auth version, issuer, audience and expiry. Verify configured algorithm, signature and claims, current auth version, account and tenant status, owner membership and the active session family on protected requests. Rotation marks the predecessor replaced and inserts the successor atomically. An access JWT can remain valid across routine rotation by checking family activity rather than treating a replaced member as a revoked family. All family members share an absolute expiry 14 days after login. A recognized, replaced token presented before expiry triggers family revocation. Unknown and expired tokens fail authentication. Serialize competing family mutations through the original refresh row, whose ID is the stable JWT session ID and family ID. Store issuance authVersion on each row. Issuance uses transactional write checks on the eligible user, owner membership and tenant. Replay revocation commits before returning 401. Simultaneous reuse and lost-response retries have no grace window. Recovery is a new login.

**Browser and CSRF.** Keep the access JWT in memory. Use a host-only `pointpal_refresh` cookie with HttpOnly, SameSite=Lax and path `/api/v1/auth`. Require Secure for HTTPS environments and allow HTTP only in explicit loopback development. For browser login, refresh and logout, require a trusted Origin and a same-origin custom request header (`X-PointPal-CSRF: 1`). Reject untrusted/missing headers and do not enable cross-origin credential access. Match cookie attributes when clearing it. Use no-store for credential and auth-state responses. Use one in-flight refresh per tab and a cross-tab lock plus messaging to share the successful result in memory or re-check shared cookie state under the lock. Do not put tokens in Web Storage. Select and test a safe fallback for browsers without the chosen cross-tab coordination mechanism. After an ambiguous response, do not blindly retry with the previous cookie. Recover via sign-in if the updated session cannot be established.

**Revocation and recovery.** Logout revokes the current family and clears the cookie. Recognized unexpired cookies from already revoked families also return 200 and clear it; missing, unknown or expired cookies return 401 and clear it. Login and refresh responses include onboardingStatus. Successful login resets the process-local account failure count without resetting connection-IP quota. Password reset consumes a purpose-bound 15-minute token, updates the password and advances authVersion, and revokes all families in one transaction. Invalidate other outstanding reset tokens. Recheck expiry and issuance authVersion in the consuming query. Forgot-password uses a generic acknowledgement and a common minimum response delay for all eligibility outcomes. Recovery reuses the verified active owner policy from login, with incomplete onboarding allowed. Replacements and resets write the user record, while reset also writes all family roots, so concurrent issuance retries against the changed eligibility or version. Queue the link-free reset notice in the same transaction. The worker sends it after commit without a token expiry, bounded by the delivery attempt cap. Change-password in FR-SET-04 verifies the current password, advances authVersion and revokes every family. The response clears the browser refresh cookie and requires a fresh sign-in. Profile reads and writes return the optimistic concurrency version.

**Email delivery.** Create token hash and outbox event in the same transaction. Encrypt the raw link secret using authenticated encryption and an independent configured key. The worker claims a lease after commit, decrypts only for a send attempt, and removes the encrypted secret on recorded delivery or expiry. Retries reuse the event and token within its lifetime. An ambiguous SMTP acknowledgement may cause duplicate mail carrying the same link. Expired events are scrubbed even if never claimed. Build links from a configured SPA origin and redact credentials and token-bearing URLs. Use Mailpit SMTP for local tests. Verification claims each job with a fresh lease ID, fences completion by lease ID and expiry, and bounds SMTP by the configured deadline, token lifetime and remaining lease. Only one SMTP send runs per worker. The link puts the token in a URL fragment; Prompt 009 will capture and clear it before the page submits the POST. A successful SMTP response confirms acceptance only. Delivery is at least once, and cancellation invalidates the token even if the old email was already in flight.

**HTTP and migrations.** Set controller status codes explicitly from OpenAPI, including HTTP 200 for auth POST success. Deploy versioned collection validators and indexes before authenticated traffic. Migrations must verify existing data and report ambiguous legacy onboarding state rather than inferring it from missing fields.

Bearer routes require an explicit account or business policy. The global guards attach a verified, immutable request context, check current role grants, and enforce the separate business onboarding rule. Both onboarding routes use owner account permissions. Completion repeats authorization and writes fences in the transaction before updating scoped versioned records. Future modules must follow the [authorization guide](development/AUTHORIZATION-GUIDE.md).

## 7. UI and state

Angular authentication uses lazy routes, a relative API client, Reactive Forms, and signal-backed session state. Use the [frontend authentication guide](development/FRONTEND-AUTH-GUIDE.md) for the current cross-tab storage protocol, cookie lock, same-tab retry rules and fragment cleanup. The onboarding wizard retrieves status and owner-scoped prefill, submits completion using the returned version, and reconciles failures with an authoritative status check.
Route guard for UX only; backend is authority. Reactive forms with required/conditional rules, server field errors, loading/empty/error states, preserve inputs on recoverable failure. Draft save and issue separate; disable repeated submit while pending but rely on server idempotency. Show preview before posting; immutable history read-only. Retail/wholesale toggle; walk-in eligible only, named customer for credit (proposed). A4/thermal template preview; PDFKit proposed; embedded font coverage for INR and supported scripts tested. Report date range vs as-of clearly labeled. Existing local HTML/CSS not available; design pending.

## 8. Testing and delivery
Unit tests decimal rounding, tax split, discount residual, return cap, weighted average, balance formula, DTO. Integration tests against replica set: simultaneous last-unit sales, concurrent payments/returns, transaction abort, duplicate key, unknown commit retry, stock zero, supplier duplicate, tenant substitution, archive snapshots, date cutoff. Playwright UAT-01..12 from FRD; restore drill and reconciliation, not browser-only. CI lint/typecheck/test/build; migration tests and dependency scan. Observability correlation IDs, structured errors, health checks and outbox retry metrics. Performance targets and AWS topology per HLD. No tests executed because implementation not created.

## 9. Open technical decisions
Confirm payment allocation, walk-in refunds, opening balances, backdating, quantity/cost precision, template layouts, tax treatment and rounding, retention, region/budget, rate-limit thresholds and API limits. GST accountant review is a release gate. DDD v1.0 supersedes v0.2 collection sketch; The current auth amendment is reflected in OpenAPI. Runtime changes and UI implementation are tracked separately.

## Revision history

- 2026-12-08 ? Approved authentication and onboarding amendment. The original MVP business requirements remain in force.

- 2026-12-08. Prompt 005 replaces the earlier overlapping-resend-link rule with atomic replacement and documents the leased worker.

- 2026-12-08. Documented the root session identity, issuance version, race policies and cookie-backed logout behavior.

- 2026-12-09. Added password recovery eligibility, transaction serialization, and notification delivery.

- 2026-12-09. Documented implemented Bearer guards and transaction-time onboarding authorization.

- 2026-12-09. Documented the implemented Angular session and screen flows.

- 2026-12-09. Prompt 010 defines the four wizard steps, required completion PINs, domestic State/UT options, and version-aware and cross-tab recovery. See the [business onboarding guide](development/BUSINESS-ONBOARDING-GUIDE.md).

### Backend driver compatibility amendment (2026-12-09)

Mongoose 9.13.3 resolves MongoDB driver 7.9.1 with BSON 7.3.4. Readiness sends hello with a two-second abort signal. The transaction coordinator, connection selection timeout, validators and collections retain their existing design. See [dependency security](development/DEPENDENCY-SECURITY.md).

- 2026-12-10. Prompt 011 implements authenticated account operations with all-device revocation and no replacement credentials. Activity uses an allowlisted account projection and newest-first keyset pagination.

## Prompt 012A isolated upgrade (2026-12-12)

The shared bootstrap registers `provideZoneChangeDetection()` and the migrated components explicitly select `ChangeDetectionStrategy.Eager`. The Web Locks adapter returns a settled `Promise<T>` while holding the lock through the original action. The HTTP unit-test setup explicitly selects XHR before installing the testing backend. The application retains its fetch transport and interceptor. See the [migration record](development/ANGULAR-UPGRADE-REPORT.md).

## Prompt 012B local integration (2026-12-12)

Local integration verified the migrated bootstrap, Web Locks adapter, eager components and test HTTP provider across the original frontend build and browser harness. The backend schema, session logic and wire contract retain their previous designs. See the [integration results](development/ANGULAR-INTEGRATION-REPORT.md).

## Database availability amendment (2026-12-17)

One Nest provider opens the unbuffered Mongoose connection and retries only failed initial opens. The driver manages subsequent topology recovery. The API remains live while readiness checks for a writable replica-set primary within two seconds. The email worker checks the primary before sweeping and retains its lease fences through interruptions. The API documents HTTP 503 for temporary database unavailability. An uncertain transaction commit retains the generic 500 response. The server never replays an HTTP mutation. See [recovery and diagnostics](development/ATLAS-RECOVERY-REMEDIATION.md) for timing, redaction and test evidence.
