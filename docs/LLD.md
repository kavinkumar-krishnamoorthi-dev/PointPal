# PointPal | Low-Level Design v1.5.0
Suppliers and Purchases design over Inventory v1.4.0 and the 6 December 2026 baseline.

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
| SET-01/03 | /settings/business, /settings/templates | GET/PATCH /settings | Browser-only synthetic samples under §10 |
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

- 2026-12-29 · v1.5.0 finalizes the Suppliers and Purchases amendment for [PointPal v0.7.0](releases/v0.7.0.md). S01–S10 are unchanged from 1.5.0-draft. See the [release gates](development/PURCHASES-RELEASE-READINESS.md).
- 2026-12-27 · v1.5.0-draft adds the Suppliers and Purchases design for approved decisions S01–S10. See the [design](development/PURCHASES-DESIGN-v0.7.0.md). Nothing is implemented by this revision.
- 2026-12-27 · v1.4.0 finalizes the Inventory amendment for [PointPal v0.6.0](releases/v0.6.0.md). N01–N08 are unchanged from 1.4.0-draft. See the [release gates](development/INVENTORY-RELEASE-READINESS.md).
- 2026-12-26 · v1.4.0-draft adds the approved Inventory design, N01–N08. See the [design](development/INVENTORY-DESIGN-v0.6.0.md). Nothing is implemented by this revision.
- 2026-12-25 · v1.3.0 finalizes the Product Management amendment for [PointPal v0.5.0](releases/v0.5.0.md). P01–P08 are unchanged from 1.3.0-draft. CSV import is approved but deferred to a later release. See the [release gates](development/PRODUCT-MANAGEMENT-RELEASE-READINESS.md).
- 2026-12-25 · v1.3.0-draft adds the approved Product Management design, P01–P08. See the [design](development/PRODUCT-MANAGEMENT-DESIGN-v0.5.0.md). Nothing is implemented by this revision.

- 2026-12-25 · v1.2.0 finalizes the Customer Management amendment for [PointPal v0.4.0](releases/v0.4.0.md). CM-01 through CM-12 and D01–D08 are unchanged from 1.2.0-draft. See the [release gates](development/CUSTOMER-MANAGEMENT-RELEASE-READINESS.md).

- 2026-12-22 · v1.1.1 aligns the approved Business Settings design with [PointPal v0.3.0](releases/v0.3.0.md). FR-BS-01 through FR-BS-11 and D01–D17 remain unchanged. See the [release gates](development/BUSINESS-SETTINGS-RELEASE-READINESS.md).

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

## 10. Business Settings

**19 December 2026 IST · v1.0 → v1.1 · D01–D17.** Owner approved O01–O12 on 19 December 2026 IST for staged delivery. Supersedes the planned preview and signed upload path for Settings only. Authentication compatibility exception BS-GAP-002, deferred hardware and posting, and open decisions are in the [design record](development/BUSINESS-SETTINGS-DESIGN-v0.3.0.md). Use [OpenAPI](openapi.yaml) component names below. See the Prompt 017 implementation amendment at the end of this section for current availability.

### Service contracts

One controller delegates to an application service and scoped queries. Each row describes a logical responsibility, independent of class count. All require Bearer, verified active owner, current membership, completed tenant and exactly one active assigned outlet. Reads use business SettingsRead, writes and verification SettingsWrite. Add signature policy separately. Reuse backend/src/common/authorization-policy.ts BusinessPermissions, backend/src/modules/auth/session.service.ts SessionService.authorizeWrite and backend/src/database/database.module.ts Transactions.run. The matrix inherits common failures, retries, scope and test seams below. No repository accepts unchecked DTOs as a filter or update.

