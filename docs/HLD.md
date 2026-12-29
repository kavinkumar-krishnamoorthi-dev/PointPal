# PointPal | High-Level Design v1.5.0
Suppliers and Purchases design over Inventory v1.4.0 and the 6 December 2026 baseline.

## 1. Scope and decisions
FRD v1.0 approved subject to pending validations. India, INR, retail/wholesale, B2B/B2C, GST/non-GST, returns, no negative stock, weighted average. Single owner/outlet initially; tenant-ready. Angular/TypeScript, NestJS/Node, Mongoose/MongoDB Atlas, AWS, GitHub. Modular monolith, REST /api/v1. No mobile, offline, subscriptions, full accounting or statutory filing in MVP. DDD v1.0 is authoritative for storage; FRD for behavior.

## 2. System topology
```mermaid
flowchart TD
 B[Browser] -->|HTTPS| C[CloudFront]
 C -->|Static origin OAC| S[Private S3 frontend]
 C -->|API behavior no cache| A[EC2 TLS reverse proxy]
 A --> N[NestJS modular monolith]
 N --> M[MongoDB Atlas replica set]
 N --> P[Private S3 attachments]
 N --> W[Outbox worker]
 W --> E[SES email]
 W --> P
 N --> L[CloudWatch]
 W --> L
```
Proposed same-origin CloudFront routing for SPA and /api/*; API cache disabled, forward required headers/cookies/query, restrict origin access and validate TLS. SPA route fallback only for frontend, never mask API errors. EC2 reverse proxy with valid origin certificate; restrict inbound to CloudFront origin-facing network plus origin verification; admin via SSM, no public SSH. Atlas TLS and restricted network access; private connectivity subject to tier/budget. Separate private buckets for assets and business files. Signed short-lived URLs only after tenant authorization. CloudFront viewer certificate in us-east-1 if custom domain. AWS Mumbai proposed, Atlas region aligned if available. SES sandbox/domain verification required. No resources provisioned.

## 3. Module boundaries
| Module | Responsibility | Dependencies |
|---|---|---|
| Authentication | Identity, sessions, onboarding | tenants, settings, email outbox |
| Dashboard | Read-only indicators | reports, inventory |
| Customers | Customer master and history | sales read models |
| Suppliers | Supplier master and history | purchase read models |
| Products | Catalog and CSV | tax config, stock read model |
| Sales | Drafts, issue, receipts, credit notes, PDF | customers, products, tax, inventory, numbering, balances |
| Purchases | Drafts, posting, payments, returns | suppliers, products, tax, inventory, balances |
| Inventory | Quantity/value ledger and adjustments | products |
| Expenses | Paid expenses and categories | attachments, tax |
| Reports | Read-only reconciled aggregation | posted source records |
| Settings | Business profile, taxes, templates | auth, attachments |
Shared infrastructure: tenancy, audit, idempotency, transaction coordinator, outbox, decimal arithmetic. Modules expose services, not cross-module repository writes; orchestration passes shared transaction context. Reports may read projections and source records through dedicated query layer.

## 4. Business flows
```mermaid
flowchart LR
 P[Posted purchase] --> I[Inventory ledger]
 P --> AP[Payable]
 I --> S[Issued sale]
 S --> AR[Receivable]
 S --> CN[Credit note]
 P --> PR[Purchase return]
 CN --> I
 PR --> I
 AP --> R[Reports]
 AR --> R
 I --> R
```
Drafts have no stock or balance effect. Posting is atomic; returns linked to original; immutable posted snapshots. Payments separate except proposed immediate walk-in settlement. No negative stock even under concurrency. Weighted average cost stored at issue; integer paise totals and decimal costs per FRD. Dashboard and reports share calculation services. Outbox jobs run after commit; retries do not reissue invoices.

## 5. Security and trust boundaries
JWT short-lived access in memory, rotating HttpOnly Secure refresh cookie, CSRF and origin checks for cookie endpoints; no token in localStorage. Password Argon2id required; email verification and reset token hashes, rate limiting, generic auth errors. Validate the session family, authVersion, current membership and outlet on each protected operation; tenant derived server-side, not from arbitrary request fields. Audit financial mutations; redact credentials and sensitive data from logs. IAM least privilege, Secrets Manager, encryption at rest and TLS. Private attachments with MIME/size checks; no public bucket. Security tests include cross-tenant IDs, session replay, CSRF, upload abuse and CSV injection.

A tenant's administrative status and onboarding status are independent. Verification activates a pending identity and tenant. The verified owner can sign in and complete onboarding while business operations remain gated. The auth module orchestrates signup and onboarding with tenant, outlet and settings services under one MongoDB transaction per operation.

Production serves the SPA and API on the same HTTPS origin. Use Argon2id, in-memory 10-minute access JWTs, and opaque refresh cookies with a 14-day absolute family lifetime. Coordinate refresh across browser tabs and revoke the family on confirmed replay. Verification and reset tokens expire after 24 hours and 15 minutes respectively. Rate-limit resend and password recovery with generic acknowledgements. A leased outbox worker sends email after commit using Mailpit SMTP locally and the planned SES transport on AWS. Store token hashes in auth collections and protect queued delivery secrets with an independent encryption key. Purge encrypted secrets after delivery or expiry.

## 6. Deployment and operations
Dev only: private GitHub monorepo, proposed main/develop/feature branches, protected PR checks (lint, typecheck, unit/integration/e2e, build, dependency scan), with deterministic installs via npm ci. GitHub Actions OIDC scoped to dev deploy role; no permanent keys. Docker backend on EC2, frontend build to S3, invalidate assets as needed. Versioned artifacts and rollback to previous compatible image; migrations run before compatible rollout. Production later with separate AWS environment, Atlas database/credentials and domain. Proposed initial single EC2 instance is not HA; future load balancer and multiple stateless instances after demand. Outbox worker may share instance initially; leases prevent duplicate claims. Structured logs, correlation ID, health/readiness endpoints, alerts for errors/latency/backup/outbox. Proposed RPO 24h/RTO 4h subject to tier and testing. FRD targets p95 list <1s, issue <2s excluding PDF at representative 20 concurrent users; not measured. Restore drill and reconciliation before release.

## 7. Release gates and unresolved items
GST statutory review (composition, cess, reverse charge, HSN, rounding, input credit, e-invoice/e-way bill and credit timing); unsupported transactions blocked. Confirm AWS budget/region, branch policy, opening balances, templates, walk-in settlement, credit allocation, backdating, precision, retention. Local dashboard and competitor research pending. No code, Git push, cloud provisioning or compliance certification. DDD and LLD v1.0 contain technical proposals for review.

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

- 2026-12-09. Documented live Bearer authorization and the current session and ownership checks.

- 2026-12-09. Angular authentication uses same-origin Web Locks, nonsecret durability markers and memory-only JWTs. Unsupported or uncertain recovery fails closed.

- 2026-12-09. Prompt 010 adds owner-scoped onboarding prefill and the four-step wizard. Browser tabs treat completion messages as hints and verify status through the API. The completion transaction remains the authority for cross-collection PIN and onboarding invariants. See the [business onboarding guide](development/BUSINESS-ONBOARDING-GUIDE.md).

### Backend driver security amendment (2026-12-09)

Use the patched driver resolved by Mongoose 9.13.3 and the existing NestJS 11 integration. Validate future Atlas connectivity under the patched driver. See [dependency security](development/DEPENDENCY-SECURITY.md).

- 2026-12-10. Account reads use current owner authorization. Profile writes and authenticated credential replacement reuse transaction-time security fences. The password change response clears the browser cookie, and no session family survives.

## Prompt 012A isolated upgrade (2026-12-12)

The Angular 22 SPA continues to bootstrap with Zone.js and explicit eager change detection. Lazy routes, the same-origin API proxy and server authorization boundaries apply as previously designed. Frontend and backend compilers are installed independently. See the [isolated framework upgrade](development/ANGULAR-UPGRADE-REPORT.md).

## Prompt 012B local integration (2026-12-12)

The original local workspace now runs the reviewed Angular 22 client against the existing NestJS modular monolith. The local API and same-origin development proxy passed readiness checks. See [integration verification](development/ANGULAR-INTEGRATION-REPORT.md).

## 8. Business Settings

**19 December 2026 IST · v1.0 → v1.1 · D01–D17.** Owner approved O01–O12 on 19 December 2026 IST for staged delivery. Preserve the modular monolith, Authentication and personal settings. The local private adapter refines the future S3 design for this module. Browser samples replace planned server PDF previews. See [open design choices](development/BUSINESS-SETTINGS-DESIGN-v0.3.0.md) and [security boundaries](development/BUSINESS-SETTINGS-SECURITY-DESIGN.md). No deployment, additional service or cloud resource.

~~~mermaid
flowchart LR
  subgraph Browser
    Shell[Angular shell] --> Forms[Lazy business settings]
    Forms --> Samples[Local synthetic renderer]
    Forms --> Client[Settings client and in-memory state]
  end
  Client -->|Same origin HTTPS and Bearer| Guard[Global policy and Auth]
  subgraph NestJS
    Guard --> API[Settings controller]
    API --> Commands[Settings application service]
    API --> Queries[Projection and audit queries]
    Commands --> Auth[Current session and password proofs]
    Commands --> Policy[Profile, outlet, fiscal and template rules]
    Commands --> Pay[Payment envelope]
    Commands --> Media[Private media service]
    Media --> Port[Immutable object port]
  end
  Auth --> DB[(MongoDB replica set)]
  Commands -->|Transaction with audit and receipt| DB
  Queries --> DB
  Media -->|Scoped metadata| DB
  Port --> Local[Private filesystem]
  Port -. future .-> S3[Private S3]
  Pay --> Keys[Dedicated configured keys]
~~~

The browser is untrusted. Authorize before projections or multipart processing. HTTP never accepts tenant or user scope. Authentication owns identity, membership, session family, verification and revocation. Settings owns orchestration, aggregate revision and field validation. The database boundary enforces indexes, structural validation and isolated commits. Keep image processing, object transfers and key service calls outside retryable callbacks. A separately bounded decoder handles hostile bytes. A host or key outage affects only dependent operations. Database uncertainty blocks business access. Never serve stale secrets or substitute a public file. See [LLD §10](LLD.md#10-business-settings).

| Responsibility within Settings | Sole owner and consumers |
|---|---|
| Profile and outlet policies | Profile owns legal/trade identity, constitution, site, contacts and address except registration-controlled state. Outlet owns local name, contacts and address. Registration coordinates both state changes. Account reads the legal projection. Dashboard uses an authorized display label only. |
| Registration and rates | Own seller status, GSTIN, state, use guard, categories, intervals and provenance. Customers and suppliers retain independent party identity and place-of-supply inputs. Products reference scoped categories. Expenses, sales and purchases must join the posting guard. |
| Finance and numbering | Finance owns display, tier and price basis only. Numbering owns format. Inventory keeps its valuation, quantity and outlet rules. Sales and credit notes eventually own allocation. Purchases retain supplier references. Returns retain original tax and pricing snapshots. |
| Invoice and payment | Invoice owns layout, titles of presets, optional marks, terms, footer and words. Payment owns both visibility flags, encrypted methods and instructions. Asset service alone changes immutable bindings and clears associated display on removal. No payment transaction is created. |
| Activity and snapshots | Application service appends events through the transaction. Query service reads redacted business history. Future issue captures immutable data. Reports and dashboard read historical document facts without joining mutable branding or decrypting current payment settings. |

~~~mermaid
sequenceDiagram
  participant UI as Owner tab
  participant API as Settings
  participant A as Auth
  participant DB as MongoDB
  UI->>API: Read current settings
  API->>A: Verify current business access
  API->>DB: Scoped snapshot
  API-->>UI: Masked view with versions
  opt Protected intent
    UI->>A: Current password, purpose and revision
    A->>DB: Reauthorize and bind proof hash on family root
    A-->>UI: Short-lived proof
  end
  UI->>API: Command, key, versions and applicable proof
  API->>DB: Begin snapshot and fence current identity
  API->>DB: Resolve receipt, check versions and consume proof for new intent
  alt Allowed and changed
    API->>DB: Update aggregate, dependencies, events and receipt
    DB-->>API: Majority commit
    API-->>UI: Safe receipt
  else Stale or denied
    API->>DB: Abort
    API-->>UI: Safe conflict or denial
  end
  opt Outcome unclear
    UI->>API: Read view with receipt key
    API-->>UI: Confirmed revision or unresolved
  end
~~~

[Migration 006](development/BUSINESS-SETTINGS-MIGRATION-DESIGN.md) precedes writers. Cross-module interfaces are design constraints for future integration. Keep receipt generation separate from document numbering. The renderer, storage and proof policies require owner review. Additional outlets, payments processing, statutory automation, real printing and S3 integration remain deferred.

### Prompt 017 backend boundary · 19 December 2026 IST

SettingsModule reuses AuthModule, the default-deny guards and DatabaseModule. The [Prompt 017 implementation](development/BUSINESS-SETTINGS-PROFILE-SECURITY-IMPLEMENTATION.md) separates the query projection, profile and outlet commands, transactional receipts, audit history and Auth-owned password verification. Independent server keys authenticate receipts and cursors. Missing keys or incomplete database infrastructure prevent Settings access. Authentication remains compatible with 005. No automatic migration, additional service, external storage or Atlas connection is required.

## 9. Customer Management

**Revision 23 December 2026 IST · Prompt 027 · 1.1.1 → 1.2.0-draft.** CM D01–D08 approved. [FRD §10](FRD.md#10-customer-management) defines the behavior. The boundary below extends the existing monolith.

| Boundary | Ownership and trust |
|---|---|
| Angular business shell | Guarded lazy customer feature. Same-origin typed API client, ephemeral form state and safe projected responses. Session changes clear data. Navigation grants no API authority. |
| NestJS CustomersModule | Own customer inputs, identity, matching, lifecycle, access to profile history and active selection. Use the existing guard, live actor and business permissions. Controllers delegate to command and query services. |
| Authentication | Resolve family, current actor, verified user, active tenant, membership, authorized outlet and complete onboarding. Fence writes in the transaction. Customers remain tenant-wide. No outlet or tenant selection from the client. |
| Settings | Supply a minimal read of the current default tier through a module service using the same scoped session. Keep seller, outlet, verification, financial preferences and payment data outside customer commands. |
| MongoDB | Customer master, append-only customer events and scoped receipts commit in one transaction. Use versioned readiness per [007 design](development/CUSTOMER-MANAGEMENT-MIGRATION-DESIGN.md). No boot-time DDL or automatic fallback on drift. |
| Future Sales and Reports | Sales calls active selection and revalidates buyer state at issue. Sales owns immutable party snapshots. Reports and transaction history read authorized posted sources. No bidirectional repository dependency or provisional balance store. |

The directory uses Bearer authority and rejects untrusted supplied Origin. Keep credentials, review proofs, contacts and search terms out of diagnostics and shared caches. Use separate customer receipt, cursor and review key purposes. Feed only projected customer changes to the authorized customer activity view. Personal and Settings history stay isolated. Existing authorization, infrastructure and error boundaries remain in force. No new service, external GST query, media channel or export pipeline is introduced.

[LLD §11](LLD.md#11-customer-management) defines command ordering and failure handling. [DDD §14](DDD.md#14-customer-management) defines storage. The [design register](development/CUSTOMER-MANAGEMENT-DESIGN-v0.4.0.md) covers screens and verification.

## 10. Product Management

**Revision 25 December 2026 IST · Prompt 033 · 1.2.0 → 1.3.0-draft.** [FRD §11](FRD.md#11-product-management) defines the behavior.

| Boundary | Ownership and trust |
|---|---|
| Angular business shell | Lazy product feature using a typed API client and in-memory form state. Clear on session loss. Navigation grants no API authority. |
| ProductsModule | Owns product fields, SKU and barcode checks, lifecycle, activity and CSV import. Uses products:read and products:write. |
| Settings | Supplies registration state, the default price basis and current tax categories through a narrow service in the same transaction. Its fiscal guard serializes tax links with registration changes. Products never write Settings data other than through that guard. |
| MongoDB | Product, activity and receipt commit together. Availability requires exact [migration 008](development/PRODUCT-MANAGEMENT-MIGRATION-DESIGN.md). |
| Future Inventory, Sales and Purchases | Select active products through ProductsModule and keep their own snapshots. Inventory alone owns quantity and value. |

CSV files are untrusted input. Process them in memory within strict limits and never store or log their content. Use separate product keys for receipts, cursors and confirmations. No new service, storage bucket or external lookup is introduced.

## 11. Inventory

**Revision 26 December 2026 IST · Prompt 040 · 1.3.0 → 1.4.0-draft.** [FRD §12](FRD.md#12-inventory) defines the behavior.

| Boundary | Ownership and trust |
|---|---|
| Angular business shell | Lazy inventory feature using a typed API client and in-memory form state. The server calculates every quantity, cost and value. |
| InventoryModule | Alone writes balances, movements and adjustments. Owns costing, dates, reasons and alerts. Uses inventory:read and inventory:adjust. |
| ProductsModule | Supplies active goods and owns the product fence. Reads stock through one narrow read-only function that returns quantity and never cost. That function has no dependency on ProductsModule, so the modules do not form a cycle. |
| Settings | Its fiscal guard serializes stock entries with registration changes and records first financial use. |
| MongoDB | Adjustment, movement, balance, audit event and receipt commit together. Availability requires exact [migration 009](development/INVENTORY-MIGRATION-DESIGN.md). |
| Future Purchases and Sales | Post stock through the same internal service inside their own transaction. They never write stock collections directly. |

Alerts are calculated when read and are not stored, so they cannot drift from stock or from the product's level. Use separate inventory keys for receipts and cursors. No new service, queue or email is introduced.

## 12. Suppliers and Purchases

**Revision 27 December 2026 IST · Prompt 046 · 1.4.0 → 1.5.0-draft.** [FRD §13](FRD.md#13-suppliers-and-purchases) defines the behavior.

| Boundary | Ownership and trust |
|---|---|
| Angular business shell | Lazy supplier and purchase features using typed API clients and in-memory form state. The server calculates every amount, tax, cost and balance. |
| SuppliersModule | Owns supplier records, duplicate review and activity. Reads amounts owed through one narrow read-only function that has no dependency on PurchasesModule, so the modules do not form a cycle. |
| PurchasesModule | Alone writes purchases, supplier payments and purchase balances. Owns drafts, review, posting, payments and cancellation. |
| Document calculation | Pure functions for line amounts, discount sharing, GST split and round-off. Sales will reuse them. They read no database and no settings. |
| InventoryModule | Alone writes stock. Its posting service accepts several lines with exact values inside the purchase transaction. |
| Settings | Its fiscal guard serializes drafts and postings with registration changes and records first financial use. |
| MongoDB | A posting, payment, reversal or cancellation commits with its balance, stock, audit event and receipt. Availability requires exact [migration 010](development/PURCHASES-MIGRATION-DESIGN.md). |

Overdue is calculated when read and is not stored. Use separate purchase keys for receipts, cursors and supplier review. No new service, queue, email, file storage or payment gateway is introduced.
