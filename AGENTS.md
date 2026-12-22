# PointPal development instructions

## Product and repository

PointPal is an India-focused SaaS for retail and wholesale billing and inventory. The MVP serves B2B and B2C customers, supports GST and non-GST businesses, and starts with one owner and one outlet per tenant. Scope includes customers, suppliers, catalog, sales, purchases, payments, returns, inventory, expenses, reports and settings.

- `frontend/` contains the Angular and TypeScript SPA.
- `backend/` contains the NestJS and TypeScript modular monolith. Persistence uses Mongoose and MongoDB replica sets, with Atlas planned for AWS environments.
- `docs/` contains the requirements, designs, OpenAPI contract and development trackers.
- `docker-compose.yml` defines local infrastructure. Use Mailpit locally for email testing. AWS delivery uses the approved deployment design.
- `.github/workflows/` contains GitHub Actions. Use Node 22 and `npm ci` in CI for projects with tracked lockfiles.

## Milestone workflow

Use this repository, including existing uncommitted work, as the primary source of truth. The owner's current request defines the task boundary. Use the relevant module plan for scope and acceptance criteria, the tracker for progress and dated validation records for evidence. A planned stage or past approval does not authorize starting another milestone.

1. Read the approved scope, exclusions, dependencies and acceptance criteria for the requested milestone. Identify the applicable requirement IDs and dated decisions.
2. Inspect the current branch, working tree, relevant implementation, tests and documentation. Preserve existing uncommitted changes and distinguish them from your own work.
3. Share a concise plan covering the intended changes, affected boundaries and checks. Proceed directly within approved scope.
4. Implement only the requested functionality. Reuse established patterns and prioritize business correctness, maintainability, usability and accessibility.
5. Write and run relevant automated tests. Start with focused cases, then cover affected regressions and required milestone checks. Use isolated local synthetic fixtures.
6. Investigate failures, correct defects and rerun affected checks. Preserve assertions and timeouts. Report any unresolved failure or blocked check and its impact.
7. Update the relevant documentation, implementation tracker and any affected API contract or traceability entries. Preserve historical results and approved amendments.
8. Record commands, test counts, build results, failures, reruns, limitations and material decisions in the relevant repository records. Separate fresh results from prior evidence and count repeat runs separately. Review the final diff, including new files, for scope, whitespace and sensitive data.
9. Report the outcome and stop. Recommend the next milestone when appropriate and wait for the owner's instruction before starting it.

### Decisions and scope

Make routine technical decisions independently within the approved architecture. Seek owner approval for material business-rule or architectural changes, security exceptions, external database mutations, repository publication and deployment. Keep existing explicit approval and safety requirements in force. Never stage, commit, push, merge, force-push, publish, deploy or access Atlas, including read-only access, without explicit owner approval for that action.

Focus on development and verification. Investigate infrastructure, revisit backups or monitor machine resources only when an actual blocker requires it or the owner requests that work. Keep operational checklists specific to their approved task. Preserve required safety checks for any authorized operation.

### Repository references and reporting

- Follow the [FRD](docs/FRD.md), [HLD](docs/HLD.md), [LLD](docs/LLD.md), [DDD](docs/DDD.md), [OpenAPI contract](docs/openapi.yaml) and [API traceability](docs/API-traceability.md) according to their responsibilities below.
- For existing modules, consult the [Authentication tracker](docs/development/AUTH-IMPLEMENTATION.md) or the [Business Settings plan](docs/development/BUSINESS-SETTINGS-IMPLEMENTATION-PLAN.md) and [tracker](docs/development/BUSINESS-SETTINGS-IMPLEMENTATION.md). Use the applicable module guides and [validation record](docs/VALIDATION.md).
- Keep the completion report concise. Include milestone status, functionality completed, test and build results, defects corrected, material decisions, remaining blockers or limitations, documentation links and the recommended next milestone. Identify skipped or inapplicable checks. Keep detailed technical evidence in the repository.