| Operation and responsibility | Input → output | Scoped repository, rules and transaction effects | Test |
|---|---|---|---|
| getSettings · projection | Optional Settings-Receipt-Key header → settings | One snapshot of settings, outlet, locks, asset presence and optional scoped receipt. Mask in service. No writes. | T01, T13 |
| patchSettings · profile | ProfileChange → SettingsReceipt | V. Patch legal and contact fields, address only within same state. Keep tenant label. profile.update | T01 |
| patchSettings · outlet | OutletChange → SettingsReceipt | V+O. Match tenantId, current outlet _id, active and version. Mutate existing outlet only. outlet.update | T04 |
| patchSettings · registration | RegistrationChange → SettingsReceipt | V+O and registration proof. Check fiscal guard and both addresses. Persist seller, clear inapplicable fields, conditionally update outlet. registration.change plus outlet.update or financial.update when affected | T03 |
| patchSettings · finance | FinancialChange → SettingsReceipt | V. Display, tier and regular-only price mode. financial.update | T05 |
| patchSettings · invoice | InvoiceChange → SettingsReceipt | V. Validate template, plain text and bindings. Require signatureWrite to change signature visibility. invoice.update and template.change when default changes | T07, T11 |
| patchSettings · payment | PaymentChange → SettingsReceipt | V and payment proof. Validate group, seal or unset, enforce visibility. payment events below | T08 |
| patchSettingsNumbering · series | Numbering → SettingsReceipt | V and numbering proof. Read protected scope, compare full format, write settings only. numbering.update | T06 |
| getSettingsTaxRates · timeline | asOf, status, categoryId, cursor and limit optional → taxRatesPage | Scoped read by effectiveFrom and _id descending, projected status at date, settings V. | T03 |
| postSettingsTaxRates and patchSettingsTaxRate | taxRatesInput or path id and taxRatesPatch → SettingsReceipt | V plus predecessor or target rateVersion except creation. In one transaction append or close history. Return resultId and rateVersion. tax.create, supersede or retire and tax.update | T03 |
| verifySettingsPassword · Auth | SettingsVerification → SettingsGrant | V checked without bump. Root proof replacement after Argon2id. No business event or key. | T12 |
| putSettingsAsset and deleteSettingsAsset | Purpose, Settings-Version, multipart SettingsImage for PUT → SettingsReceipt | V and signatureWrite for signature. Immutable binding transaction after storage verification. Remove also disables visibility. Asset event and invoice.update on implicit flag change. | T02, T10 |
| getSettingsAsset | Purpose → PNG/JPEG stream | Authorize current ready reference and digest, require signatureRead for signature. No public lookup or cache. | T10 |
| getSettingsAudit | Optional action, cursor and limit → SettingsActivityPage | Read domain-specific projection only. | T09 |

### Mutation protocol

Require the Settings-Grant header structurally on numbering PATCH and conditionally for the other protected commands in the matrix. A missing proof on a protected command maps to 403 RECENT_PASSWORD_REQUIRED. For a prior committed intent prefer GET with Settings-Receipt-Key, which requires current owner access and no proof. Structural validation still applies to every repeated command. Never reinterpret a receipt as a grant.

Use explicit allowlists recursively, forbid dotted keys, operators, unknowns and supplied identity, and require one section discriminator. Normalize as FRD §9. Reject null except declared clear operations, empty objects, empty strings and multi-section bodies. Apply to a copy, validate resulting invariants, then compare canonical typed values. For encrypted replacement compare normalized plaintext transiently within the protected service, never randomized ciphertext. Compare canonical image digest plus purpose. Unchanged methods retain visibility. A repeated removal of an absent payment group is a no-op. An absent asset is 404. New rate commands always change an interval or fail.

1. Validate current policy and input. Use a client-generated random 128-bit or stronger base64url key (22–64 characters) per logical edit. Operation is settings.v1 for all receipt-bearing writes. Bind a keyed digest to actor, tenant, method, canonical route and path arguments, normalized command, V/O/rate version and original file digest where present. Exclude passwords, verification proof, multipart boundary and raw filename. Use canonical ordered keys, UTF-8, explicit nulls and a distinct versioned server HMAC-SHA-256 key. Never store a guessable plaintext digest of bank fields.
2. Check for a prior authorized receipt before expensive work and again inside the transaction. Identical key and digest return the immutable receipt at the original 200 or 201 without a new proof or write. A different actor or digest conflicts without exposing the stored result. Replays never retrieve sensitive content. Precheck proof before decoding. Prepare new bytes and envelope outside retryable work, preserve a candidate across retries, and explicitly dispose of unused staging under the media policy.
3. In Transactions.run use primary, snapshot and majority. Reauthorize and reapply owner policy inside every attempt. Account, membership, tenant and family root are fenced by Auth. Require any future outlet disablement or second outlet creation to write the same tenant fence. Until then no such writer is supported. Reload and verify active outlet, V and any O or rate version sequentially. Read tenant ownership and completion but never use tenants.version as a substitute for V. Profile needs only V because it does not rename the tenant. Authorization timestamps and session version writes are independent from business revisions.
4. For a new protected intent consume proof conditionally in the same transaction. Validate scoped relationships and fiscal use. For a change compare-and-set settings by tenantId and V, increment V exactly once even for outlet, asset or rate edits, update dependents by scope and revision and append each event. Any unmatched expected row aborts. Increment O only if its editable values changed. An unchanged valid command consumes its proof and stores a changed=false receipt only. No business timestamp, event or V/O bump for no-op.
5. Insert the unique receipt last and commit. On concurrent duplicate abort, reauthorize and resolve the winning receipt as in step 2. Do not return a second success on a mismatch. Only the transaction driver may repeat a retry-safe callback. No nested network calls, parallel session queries, file actions, random key generation or alerts in callbacks. Use injectable clock, digest, secret provider, image port, ID allocator, repositories and failure hooks.
6. After success reload canonical data and broadcast invalidation without values. On transport loss, unknown commit or stale client read, GET with Settings-Receipt-Key returns a receipt only for the current actor and scope. Absent receipt is inconclusive. Poll at most twice with delay, then show unresolved status and support reference. Never infer success from masked fields. Only after explicit review may the same intent be resubmitted with the same key. A changed intent requires a fresh read and key. Preserve no secret or key across logout or reload. If the key is lost require history review and support for ambiguous results.

