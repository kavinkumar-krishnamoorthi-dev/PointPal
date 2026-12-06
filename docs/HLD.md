# PointPal | High-Level Design v1.0
6 December 2026 — proposed technical baseline; supersedes HLD v0.2.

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
JWT short-lived access in memory, rotating HttpOnly Secure refresh cookie, CSRF and origin checks for cookie endpoints; no token in localStorage. Password Argon2id proposed; email verification and reset token hashes, rate limiting, generic auth errors. Validate membership and outlet on each protected operation; tenant derived server-side, not from arbitrary request fields. Audit financial mutations; redact credentials and sensitive data from logs. IAM least privilege, Secrets Manager, encryption at rest and TLS. Private attachments with MIME/size checks; no public bucket. Security tests include cross-tenant IDs, session replay, CSRF, upload abuse and CSV injection.

## 6. Deployment and operations
Dev only: private GitHub monorepo, proposed main/develop/feature branches, protected PR checks (lint, typecheck, unit/integration/e2e, build, dependency scan). GitHub Actions OIDC scoped to dev deploy role; no permanent keys. Docker backend on EC2, frontend build to S3, invalidate assets as needed. Versioned artifacts and rollback to previous compatible image; migrations run before compatible rollout. Production later with separate AWS environment, Atlas database/credentials and domain. Proposed initial single EC2 instance is not HA; future load balancer and multiple stateless instances after demand. Outbox worker may share instance initially; leases prevent duplicate claims. Structured logs, correlation ID, health/readiness endpoints, alerts for errors/latency/backup/outbox. Proposed RPO 24h/RTO 4h subject to tier and testing. FRD targets p95 list <1s, issue <2s excluding PDF at representative 20 concurrent users; not measured. Restore drill and reconciliation before release.

## 7. Release gates and unresolved items
GST statutory review (composition, cess, reverse charge, HSN, rounding, input credit, e-invoice/e-way bill and credit timing); unsupported transactions blocked. Confirm AWS budget/region, branch policy, opening balances, templates, walk-in settlement, credit allocation, backdating, precision, retention. Local dashboard and competitor research pending. No code, Git push, cloud provisioning or compliance certification. DDD and LLD v1.0 contain technical proposals for review.