## Documentation and implementation

The FRD governs behavior, HLD governs architecture and trust boundaries, LLD governs implementation design, and DDD governs persistence. OpenAPI governs the wire contract and API traceability maps operations to requirements. The README and trackers describe setup, status and planned work. Treat approved requirements and dated amendments as authoritative. Report conflicts with exact document references and obtain a decision before implementing the affected rule. Record approved deviations and their rationale in the relevant revision history, contract and tracker.

- Use Angular standalone components, lazy feature routes and reactive forms. Keep HTTP and session logic in core services. Provide accessible controls, field errors and recoverable states. Route guards support navigation. The API enforces access.
- Keep NestJS controllers thin. Validate allowlisted DTOs, put orchestration in application services and isolate persistence in repositories. Use module service boundaries and pass the transaction session across writes.
- Define strict schemas and versioned MongoDB validators and indexes. Use explicit migrations, verify existing data and index compatibility, and test forward migration and safe retries. Use expand/migrate/contract for incompatible changes. Never execute destructive database commands without explicit approval.
- Derive tenant, outlet and actor from authenticated context. Check current membership and scope every business read and write, including lookups, aggregations, exports and attachments. Require a verified identity and completed onboarding for business operations. Reject client-controlled scope.

## Authorization and tenant isolation

Apply the [authorization guide](docs/development/AUTHORIZATION-GUIDE.md) to every business module. Explicitly classify alternate credential routes and require an account or business permission policy on Bearer routes. Use the current guard-provided context and never derive tenant, outlet, role or identity from client input. All business policies require completed onboarding.

Use tenant or outlet repository scopes according to the DDD. Declare allowed fields and validate related records inside the same scoped transaction. Scope both sides of joins, and authorize attachment metadata before accessing private objects. Sensitive mutations must revalidate current authorization and serialize with relevant security changes. Cover cross-tenant, cross-outlet, logout, reset and revocation cases with real guarded requests in isolated tests.

## Identity and security

Follow the [frontend authentication guide](docs/development/FRONTEND-AUTH-GUIDE.md) for browser session coordination, credential boundaries and isolated UI testing. Keep browser artifacts free of credentials and personal data. Preserve the same-origin cookie lock across new session operations.

- Signup atomically creates the pending user and tenant, owner membership, outlet, settings, token hash and verification outbox event. Track onboarding separately from tenant activation. Keep unknown business fields absent. A verified owner completes onboarding before accessing business operations.
- Use Argon2id for passwords and the proposed 12–128 character policy for new passwords. Angular checks password confirmation. Issue 10-minute access JWTs in memory and opaque refresh cookies backed by hashes. Rotate within a 14-day absolute family lifetime, coordinate refresh across requests and tabs, and revoke on replay. Enforce current session, membership and auth version.
- Use a host-only HttpOnly refresh cookie with SameSite=Lax, Secure over HTTPS, and the documented auth path. Enforce the trusted Origin and CSRF contract. Rate-limit auth routes and use generic credential and recovery responses. Check expiry when consuming single-use tokens. Verification expires after 24 hours and reset after 15 minutes.
- Protect email outbox delivery secrets with authenticated encryption and a separate key. Scrub encrypted link secrets after delivery or expiry. Redact sensitive data from logs, errors and audit records. Use TLS, private attachments, least privilege and managed secrets.
- Never use production data or credentials for local development. Never commit .env files, tokens, passwords, database dumps or other secrets.

## Billing, stock and API