### Fiscal guard

Derive the current India date on the server. Protected differences include registration mode, normalized GSTIN and registered or outlet state. Reject profile state changes or outlet state moves through ordinary edits. Registration must provide both complete addresses, a matching supported state pair and the correct GSTIN presence and state prefix. Use onboarding-rules.ts allowlist, PIN and GSTIN validators. Preserve a legacy differing pair on unrelated edits. Require manual review for uncertain changes of legal entity. Preserve old GSTIN confidentiality. No tax authority verification.

Within the transaction check the tenant use marker and scoped invoices, purchases, creditNotes, purchaseReturns, expenses, payments, supplierPayments and consumed counters for any year or outlet. Issued, posted, reversed, voided or otherwise committed history locks changes permanently. Any draft blocks until reviewed or discarded in its owning module. Block unresolved product category references on transition, missing scope, unverifiable history and unresolved opening or adjustment use. Treat empty history as eligible only under the supported writer set. Check active seller, registration revision and expected settings version again on each transaction retry.

Future writers must call **reserveFiscalUse** inside the same transaction as first or later posting, draft creation/change, linked product change or counter consumption. Conditionally increment settings.fiscalFence on the same tenant document, verify current registrationRevision and applicable series/rate revision, set firstFiscalUseAt once for consumption and freeze the selected configuration. Protected changes and numbering edits conditionally match that fence and also write settings. A write conflict forces re-evaluation. Draft-only touches never mark consumption. No bypass via import, cancellation, return, backdating or separate module. This serialization can limit throughput and requires load tests before posting.

~~~mermaid
sequenceDiagram
  participant E as Registration edit
  participant S as Tenant settings
  participant P as Future posting
  E->>S: Snapshot V, fence and history
  P->>S: Conditional fence increment plus consumption
  P->>P: Commit issue, snapshots and audit
  E->>S: Conditional revision write
  S-->>E: Write conflict
  E->>S: Retry and recheck current use
  S-->>E: 409 protected
~~~

If the edit commits first the stale posting must fail and require draft recalculation. At configuration time choose Decimal128 percentage points with six fractional digits maximum over integer basis points, which lose finer increments. Use decimal strings, prohibit signs, exponents and binary floats, normalize trailing zeros for equality. Validate real ISO dates with exclusive end. Activate at start of local day. First start today or later. New scoped category gets a generated ID. A successor requires the unique open predecessor and expected revision, starts later than predecessor and no earlier than tomorrow, closes and increments predecessor and inserts a new version-1 row. Retirement sets a future end after start only on an open row. Do not reopen a closed category. Reject duplicate category identity/start, overlapping intervals, backdates, inconsistent treatment or missing source. Scheduled before start, active within interval, inactive after. Preserve historical versions. Specialist-reviewed sourceRef, applicability and dates must accompany production rates. No prefilled statutory list.

### Series

Trim and uppercase ASCII prefix, validate letters only. For YYZZ take the final two digits of the starting and following year from the April boundary in Asia/Kolkata, zero-padded. For none omit the year component. Join nonempty parts with the chosen separator. Pad the positive sequence to width p with leading zeroes. Capacity is 10^p − 1 with no growth beyond p. Maximum length is prefix length + p + (four if year shown) + separator length × (two if shown, one otherwise). Reject over 16 or equal normalized invoice and credit prefixes. Letter-only prefixes followed by digits or punctuation make different prefixes disjoint. INV-2627-000001 is illustrative, never a stored default. No starting override.

Before changes check both current and historical series, counters and issued snapshots under the guard. If use cannot be reconstructed lock the affected kind. Once used freeze the entire kind's format across rollover in this MVP. Reject changed locked kinds even if a prefix is renamed back. Different years have separate scopes even with year omitted. Later **allocateNumber** accepts authenticated context, seller registration key, document kind, business date, expected revision, idempotency key and transaction session. It atomically increments a bounded counter under the existing unique registration/year/type/series key, enforces cross-kind uniqueness, stores issued snapshot and receipt with posting and audit, and rolls back the increment on abort. On exhaustion block, never wrap. No implementation now. Purchase returns need an independent decision on tenant-wide uniqueness before PR activation.

