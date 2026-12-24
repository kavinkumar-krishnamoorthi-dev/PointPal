# PointPal v0.4.0 Customer Management analysis

22 December 2026 IST · Prompt 026 · Analysis only · [Implementation plan](CUSTOMER-MANAGEMENT-IMPLEMENTATION-PLAN.md)

**Prompt 027 disposition · 23 December 2026 IST.** Owner approved D01–D08 with safeguards. The [current decision register](CUSTOMER-MANAGEMENT-DESIGN-v0.4.0.md#1-decision-register), [FRD §10](../FRD.md#10-customer-management) and [implementation tracker](CUSTOMER-MANAGEMENT-IMPLEMENTATION.md) supersede the original proposals below. Include email duplicate warnings, strong GSTIN acknowledgement and versioned restore. Permit customer-specific redacted audit and defer exports. The [007 design](CUSTOMER-MANAGEMENT-MIGRATION-DESIGN.md) covers shared validators and readiness.

**Historical Prompt 026 analysis.** The following findings, recommendations, pending decisions and line references describe the v0.3.0 baseline as reviewed on 22 December. They are preserved for comparison.

Deliver a tenant-wide customer directory with safe editing, duplicate warnings, archive, and a private record of profile changes. A verified owner should be able to find the right buyer without collecting unnecessary information. Future Sales must be able to select a current customer and preserve exactly what was issued.

## 1. Evidence and authority

Local `main` and peeled `v0.3.0` both resolved to `b84aa3b55a54ec7cc4e62f14e63312c4d1d3552e`. The working tree was clean at entry. The owner closed Business Settings. This assessment uses repository evidence only. No live collection, applied migration, workload or customer data was inspected.

**Baseline** identifies approved MVP obligations or an existing design constraint. The [FRD](../FRD.md) §1 distinguishes numbered requirements from proposed defaults. **Observed** identifies checked-in behavior. **Proposed** covers every new policy, field, limit, route, screen, migration and stage below. **Deferred** means an obligation remains open for its owning milestone. This analysis grants no implementation authority and changes no contract.

| Source | Observed baseline and consequence |
|---|---|
| [FRD](../FRD.md) §§2, 3.3, 3.6, 4, 5, 7, 9 | FR-CUS-01–03 cover master editing, list/archive and financial transactions. The latter requires actual sources. FR-SAL-01/02, FR-RPT-02 and UAT-09/10/11 constrain future integration. |
| [HLD](../HLD.md) module table and Business Settings boundaries | Customers owns party data. Sales consumes it and owns issued documents. History consumes sales read models. Preserve service boundaries and avoid circular module writes. Seller registration stays independent. |
| [LLD](../LLD.md) §§1–3, 7, 10 and [authorization guide](AUTHORIZATION-GUIDE.md) | Reuse guarded business routes, DTO allowlists, tenant repositories, version conflicts, transaction sessions and safe projections. Settings commands are a precedent with module-specific assumptions. |
| [DDD](../DDD.md) §§2–3, 4.5, 4.26–27, invoice and Business Settings tables | Tenant owns customers. Shared Address and immutable Party differ. Three non-unique search indexes exist. Document balances belong to posted sources. |
| [OpenAPI](../openapi.yaml) lines 930–1414, 7050–7088, 8268–8301, 9037–9048 and [traceability](../API-traceability.md) lines 18–23 | Six operations marked planned. No implementation claim follows from a generated Swagger entry. |
| [CustomersModule](../../backend/src/modules/customers/customers.module.ts) and [Angular page](../../frontend/src/app/features/customers/page.ts) | AppModule imports an empty module. A guarded lazy route and module navigation exist. The page is a placeholder. No customer controller, service, workflow or production selector exists. |
| [Schema](../../backend/src/database/schemas.ts) lines 4–5 and 54–71, [006 validators](../../backend/src/database/migrations/incremental/validators.ts), [prior validation](BUSINESS-SETTINGS-INTEGRATION-VALIDATION.md) | Strict Mongoose model with timestamps, version starting at 1 and automatic indexing off. No strict customer database validator through 006. Prior local 006 evidence covers 28 application collections, one ledger, 88 indexes and 12 validators. Customers is among 16 deferred collections. |

## 2. Scope reconciliation

CM identifiers organize proposals for review. Keep FR-CUS IDs and acceptance tests traceable even where only part can be exercised. The [test plan](CUSTOMER-MANAGEMENT-IMPLEMENTATION-PLAN.md#4-acceptance-and-test-matrix) defines release evidence.

| Proposal | Baseline | Recommended v0.4.0 result |
|---|---|---|
| CM-01 List | FR-CUS-02, §2 | Active directory by default, summaries and access to archived records. Include direct detail navigation. |
| CM-02 Create | FR-CUS-01 | Minimal named buyer, optional enrichment, server identity, atomic audit and retry protection. Expose a scoped active-customer query for later selection. |
| CM-03 Edit | FR-CUS-01, UAT-09 | Explicit partial updates, optional field clearing, conflict recovery, preserved history. No writes through to drafts or issued documents. |
| CM-04 Individual/business | FRD §1 supports B2B/B2C. No party-kind field exists. | Optional descriptive kind. No inference of tax status, price or sale classification. |
| CM-05 GST | FR-CUS-01, §4.1, DDD §4.5 | Customer registration, matching state and structural checks independent of seller. Leave unsupported tax decisions gated. |
| CM-06 Addresses | FR-CUS-01, DDD §3 | Separate optional Indian billing and shipping blocks. Single-use copy with independent editing. |
| CM-07 Retail/wholesale | FRD §3.3, FR-BS-05, FR-SAL-01 | Optional preferred price tier. Show inherited business default when absent. No pricing engine. |
| CM-08 Discovery | FR-CUS-02, LLD §2 | Name, phone and GSTIN search, registration/status filters, bounded stable sorting and cursor navigation. |
| CM-09 Lifecycle | FR-CUS-02, DDD §4.5 | Create active, archive with confirmation, keep details and history readable. Defer reactivation. No delete or arbitrary active toggle. |
| CM-10 Duplicates | FR-CUS-01, DDD §4.5 | Warn and allow a deliberate save. Include archived matches. No uniqueness constraint on contact or tax values. |
| CM-11 Activity | FRD §2, DDD §4.27 | Proposed customer-specific change log. Keep separate from personal activity, settings events and financial transactions. |
| CM-12 Balance foundation | FR-CUS-03, FR-RPT-02, §4.3 | Define scoped identity, snapshot and read contracts. Defer money, transaction pages, original links and reconciliation to posted sources. No fabricated zero balance. |

**Additional work worth including** is a clear stale-edit path, safe handling of a lost create response, useful archived-match guidance and a selector contract test. Defer bulk import, merge, messaging, multiple contacts/addresses, remote GST lookup, staff/outlet assignment, credit enforcement and marketing. Export needs an explicit scope decision under §3. No dependency or service addition is assumed.

## 3. Decisions for one owner review

Each row offers a recommended choice and its consequence. Accept together or amend individual rows. Where a departure is declined, resolve the affected contract before coding. Preserve the rest of the baseline.

| ID | Decision and recommendation | Boundary or alternative |
|---|---|---|
| D01 | Keep name and registration required. Add optional individual/business kind and preferred price tier. Use name as the buyer's legal or personal name. | Existing records can omit the new fields. A mandatory kind, separate trade name or customer number needs a collection and migration decision. |
| D02 | Permit regular and unregistered entry. Preserve composition in storage and show existing composition profiles read-only pending review. Require a supported matching state and GSTIN for regular entry. Keep PIN optional for customer addresses. | DDD §4.5 and OpenAPI include composition. FRD §4.1 requires specialist review. FR-BS-03 limits the seller only. Explicitly approve this narrower input set and legacy handling or specify supported buyer composition rules. |
| D03 | Warn on exact normalized name, phone or GSTIN and let the owner proceed after review. Include archived rows. Archive closes edits and future selection. Defer restore. | No silent block or merge. Restoration would add a new command and duplicate review. Archive remains possible after future financial use without erasing collection rights or history. |
| D04 | Permit future-facing corrections after use. Require a different profile for a different legal buyer. For an established buyer, route a change of legal identity to new creation. | Confirm what future evidence distinguishes correction from replacement before Sales. No seller-specific fiscal lock copied to customers. No silent reassignment or rewriting of historical records. |
| D05 | Approve a customer audit amendment for actor, instant, action, target, field names and committed version only. Exclude raw values and free text. | FRD §2 requires reasons and before/after for sensitive changes. D12 explicitly applies only to Business Settings. Without amendment, settle sensitive fields, protected evidence, reason, retention and access first. |
| D06 | Ship bounded directory search and a private activity view. Defer customer exports pending field policy, permission and retention review. | FRD §2 includes permission-scoped list exports. No customer export operation exists. Retain the obligation or add a separately specified export with authorization and spreadsheet safety. |
| D07 | Retain optional credit days as metadata. Keep walk-ins outside the customer master. Defer opening balances, credit limits, financial history and settlement. | Approve staged AC-CUS-01/02 and FR-CUS-03 evidence. Financial acceptance stays open. Future price precedence and settlement require Sales review. |
| D08 | Approve the wire changes in §5 for private search, summary projections, duplicate review, activity and replay-safe writes, with a compatible migration after 006. | These are changes to planned operations and shared persistence. Freeze the revised contracts and compatibility tests before enabling writers. |

## 4. Proposed business rules

### Identity, contacts and addresses

| Input | Proposed treatment |
|---|---|
| ID and scope | Server-generated ObjectId. Tenant plus ID identifies the customer for every lookup. The verified active outlet gates access to the business, while customers are shared within that tenant. No customer outlet key, client scope, login, public sequence or implicit walk-in row. |
| Name and kind | NFC, trim, 1–200 Unicode code points, preserve spelling and internal display punctuation. Allow Indian scripts and personal or registered names. Reject blank and control input. Optional `customerKind` is `individual` or `business`. Leave missing values unspecified. An individual can be registered and a business can be unregistered. |
| Phone | Optional single number. Propose the Settings punctuation set and 25-character cap, with 7–15 digits after removing formatting. Treat a bare ten-digit domestic number and its explicit +91 equivalent alike for matching. Preserve other valid dialing forms without guessing missing area codes. Shared household numbers are possible. |
| Email and notes | Optional validated email up to 254 characters. Normalize only the domain case. Optional plain-text notes up to 2,000 code points. Render as text. Keep both out of suggestions, analytics, activity and list rows. |
| Registration | Explicit choice. For regular buyers, normalize GSTIN to uppercase, validate the existing 15-character pattern and supported two-digit State/UT prefix against `stateCode`. Require that state even without an address. Reject missing or mismatched pairs. For unregistered buyers forbid GSTIN and allow state to be absent. On transition require explicit clearing of an old GSTIN in the same edit. |
| Addresses | Each block independently optional. When present require line1, city, supported state and country IN. Optional line2 and postalCode. Cap address lines at 200 and city at 100. Supplied PIN is six digits beginning 1–9. Billing state must agree with the recorded customer state if present. Shipping may differ. Confirm replacing entered shipping data on copy. Never synchronize later edits. |
| Terms and tier | Optional `creditDays` as integer 0–365 proposed, absent means unspecified and zero means no days. No automatic due date. Optional `preferredPriceTier` retail/wholesale. Propose future explicit draft choice over customer preference over FR-BS-05 default, subject to Sales approval. Never copy a changing inherited default into the master. |

Use the supported states and structural pattern from [onboarding rules](../../backend/src/modules/auth/onboarding-rules.ts). A structural pass does not verify registration, ownership, checksum, PIN locality or statutory compliance. FRD's 9 December PIN amendment is scoped to onboarding. Do not apply mandatory seller addresses, matching outlet state or seller-only tax eligibility to a buyer. Require missing sale-specific B2B information before future issue. Place of supply must be determined independently under FRD §4.1. Non-GST sellers still cannot charge GST.

### Duplicates, lifecycle and historical integrity

1. Normalize comparison keys on the server. Use NFC, trimmed/collapsed whitespace and a documented case fold for names. Preserve script and diacritics. Use canonical phone and GSTIN values. Do not match missing values, infer equivalence from email alone or match the current ID on edit.
2. On create or changes to comparison fields, check within the tenant for exact matches, including archived records. Rank GSTIN, phone, then name. Return a bounded summary, matched field labels and a way to open the existing profile. Mask phone and GSTIN in suggestions. Never attach a record automatically.
3. Offer **Open existing**, **Review entry** or **Save separately**. Tie the override to the checked input and matches, invalidate on edits and recheck at save. A stale review returns a fresh warning. Parallel independent creates can still match under a warning-only policy. Repeating one request must create exactly once.
4. Create active at version 1. Archive only with the current version and confirmation. Keep the archived row visible through a filter and its direct link. Stale edits and repeated independent archive commands conflict. Preserve existing links and exclude archived IDs at future selection and issue, including an old draft. Existing obligations, refunds and credits must remain accessible through their source documents.
5. Master edits affect subsequent choices. Sales should resolve the authorized active buyer again in the posting transaction, detect an intervening edit/archive and require reconfirmation. Copy the approved Party fields at issue. DDD §3 has one Party address and `legalName`, while the master has two addresses and `name`. Agree billing, shipping and delivery snapshot mapping before issue. Never regenerate issued content from a live customer join.

### Financial boundary

Eligible B2C walk-ins can omit `customerId` under FR-SAL-01. Never create a common debtor or attach an anonymous history to a later named buyer. DDD invoice rules and LLD §7 leave immediate settlement, walk-in refunds and credit eligibility open. No opening amount, credit limit, ledger write, counter allocation or stored running balance here.

Future FR-CUS-03 must query authorized invoices, credit notes, payments, refunds and document balances, support date range and links to originals, and show outstanding and unapplied credit separately. Reconcile partial receipts, credits, reversals and refunds once. FR-RPT-02 as-of reports must exclude later events and derive opening and closing figures from history. Use integer paise as BSON Int64 and decimal strings on the wire. Keep posting in its owning modules. Until sources exist, omit financial values and actions. A profile event is never a financial event.

## 5. Contract and service design for review

All paths below are relative to `/api/v1`. Keep planned operation IDs traceable. Update OpenAPI, traceability, DTOs and Angular contracts together in the later design and implementation stages.

| Current planned operation | Existing success | Proposed disposition |
|---|---|---|
| GET /customers · getCustomers | 200 customersPage | Use for browsing. Replace full rows with summaries. Enumerate active/archived status, registration, name sort direction, cursor and limit. Default active, name ascending, 25 rows, maximum 100. |
| POST /customers · postCustomers | 201 customers | Require closed create payload and Idempotency-Key. Return a safe receipt, then read the scoped detail. |
| GET /customers/{id} · getCustomersId | 200 customers | Allow active and archived detail. Require id, name, registrationType, active and positive version in responses. No internal search keys. |
| PATCH /customers/{id} · patchCustomersId | 200 customers | Require key, expected version and at least one editable field. Omitted fields stay unchanged. Null clears permitted optional fields. Replace an address as a unit. Validate the merged state. Return receipt. |
| POST /customers/{id}/archive · postCustomersIdArchive | 200 customers | Versioned key-protected archive returning receipt. No DELETE or generic status patch. |
| GET /customers/{id}/transactions · getCustomersIdTransactions | 200 TransactionRowPage | Keep planned until financial sources exist. Preserve from/to and cursor, define original links and credits before enabling. No fake empty success. |
| Proposed POST /customers/search | 200 summary page | Body-only private search. Keep free text out of URLs, analytics, proxy logs and history. No side effects. Use the existing authenticated client without automatic POST retry. |
| Proposed POST /customers/duplicate-check | 200 bounded matches | Require write and read authority. Accept only comparison inputs and a scoped optional self ID. No writes or raw identity echoes. Return a short-lived opaque review proof for an explicit override. |
| Proposed GET /customers/{id}/activity | 200 event page | Require scoped customer read. Newest first by UTC time and ID. Include only allowed customer events, never settings, login or other customers. |

**Contract differences to resolve in Prompt 027**

- The planned list exposes generic `from/to/asOf/productId/categoryId` and `search`, with no registration or sort schema. Remove irrelevant list filters, move private terms to the body and keep only meaningful transaction filters. The first `productId` defines YAML anchor `&id002` reused throughout the contract. Preserve or relocate that definition. Avoid changing shared aliases such as `*id007` for unrelated resources.
- `customers` omits version from required and shared versions allow zero. Use customer-specific positive safe integers on reads and updates. Bound creditDays separately. Keep business-owned IDs, active, version on create and server metadata out of input. Separate summary, detail, command, receipt, duplicate and activity schemas. Use dedicated customer Address validation without altering other consumers.
- Use the [shared error envelope](../../backend/src/common/http.ts) with correlation ID and safe field errors. Distinguish malformed input (400), unauthorized (401), permission or onboarding (403), absent or foreign (404), stale state, changed intent or duplicate review required (409 with distinct codes), semantic invalidity (422), throttling (429), unexpected failure (500) and proposed unavailable infrastructure (503). Extend the error mapping explicitly. No raw match data in error messages. Apply no-store, bounded bodies, actor/tenant rate limits and safe route-level diagnostics.
- Use the [policy registry](../../backend/src/common/authorization-policy.ts), business permission decorators and current auth context. Require `customers:read` for queries and `customers:write` for commands, plus read for disclosure of matches. Reject untrusted scope, operators, arbitrary projections and sort paths. Recheck family, user, permissions, membership, outlet and completed onboarding inside the mutation transaction with `SessionService.authorizeWrite`. Apply the same session to all reads, fences, versioned updates, receipt and audit. Revocation winning a race must prevent commit.
- Reuse the [tenant repository](../../backend/src/database/tenant-repository.ts) for scoped scalar reads. Build reviewed customer-specific queries for range pagination, duplicate matching and conditional writes. Filter by tenant plus ID, version and lifecycle state. Never authorize by ObjectId alone. Keep controllers thin and expose a narrow service to future Sales. Avoid direct writes from Sales or Settings.

### Replay, privacy and activity

Propose an actor-bound command receipt under a distinct customer operation namespace using the existing unique tenant/operation/key index. Bind a keyed digest to canonical method, resource, actor, tenant and validated intent including expected version and duplicate decision. Keep verification keys separate from Settings. On an authorized identical replay return the original safe ID, committed version, changed flag and status even after later edits. A changed intent conflicts. Resolve concurrent identical keys through the committed receipt. Reauthorize before disclosing a result. Resolve a prior committed intent before rechecking expired duplicate proof. Do not store a customer snapshot in the receipt.

A meaningful write increments the version once and appends one event. An unchanged normalized edit records only a receipt. Invalid requests, warnings and aborted transactions leave no business side effects. Rotate the client key for a changed intent. On an uncertain result offer deliberate reconciliation with the same key while the identical intent remains in memory. After session loss require a fresh lookup and duplicate review. Never silently resubmit.

Under D05, restrict event targets to the scoped customer, use fixed create, update and archive actions, actor reference, UTC instant, correlation ID, revision and allowlisted changed field names. Project only safe actor label, local time, action, fields and revision. No notes, personal values, registration numbers, proof or before/after payloads in activity. Keep other feeds isolated. The current generic redaction pattern covers GSTIN but cannot protect every name, phone, email or address. Prefer allowlisted diagnostics and test nested fields, query strings, logs, browser storage, caches, recordings and exported artifacts. Set retention and deletion policy before production.

## 6. Persistence and query risks

| Finding | Proposed response |
|---|---|
| [Customer schema](../../backend/src/database/schemas.ts) has no kind, tier or search keys. Credit days is a Number. Address country is a string. | Align strict schema, DTO, server validator and projections. Enforce conditional registration, Indian address, integer bounds, version and lifecycle. Validate derived values at the service boundary. Never invent data for legacy rows. |
| Existing indexes are non-unique `(tenantId,active,name)`, `(tenantId,gstin)`, `(tenantId,phone)`. None establishes every normalized, stable order. | Preserve existing indexes. Test candidate `(tenantId,active,nameKey,_id)` for browse/name prefix, and `(tenantId,phoneKey,_id)`, `(tenantId,gstin,_id)` for exact lookup. Measure cross-status duplicate lookup, registration filter and activity before adding more. No unique contact index. |
| [Settings schema extensions](../../backend/src/database/business-settings.ts) lines 127–148 and [006 validators](../../backend/src/database/migrations/incremental/validators.ts) lines 72–112 constrain structured audits and receipts. | Settings requires its own domain, action set and version. Receipts require `settings.v1`. Extend both Mongoose and strict validators with disjoint customer branches. Close the generic legacy branch against forged customer events. Preserve old auth/settings records and unique key semantics. |
| [Foundation plan](../../backend/src/database/atlas/plan.ts) derives base indexes from schema definitions. [006 manifest](../../backend/src/database/migrations/incremental/manifest.ts) hashes these operations and exact steps. | Freeze historical inventory and checksums with fixtures. Isolate new indexes in a later manifest. Never append to 006 or silently change 001–005 expectations. |
| [Settings readiness](../../backend/src/modules/settings/settings.repository.ts) calls an inspector that accepts five or six ledger entries and exact inventory. | A seventh entry would currently fail Settings. Make inspection version-aware while keeping drift rejection. Verify exact 006 and compatible completed 007, block partial or unknown states. Gate customer access on its verified infrastructure. Preserve earlier authentication compatibility. |

Propose a guarded incremental **007** after completed 006. Inspect data, duplicate comparison keys, missing derived fields, unsupported shapes, legacy composition, index options, shared validators and historical ledger before applying. Stop on ambiguous data. Design a deterministic resumable backfill for approved derived fields only, with tenant checks and stable high-water progress. Separate expansion, verification and enforcement as needed. Keep writers quiescent during incompatible steps. Preserve exclusive locking, read-only planning modes, interruption recovery and exact terminal verification. Rehearse only on isolated synthetic replica sets. Startup must never create or repair collections, indexes or validators. No target inventory claims until measured.

For search, start with indexed normalized name prefix and exact canonical phone or GSTIN via an explicit search mode. Bound input, escape literals and prohibit arbitrary regex. Use stable keyset order by normalized name and ID for browsing and name searches, and ID for exact matches. Disable unsupported sort combinations visibly. Read one extra row for continuation. Bind opaque expiring cursors to tenant, actor, purpose, normalized filter digest, sort, limit and anchor. A signature alone does not conceal names. Keep anchors confidential. Reject cross-scope, changed or tampered cursors. Reset on query changes and refresh after edits. Guarantee stable traversal on an unchanged dataset. Document concurrent list changes without claiming snapshot isolation across pages.

Measure selective and broad prefixes, common names, absent results, both status partitions and late pages with execution plans. Record examined keys/documents, blocking sorts and p95 under an agreed representative workload. FRD NFR-03 proposes list API p95 below one second at 20 concurrent users. Dataset and target acceptance remain open.

## 7. Review outcome

The recommended scope is implementable in the existing modular monolith after D01–D08 and the contract amendments. The [implementation plan](CUSTOMER-MANAGEMENT-IMPLEMENTATION-PLAN.md) carries the screen specifications, test matrix, migration gates and deferred acceptance forward. No customer behavior, tax compliance, database readiness or performance has been certified by this review.

### Revision history

| Date | Prompt | Record |
|---|---|---|
| 22 December 2026 IST | 026 | Initial v0.3.0 baseline analysis and proposed v0.4.0 decisions. Owner review pending. |
| 23 December 2026 IST | 027 | Approved with owner safeguards. The current design supersedes earlier alternatives and review requests. |