- Store totals as BSON Int64 integer paise and serialize them as decimal strings. Use exact decimal arithmetic for quantities, rates, costs and stock values. Follow the DDD scales and approved rounding policy. Keep JavaScript floating-point arithmetic out of financial calculations.
- Use perpetual moving weighted-average inventory costing. Block negative stock including during concurrent posting and reversals. Sales returns restock eligible goods at original issue cost. Purchase returns remove stock at current weighted cost and record valuation differences separately.
- Atomically post documents, stock movements, balances, numbering, idempotency and audit records as applicable. Drafts have no posting effects. Preserve posted snapshots and use linked adjustments or reversals. Keep network calls outside transactions and dispatch committed outbox events with retry protection.
- Distinguish GST, exempt, nil-rated and non-GST treatment. Non-GST businesses cannot charge GST. Use registration, place of supply and effective rates per FRD. Keep unsupported GST scenarios gated and obtain specialist approval for statutory treatment and rounding before release.
- Use `/api/v1`, documented request and response shapes, explicit HTTP statuses, correlation IDs and the shared error envelope. Use optimistic versions and idempotency keys where specified. Update OpenAPI and traceability with contract changes.

## Verification and Git

- Test domain rules and DTOs, use a real isolated replica set for transaction, migration and concurrency tests, and cover user workflows in browser tests. Include cross-tenant access, auth replay, CSRF, token lifecycle and email through Mailpit. Validate OpenAPI and run applicable lint, type checks, tests and builds before declaring implementation complete.
- Use short-lived `feature/*` or `fix/*` branches targeting `develop`, with `main` protected for releases, subject to the approved branch policy. Keep commits focused and use an imperative subject. Never push, merge or force-push Git branches without explicit approval.
- Work is done when approved acceptance criteria pass, documentation and traceability agree, required checks have run, and the diff matches scope. Report any failed or unrun checks, blockers, and decisions still needed, with evidence and the remaining impact.

Follow the [business onboarding guide](docs/development/BUSINESS-ONBOARDING-GUIDE.md) for completion-only PIN checks, scoped prefill, conflict handling and migration preflight. Keep business form data in memory.

Follow the [account settings guide](docs/development/ACCOUNT-SETTINGS-GUIDE.md) for account mutations, cookie coordination and personal audit projections.

For release verification, use the [release readiness record](docs/development/RELEASE-READINESS.md), document unresolved findings, and keep benchmarks and recovery exercises in guarded synthetic databases.

## Prompt 012A isolated upgrade (2026-12-12)

Preserve explicit zone-based change detection and the same-origin Web Lock through each asynchronous cookie operation. For frontend dependency updates, verify strict TypeScript application, browser-test and Jasmine configurations, the Karma suite, all three Playwright engines, and both npm audit modes. Compare the complete installed graph and lockfile with the advisory range. See the [Angular upgrade report](docs/development/ANGULAR-UPGRADE-REPORT.md).

## Prompt 012B local integration (2026-12-12)

Use the integrated frontend lockfile with Node 22.23.5. Assess the npm distribution bundled with a developer or CI Node installation separately from project audits. See the [integration and recovery record](docs/development/ANGULAR-INTEGRATION-REPORT.md).

## Proposed v0.2.0 release

For this milestone, record owner UAT and risk decisions before committing. A feature-branch push can trigger the hosted install. Verify CI tooling acceptance before pushing. See the [release preparation record](docs/development/GITHUB-RELEASE-PREPARATION.md).

## Atlas Sandbox initialization (2026-12-14)

Use the [guarded Sandbox runner](docs/development/ATLAS-INITIALIZATION-REPORT.md) for the approved empty foundation only. Never extend local database allowlists to Atlas. Keep the independently pinned host, identities, TLS, role checks and explicit confirmation. Keep writers stopped. Only the runner loads `ATLAS_MIGRATION_URI`. Remove the temporary identity and secret after verification, before application startup. Never use Atlas in automated tests.

The owner deferred server-side validators for 19 collections to their business modules. Before enabling any such writes, implement a versioned strict/error validator, check existing data and indexes, and test rejection, forward migration and safe retry. See the [collection matrix](docs/development/ATLAS-SANDBOX-PREFLIGHT.md).