### Event projection

Prefix every following action with settings. Append a summary tax.update plus exactly one rate detail. Record invoice.update plus template.change when relevant. One entry per distinct applicable action and revision. No raw before/after values. Store tenant, authenticated actor, target type and ID, outlet for outlet-related changes, server instant, correlation ID, domain, resulting V and only changed field names from the following dictionary.

| Suffixes | Allowed summaries |
|---|---|
| profile.update, outlet.update | Corresponding profile or outlet field names, address as one group |
| registration.change, tax.update, tax.create, tax.supersede, tax.retire | registrationType, gstin, stateCode, address, categoryId, treatment, rate, effectiveFrom, effectiveTo, sourceRef |
| financial.update, numbering.update | FinancialPreferences keys or invoiceSeries, creditSeries |
| invoice.update, template.change | InvoicePreferences keys |
| payment.bank.replace/remove, payment.upi.replace/remove, payment.instructions.replace/remove, payment.visibility | bank, upi, instructions, showBank, showUpi |
| logo.upload/replace/remove, signature.upload/replace/remove | logoId or signatureId |

Slash notation expands to separate suffixes. Anchor audit and rate cursors by scoped ID, filter, sort key and as-of date using an opaque authenticated token. Resolve within tenant, domain and same filters before strict descending pair seek, limit+1. Invalid cursors 400, foreign or missing anchor 404. Return only schema fields. Preserve actor-only /audit. Rejections log bounded security category and correlation, never values.

### Faults and UI

Extend common/http.ts availability classification and main.ts no-store middleware to all Settings paths including streams and errors. Preserve X-Correlation-Id and Error. 400 VALIDATION_ERROR, 401 UNAUTHORIZED, 403 FORBIDDEN or ONBOARDING_REQUIRED, proof-specific 403 per security design, 404 NOT_FOUND, 409 CONFLICT for stale/locked or IDEMPOTENCY_CONFLICT for changed key use, 413 PAYLOAD_TOO_LARGE, 415 UNSUPPORTED_MEDIA_TYPE, 422 BUSINESS_VALIDATION, 429 RATE_LIMITED, 500 INTERNAL_ERROR including unknown commit, 503 DATABASE_NOT_READY, STORAGE_UNAVAILABLE or PAYMENT_UNAVAILABLE. No sensitive error values. An interrupted stream terminates without an appended JSON body. Never cache an incompletely received image. See [frontend states and preview](development/BUSINESS-SETTINGS-DESIGN-v0.3.0.md).

### Persistence implementation · 19 December 2026 IST

Prompt 016 adds business-settings.ts to the existing database schema registry and migrations/incremental for explicit DDL. Startup, readiness and worker primary checks reject provisional 006. Stop writers separately throughout maintenance. The local dispatcher recognizes an exact verified successor before evaluating older plans. See [recovery protocol](development/BUSINESS-SETTINGS-MIGRATION-DESIGN.md) and [local evidence](development/BUSINESS-SETTINGS-DATABASE-IMPLEMENTATION.md). At 016 the input fix and all eleven operations were pending.

### Profile and security revision · 19 December 2026 IST

[Prompt 017 implementation](development/BUSINESS-SETTINGS-PROFILE-SECURITY-IMPLEMENTATION.md) implements the owner view, profile/outlet commands, history and password verification. An explicit raw guard and closed template mapping enforce the onboarding correction. The transactional snapshot starts with current authorization. An outlet lifecycle writer must also touch the tenant and revoke affected families in the same transaction. The API accepts the complete confirmed copy under V and O. A normalized match uses a fresh server projection of the address. Other same-state addresses are independent edits.

Business audit uses a base64url anchor with ObjectId, UTC milliseconds and action filter authenticated by a separate HMAC. Resolve inside the tenant and domain before descending pair seek. Receipts bind normalized canonical JSON to actor, tenant, method, path and revisions. No expiry policy exists. Retain the current digest key for receipt comparisons. Authorization and key conflict checks apply on replay. No public grant-consuming command is enabled.

## 11. Customer Management

**Revision 23 December 2026 IST · Prompt 027 · 1.1.1 → 1.2.0-draft.** CM D01–D08 approved. [OpenAPI](openapi.yaml) and [operation mapping](API-traceability.md#customer-management-design-trace) replace the planned customer master contracts in §3. Preserve the deferred transactions operation. [DDD §14](DDD.md#14-customer-management) and the [design register](development/CUSTOMER-MANAGEMENT-DESIGN-v0.4.0.md) define field and event policies.

### Components and ingress

In the existing CustomersModule use one CustomersController, explicit DTO parsers, pure normalization and lifecycle functions, CustomerQueryService, CustomerCommandService and CustomerRepository. Keep cursor, review and receipt helpers local to the module. Use existing AuthModule, DatabaseModule, shared transactions and a narrow Settings default-tier read. Return explicit projections. Serve static search, receipt and duplicate-check paths before parameterized paths.

Use business policies and CurrentAuth. Require customers:read on queries, customers:write on commands and both for duplicate-check and receipt resolution. Recheck the applicable policies and completed onboarding on current principals. Reject untrusted Origin when present, scope headers or fields, unknown keys at any depth, repeated parameters, operators, arbitrary sort paths and malformed ObjectId strings. GET has no body. Only declared query parameters are accepted. Require application/json for POST and PATCH, at most 32 KiB. Use private, no-store, no-referrer, nosniff and a correlation ID on successes and errors. No refresh cookie authority. Preserve trusted Origin and CSRF enforcement on existing cookie routes. Never automatically retry customer POST/PATCH through session refresh.

Use the existing Error envelope. Return safe field paths and fixed messages, never input echoes. Use 400 for structural errors and invalid cursors, 401 for invalid live identity, 403 for permission, Origin or ONBOARDING_REQUIRED, 404 for missing or foreign resources, 409 for stale version, lifecycle, review or key conflicts, 413/415 for body limits/type, 422 for merged-domain violations, 429 for throttling, 500 for unexpected failure and 503 DATABASE_NOT_READY for unavailable verified infrastructure. Extend the shared allowlist for customer codes. Never expose exception detail, query text, PII or match lists in errors.

### Reads and navigation

Resolve current authority in a scoped snapshot. Allowlist tenant-first equality lookups and projected fields. Build keyset predicates server-side. Lookup and project each related record under the same trusted tenant. Do not put filters into raw Mongo expressions. Use the current tier only where the master has no preference. Never persist inherited values. Omit fields when unavailable. Fail closed on invalid required defaults.

- Browse one status partition (active by default) with an optional registration filter. Name sort defaults ascending. Descending reverses both nameKey and ObjectId. Search by literal normalized prefix via a binary range, or exact canonical phone or GSTIN with ascending ID only. Apply the same filters. No arbitrary regex, raw searches in URLs or expensive total count. Seek strictly beyond the last returned tuple and fetch limit plus one, default 25, maximum 100.
- Activity first resolves the scoped target including archived. Filter by tenant, customer domain, target type and ID. Seek on occurredAt and ObjectId descending. Allowlisted actions only. Return actor ID, UTC time, action, revision and field identifiers. The UI localizes times.
- Use opaque authenticated encrypted base64url cursors (≤2,048 characters, 15-minute expiry) bound to version, key ID, actor, tenant, purpose, target if any, normalized filter digest, order, limit and last tuple. Reject malformed, altered, expired or mismatched cursors. Omit nextCursor at end. Changing results can move rows across pages. Restart after mutation or filter change.

### Duplicate review

1. Accept a full create, update or restore intent with the intended Idempotency-Key. Update and restore require a tenant-scoped ID and current version. Compute the same canonical resulting profile as the commit path. Compare all present keys on create/restore and when a comparison value changes on update. Skip unchanged edit keys as a group only when none changed. Exclude self and absent values. A duplicate-check request makes no writes and reserves nothing.
2. For each exact normalized name, phone, email and GSTIN seek both active and archived partitions by ID. Read up to 11 per key per partition. Union by scoped ID and compute matching field identifiers for each returned candidate. Order by highest priority matched field (GSTIN, phone, email, name), then ID ascending. Return up to ten, plus an overflow indicator. Show name, status, field identifiers and optional masked hints (last four characters only). No raw contacts or full GSTIN. Any GSTIN match produces strong level. No match returns none without proof.
3. A warning issues a five-minute, authenticated opaque confirmation. Bind the version, key purpose, tenant, actor, method, intended path, command key, target and expected version, canonical *entire* normalized submission with explicit clears, merged result digest and reviewed evidence (ordered IDs, versions, fields, severity and overflow). Protect the digest and expiry with a dedicated key. No PII in the token. Cap at 1,024 base64url characters. Edits invalidate review. Show overflow clearly and disclose only the bounded review. An ordinary warning requires an explicit proceed choice. A strong warning requires an additional GSTIN acknowledgement.
4. Recompute inside the authorized write transaction. A warning without proof, stale evidence, unexpected proof, or a validly shaped but unbound proof returns 409 DUPLICATE_REVIEW_REQUIRED. Return no candidates on conflict. Recheck through duplicate-check. A user cannot bypass the review by skipping that endpoint. Duplicate names, contacts and GSTIN are never unique constraints.

### Mutation order and uncertain results

1. Parse and normalize the complete command. Require an independent random key with at least 128 bits of entropy, 22–64 base64url characters. Preserve absent versus null. Use canonical ordered JSON and a keyed digest of actor, tenant, operation, method, path, expected revision, normalized fields and confirmation fingerprint if supplied. Use separate purpose keys for receipts, proofs and cursors. Do not log any of them.
2. Require verified 007, authorizeWrite in one database session and recheck current grants, tenant, outlet and onboarding. Preserve the existing family, identity, membership and tenant write fences. All customer writers must touch the same tenant fence before matching. A competing commit forces a fresh snapshot and duplicate decision. No external calls inside the transaction.
3. Resolve operation customers.v1 plus tenant and key before testing the current resource version or proof expiry. Compare actor and authenticated request digest using the recorded key ID. Same authorized intent replays its original status and receipt. Conflicting intent or actor returns 409 IDEMPOTENCY_CONFLICT without disclosure. Recheck authority even for replay. Retain old digest keys. Missing keys fail closed.
4. Re-read the scoped document. Enforce lifecycle and version, validate the merged result and perform applicable duplicate checks. Return STALE_VERSION for an old revision and CUSTOMER_STATE_CONFLICT for invalid state or exhausted version. Never silently upsert. Conditional write requires tenant, ID, expected active and version. Create uses a fresh ObjectId. Increment a changed version exactly once. A normalized no-op records a changed=false receipt only.
5. Append the primary event and any separate duplicateOverride event at the same committed customer version, then persist the receipt. A warning, failed conditional write, missing receipt or failed audit aborts all changes. For a concurrent receipt collision, abort and resolve the winning receipt in a fresh authorized transaction. Bound transient retries. Preserve the driver's unknown-commit handling. Do not assume rollback after lost acknowledgement.
6. Return 201 for create and 200 for other writes, with resultId, version and changed. Fetch current detail separately. Resolve an uncertain write by GET /customers/receipt with Customer-Receipt-Key, authorized by tenant and actor. A 404 is unconfirmed. Retry deliberately with exactly the saved key, intent and proof, never create a new key automatically. A confirmed rejection permits fresh review and key. Clear private state on identity loss. An expired proof cannot start a new commit. It cannot defeat replay of an already committed identical command.

### Future contracts

An internal activeBuyer(actor, id, session) lookup returns only an eligible scoped buyer projection and version. Future issue must revalidate eligibility and serialize with customer edits, then snapshot the approved invoice inputs. Retain separate scope checks for joins to posted activity. Never update historical invoice content, reassign an existing buyer or calculate money here. No exposure of system metadata through client change sets.

## 12. Product Management

**Revision 25 December 2026 IST · Prompt 033 · 1.2.0 → 1.3.0-draft.** This section replaces the product rows in §3. It applies the ingress, error, cursor, receipt and recovery rules of [§11](#11-customer-management) except where stated. See the [operation trace](API-traceability.md#product-management-design-trace) and [design](development/PRODUCT-MANAGEMENT-DESIGN-v0.5.0.md).

### Reads

- GET /products selects one lifecycle state with optional type, category and tax status filters. Search uses `mode` with `term`. Name and SKU match a literal prefix. Barcode matches exactly. Sort by name in either direction, by SKU for SKU search and by ID for barcode search. Product terms are not personal data, so they may appear in the API query. Exclude them from logs.
- Bind cursors to actor, tenant, filters, order and limit with a 15-minute expiry. Fetch limit plus one, default 25 and maximum 100.
- Project the tax category name, its status and the rate in effect on the current India date. Never store them on the product. Return `effectiveWholesalePrice` without persisting it.
- GET /products/options returns the registration type, default price basis, units, up to 200 category suggestions, up to 100 assignable tax categories and `taxCategoryAssigned`. That flag covers active and archived products.

### Writes

1. Parse a closed body of at most 32 KiB. Require an Idempotency-Key. Verify 008, then authorize inside the transaction using the existing tenant fence.
2. Resolve a repeated key before checking the version. The same request returns its original receipt. A different request or actor returns IDEMPOTENCY_CONFLICT.
3. Read the scoped product and current Settings. Check state, version and the merged result. Apply seller-dependent rules to the current registration state, never to a client claim.
4. When a type or unit changes, look for the product in stock balances, movements, adjustments, invoice lines and purchase lines in the same business. Any match returns PRODUCT_IN_USE. Return lines refer to an original document line, so invoices and purchases cover them.
5. When a tax category or price basis is set, changed or cleared, call `reserveFiscalUse` with `consume:false` and the versions read in this transaction. A competing Settings change then forces a retry with fresh rules. Clear a category by removing the field. A stored null would still hold the registration lock.
6. Check the SKU across both lifecycle states and return PRODUCT_SKU_EXISTS on a match. The unique index settles races.
7. For create, restore or a changed barcode, look for matches in both states and require a bound five-minute confirmation, as for customers.
8. Write the product conditionally on tenant, ID, state and version. Add its event or events and the receipt in the same transaction.

**Duplicate-key errors.** Inspect which unique index failed. A `skuNormalized` failure is PRODUCT_SKU_EXISTS. Only an idempotency-key failure is resolved as a repeated request. The customer handler treats every duplicate key as a repeated request and must not be copied unchanged.

New 409 codes are PRODUCT_SKU_EXISTS, PRODUCT_IN_USE, PRODUCT_STATE_CONFLICT and IMPORT_REVIEW_REQUIRED, alongside STALE_VERSION, DUPLICATE_REVIEW_REQUIRED and IDEMPOTENCY_CONFLICT.

### Import

Allow a 1 MiB JSON body on the two import routes only, with at most 512 KiB of decoded CSV and 500 rows. Limit each owner to ten import requests a minute. Preview writes nothing. Commit repeats every check, writes sorted by normalized SKU and stores one import receipt. Each changed product gets its own event with the shared import ID. Unchanged rows write nothing. An unexpected failure rolls back the whole file.

### Future contracts

An internal `activeProducts(actor, ids, session)` lookup returns scoped active products. Sales, Purchases and Inventory must also touch each selected product in their transaction, so that archive, type and unit changes cannot race the first use.

## 13. Inventory

**Revision 26 December 2026 IST · Prompt 040 · 1.3.0 → 1.4.0-draft.** This section replaces the inventory rows in §3. Prompt 041 implemented it locally. It applies the ingress, error, cursor, receipt and recovery rules of [§11](#11-customer-management) except where stated. See the [operation trace](API-traceability.md#inventory-design-trace) and [design](development/INVENTORY-DESIGN-v0.6.0.md).

### Reads

- GET /inventory pages active goods in name order, using the product search rules of §12. Scope balances by tenant, outlet and product. Resolve a stock filter to product IDs before paging. A missing balance means not recorded, never zero.
- GET /inventory/alerts returns goods whose recorded quantity is at or below their level. Calculate it on read.
- GET /inventory/movements orders by business date and ID, newest first, or by sequence when one product is chosen. Archived products stay readable. Join the note from the adjustment in the same tenant.
- GET /inventory/products/{id} returns current stock, the registration type for the cost hint, the reference cost, and `firstEntry`, which is true while the business has no stock movement.
- Bind cursors to actor, tenant, outlet, filters, order and limit with a 15-minute expiry. Default 25 and maximum 100.

### Writes

1. Parse a closed body of at most 32 KiB. Require an Idempotency-Key. Verify 009, then authorize inside the transaction using the existing tenant fence.
2. Resolve a repeated key first. The same request returns its original receipt. A different request or actor returns IDEMPOTENCY_CONFLICT.
3. Read the active product through the Products lookup. Reject services. Check whole-number units, reason, note and cost rules.
4. Call `reserveFiscalUse` with `consume:true` and the versions read in this transaction.
5. Increase `stockFence` on the product, matching tenant, ID, active state and product version. This is a real write, so a simultaneous archive, type change or unit change conflicts and is checked again.
6. Read the balance. Compare its sequence with the reviewed version, then check the date, the acknowledgements and the available quantity.
7. Calculate with scaled integers as in the design. Insert or conditionally update the balance on the expected sequence. Insert the adjustment, movement, audit event and receipt.

Preview runs steps 1 and 3, reads the settings and balance, and calculates the result without writing. It returns the acknowledgements that the save will need.

Steps 3 to 7 form one internal posting service that takes the caller's transaction session. A caller with several products posts them in product ID order. An unexpected failure rolls back everything.

New 409 codes are STOCK_INSUFFICIENT, STOCK_ALREADY_OPENED, STOCK_NOT_RECORDED, STOCK_DATE_CONFLICT and STOCK_CONFIRMATION_REQUIRED for inventory, and PRODUCT_HAS_STOCK for archive. STALE_VERSION means stock changed after the review. The error envelope stays unchanged, so the screen reloads the available quantity instead of reading it from the error.

### Changes to Products

- Archive reads the balance in its transaction and returns PRODUCT_HAS_STOCK when the quantity is above zero.
- List and detail include `stock` for goods when the actor has inventory:read and the database is at 009.
- The type and unit lock check looks up stock by tenant, outlet and product so that it uses the unique index as history grows.

## 14. Suppliers and Purchases

**Revision 27 December 2026 IST · Prompt 046 · 1.4.0 → 1.5.0-draft.** This section replaces the SUP and PUR rows in §3, except returns and refunds, which stay as unrefined drafts for v0.8.0. It applies the ingress, error, cursor, receipt and recovery rules of [§11](#11-customer-management) except where stated. See the [operation trace](API-traceability.md#suppliers-and-purchases-design-trace) and [design](development/PURCHASES-DESIGN-v0.7.0.md).

### Suppliers

Follow §11 for reads, duplicate review, mutations and uncertain results, with the supplier fields. Share the pure normalization, matching and state functions with Customers instead of copying them. Composition is a normal supplier type. Every supplier writer touches the same tenant fence before matching.

List and detail add the outstanding and overdue amounts, summed from purchase balances for the suppliers on the page only. Transactions merge three ordered sources, namely bills, cancellations and payment events, by business date, then source, then ID, newest first. Read one row more than the page from each source and seek strictly after the last tuple.

### Drafts

1. Parse a closed body of at most 64 KiB. Verify 010, authorize inside the transaction and resolve a repeated key first.
2. Require the supplier and every product in the same tenant. Refuse an archived supplier when creating a draft or changing its supplier.
3. Call `reserveFiscalUse` with `consume:false`, so that a new draft cannot race a registration change.
4. Store only what was entered, with line IDs from position, the normalized bill number and the financial year. Do not store calculated amounts. An edit replaces the draft on its expected version.
5. Discard deletes the row on its expected version and status draft, and writes the audit event and receipt.

### Review and posting

One evaluation function serves review and posting. It loads the supplier, all products, all balances, the seller, and the outlet state in one query each. It returns problems, required acknowledgements, totals and stock effects. Review stops there and writes nothing. Posting continues in one transaction:

1. Resolve a repeated key. Read the draft and compare its version.
2. Reserve fiscal use with `consume:true`. Increase `purchaseFence` on the active supplier at the reviewed version, then `stockFence` on every distinct product in ID order with one ordered bulk write. Each is a real write, so a simultaneous edit, archive or unit change conflicts and is checked again.
3. Evaluate from this transaction's data. Refuse any problem, a changed total or a missing acknowledgement. Never trust figures from the review.
4. Pass the goods lines and their exact stock values to the inventory posting service. It applies them in product ID and line order, writes each balance once on its expected sequence, and inserts one movement for each line.
5. Change the draft to posted with the supplier and shop copies, calculated lines and totals. Insert the balance, audit event and receipt.

A bulk write that matches fewer rows than expected rolls back everything. Do not issue one query per line. Retry a transient conflict within the existing limit, reading all values again.

A duplicate key error on the posted-bill index returns PURCHASE_DUPLICATE_BILL. Stock that changed since the review does not stop a posting, because a purchase only adds stock and the result is recalculated.

### Payments and cancellation

- Every payment, reversal and cancellation updates the bill's `documentBalances` row on its expected version, so simultaneous commands serialize. The loser receives STALE_VERSION.
- A payment requires a posted bill and an amount within the outstanding amount. A reversal copies the amount and method of its payment, and the unique `reversesId` index allows one. A reversal cannot itself be reversed.
- Cancellation requires a net paid amount of zero. It combines the bill's lines by product, removes them through the inventory posting service, and compares the recalculated difference with the reviewed one. It then sets the bill to cancelled and its outstanding amount to zero.
- Cancellation needs no active product or supplier. It still increases `stockFence`, so an archive cannot race it.

New 409 codes are SUPPLIER_STATE_CONFLICT, PURCHASE_STATE_CONFLICT, PURCHASE_DUPLICATE_BILL, PURCHASE_CONFIRMATION_REQUIRED, PURCHASE_HAS_PAYMENTS, PAYMENT_EXCEEDS_BALANCE and PAYMENT_REVERSED. The error envelope stays unchanged.

### Changes to Inventory

- The posting service gains a multi-line receipt with exact values, and a multi-product removal. The single-entry path and its results stay unchanged.
- `costing.ts` gains a receipt that takes the value directly. It must not multiply by a rounded unit cost.
- History returns the new kinds and `purchaseId`. An opening after a purchase returns STOCK_ALREADY_OPENED.
