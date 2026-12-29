# PointPal — v0.7.0 Suppliers and Purchases

PointPal provides owner authentication, onboarding, Business Settings, Customer Management, Product Management, Inventory, Suppliers and Purchases for Indian retail and wholesale businesses. The [v0.7.0 development pre-release](docs/releases/v0.7.0.md) builds on [v0.6.0 Inventory](docs/releases/v0.6.0.md), [v0.5.0 Product Management](docs/releases/v0.5.0.md), [v0.4.0 Customer Management](docs/releases/v0.4.0.md), [v0.3.0 Business Settings](docs/releases/v0.3.0.md) and [v0.2.0 authentication and account management](docs/releases/v0.2.0.md). See [validation](docs/development/PURCHASES-INTEGRATION-VALIDATION.md), [owner acceptance](docs/development/PURCHASES-INTEGRATION-VALIDATION.md#owner-acceptance) and [release limitations](docs/development/PURCHASES-RELEASE-READINESS.md). Use synthetic data only.

Open **Settings** with a verified, onboarded owner to manage the business profile, logo, outlet, registration, tax history, financial defaults, numbering, invoice preferences, signature, payment instructions and business activity. The synthetic preview supports A4 and 80 mm. Invoice posting and physical printing are deferred. The application [version](VERSION) is distinct from the [OpenAPI contract](docs/openapi.yaml) version 1.5.0.

Open **Customers** to add, find, edit, archive and restore customers, review possible duplicates and see customer activity.

Open **Products** to add, find, edit, archive and restore goods and services, and see product activity. CSV import is not available yet.

Open **Inventory** to record opening stock, add or remove stock, and see stock value, history and low-stock alerts. The first stock entry permanently locks GST registration for that business. Sales do not change stock yet.

Open **Purchases** to enter supplier bills, review and post them, record or reverse payments, and cancel a bill. Posting adds stock and the amount you owe. The first posted bill also permanently locks GST registration. A supplier's **Transactions** page lists its bills and payments. Do not use these bills for tax filing until the specialist review is complete.

### Business Settings prerequisites

The original database setup below covers the foundation through 005. Business Settings requires completed **006-business-settings-expand**. Use the [isolated migration procedure](docs/development/BUSINESS-SETTINGS-DATABASE-IMPLEMENTATION.md) and [test environment instructions](docs/development/BUSINESS-SETTINGS-INTEGRATION-VALIDATION.md#execution-record). The empty Sandbox initializer cannot apply this upgrade. Migrations 006 and 007 were applied to the Atlas Sandbox on 25 December 2026.

Use independent Settings receipt and cursor keys, a separate payment keyring and [private image storage](docs/development/BUSINESS-SETTINGS-MEDIA-IMPLEMENTATION.md) for the corresponding functions. See [security design](docs/development/BUSINESS-SETTINGS-SECURITY-DESIGN.md) and the commented Settings entries in `backend/.env.example`. Onboarding rejects payment details. Configure those through Payment Settings after onboarding.

### Customer Management prerequisites

Customer operations require completed **007-customer-management-expand** and the four independent CUSTOMER_ settings in `backend/.env.example`. The 007 runner accepts isolated local test databases and, with separate owner approval, the pinned Atlas Sandbox. See the [upgrade runbook](docs/development/ATLAS-UPGRADE-006-007-RUNBOOK.md) and [backend guide](docs/development/CUSTOMER-MANAGEMENT-BACKEND-IMPLEMENTATION.md#configuration-and-database-safety). The owner approved both upgrades for the Atlas Sandbox, applied on 25 December 2026.

### Product Management prerequisites

Product operations require completed **008-product-management-expand** and the four independent PRODUCT_ settings in `backend/.env.example`. The 008 runner accepts isolated local test databases and, with owner approval, the pinned Atlas Sandbox, where it was [applied on 25 December 2026](docs/development/ATLAS-UPGRADE-008-RECORD.md). On 006 or 007, or without the keys, product operations return HTTP 503 and other modules keep working. See the [backend guide](docs/development/PRODUCT-MANAGEMENT-BACKEND-IMPLEMENTATION.md).

### Inventory prerequisites

Inventory operations require completed **009-inventory-expand** and the three independent INVENTORY_ settings in `backend/.env.example`. The 009 runner accepts isolated local test databases and, with owner approval, the pinned Atlas Sandbox, where it was [applied on 27 December 2026](docs/development/ATLAS-UPGRADE-009-RUNBOOK.md). On 008, or without the keys, inventory operations return HTTP 503 and other modules keep working. See the [backend guide](docs/development/INVENTORY-BACKEND-IMPLEMENTATION.md).

### Supplier and purchase prerequisites

Supplier and purchase operations require completed **010-purchases-expand** and the four independent PURCHASES_ settings in `backend/.env.example`. The 010 runner accepts isolated local test databases and, with owner approval, the pinned Atlas Sandbox, where it was [applied on 29 December 2026](docs/development/ATLAS-UPGRADE-010-RUNBOOK.md). On 009, or without the keys, supplier and purchase operations return HTTP 503 and other modules keep working. See the [supplier guide](docs/development/SUPPLIERS-IMPLEMENTATION.md) and [purchase backend guide](docs/development/PURCHASES-BACKEND-IMPLEMENTATION.md).

## Windows setup (PowerShell)

Use Node 22.12+ (22.x), npm, Docker Desktop and Git. Run from the repository root.

```powershell
docker compose up -d mongo mailpit
Set-Location backend
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
npm.cmd ci
```

Generate two independent 32-byte keys. Run the following command twice locally and put the two results in the ignored `.env` file as `JWT_SIGNING_KEY` and `OUTBOX_ENCRYPTION_KEY`. Keep both keys out of logs and version control. For an existing `.env`, add missing settings from `.env.example` without replacing values. Use `LOCAL_INSECURE=true` only for explicit loopback HTTP and Mailpit development.

```powershell
node -p "require('node:crypto').randomBytes(32).toString('hex')"
npm.cmd run migration:status
npm.cmd run migration:dry-run
npm.cmd run migration:apply
npm.cmd start
```

Wait for the replica-set primary before running the migration. Run migration commands with PointPal database writers stopped and inspect the dry-run report first. The migration CLI accepts only a loopback `rs0` URI for `pointpal_dev` in development. It reports invalid existing records or mismatched indexes/validators and preserves them for review. It creates missing collections and indexes covered by the migration and tracks application in `_pointpalMigrations`. The legacy `npm.cmd run indexes` initializes the remaining foundation indexes when needed.

In another terminal, start Angular.

```powershell
Set-Location frontend
npm.cmd ci
npm.cmd start
```

| Service | Local endpoint |
|---|---|
| Angular | http://localhost:4200 |
| API liveness | http://localhost:3000/api/v1/health |
| Database readiness | http://localhost:3000/api/v1/health/ready |
| Read-only API docs | http://localhost:3000/api/docs |
| Mailpit UI | http://localhost:8025 |
| Mailpit SMTP | 127.0.0.1:1025 |

Run the following from `backend`. The integration suite uses `pointpal_test` on local `rs0` and sends synthetic email to Mailpit. It leaves the dedicated test database intact for inspection.

```powershell
npm.cmd run typecheck
npm.cmd run test:unit
npm.cmd run test:integration
npm.cmd run openapi:validate
npm.cmd run mail:smoke
```

If PowerShell blocks `npm.ps1`, use `npm.cmd`. If readiness returns 503, check that MongoDB is a writable replica-set primary and that the URI points to the intended local database. Restart the API if the database was unavailable when the initial connection attempt expired. For SMTP failures, check that Mailpit listens on port 1025 and that the browser origin matches the Angular origin in the configuration. The smoke command prints a synthetic subject for lookup in Mailpit. There is no email test endpoint.

Local MongoDB is unauthenticated and loopback-only. Keep it private and use synthetic data. Atlas and deployment remain pending.

## Signup and onboarding

`POST /api/v1/auth/signup` accepts business name, owner name, email, password and explicit terms acceptance. It creates a pending account, incomplete tenant and a queued verification job. A valid duplicate submission receives the same HTTP 200 acknowledgement without changing the account or queue. The worker sends verification email after signup commits. Apply migration 002 before using verification and resend in local development. The migration commands above show the status of migrations 001 through 004.

Signup has no browser credentials and sets `Cache-Control: no-store`. It rejects a foreign browser Origin when sent. The local limit is five attempts per connection IP per hour. Forwarded headers do not affect the key. Configure an explicit trusted reverse proxy policy before deployment.

Configure the worker with `EMAIL_WORKER_ENABLED`, `EMAIL_WORKER_POLL_SECONDS`, `EMAIL_WORKER_BATCH_SIZE`, `EMAIL_WORKER_MAX_ATTEMPTS`, `EMAIL_WORKER_LEASE_SECONDS`, `EMAIL_WORKER_SMTP_TIMEOUT_SECONDS`, and `EMAIL_WORKER_RETRY_SECONDS`. Defaults are a five-second poll, up to 10 jobs per poll, one send at a time, five attempts, a 120-second lease, a 30-second SMTP deadline, and retry delays of 1, 5, 15 and 60 minutes. Keep the SMTP deadline shorter than the lease. Native Mailpit is acceptable when Docker is unavailable.

The worker delivers at least once. SMTP acceptance does not prove that a recipient received or opened a message. An in-flight or retried email can arrive after cancellation, but its superseded token cannot activate the account. The worker stores only sanitized outcomes and strips encrypted secrets when jobs end. Resend applies process-local account and connection-IP limits, with a MongoDB-enforced cooldown on eligible replacements.

The email link points to `/verify-email` with a token fragment. The backend consumes it only via POST to `/api/v1/auth/verify-email`. The Angular page and its fragment capture and cleanup are deferred to Prompt 009. For backend smoke testing use the synthetic Mailpit tests in `pointpal_test_email`. The test worker uses manual polls with the timer disabled.

The onboarding status and completion routes require a live Bearer session, the current owner membership and the scoped outlet. Incomplete owners can complete onboarding. The separate business permission gate requires onboarding completion. No production business CRUD endpoints are exposed.

## Login and session lifecycle

Apply migrations 002 and 003 before using the session routes. `POST /api/v1/auth/login`, `/refresh` and `/logout` require the configured browser Origin and `X-PointPal-CSRF: 1`. Login and refresh return a 600-second access JWT and the current onboarding status. The refresh credential is a host-only HttpOnly SameSite=Lax cookie scoped to `/api/v1/auth` and marked Secure outside explicit local development. Refresh and logout read credentials from the cookie.

Each login starts an independent 14-day absolute refresh family. Rotation replaces the opaque credential and keeps its original expiry and stable JWT session ID. Reuse of a predecessor revokes its family. A simultaneous duplicate refresh or a retry after losing the rotated cookie can therefore require sign-in. Logout revokes only the presented family, without requiring a current access JWT. A recognized, unexpired cookie from a revoked family can be submitted again to clear the browser cookie.

Default process-local limits are 30 login attempts per connection IP per 15 minutes, five failed login attempts per normalized account per 15 minutes, 60 refresh requests per family per minute and 120 refresh requests per connection IP per minute. A successful login clears the account failure count. Login counters do not share state across API processes. Protected-route authorization is in place. Prompt 009 owns browser single-flight and cross-tab refresh.

## Password recovery

Apply migration 004 before using `POST /api/v1/auth/forgot-password` and `POST /api/v1/auth/reset-password`. Forgot-password returns a generic acknowledgement. Verified active owners of active tenants can recover while onboarding is incomplete. A 15-minute, single-use token is bound to the current credential version. Replacements invalidate old reset links without changing the password.

The worker dispatches verification, reset, and reset-confirmation mail. Reset links use the configured frontend origin and a URL fragment. The password change, token consumption, authVersion increment, global session revocation, confirmation job and audit event commit together. The confirmation carries no reset link. Prompt 009 owns browser fragment capture and cleanup. The protected-route guard invalidates sessions after reset.

The default limits are three forgot requests per normalized address per hour, ten per connection IP per hour and ten reset submissions per connection IP per 15 minutes. MongoDB enforces a 60-second replacement cooldown on eligible requests. Address and IP counters are process-local. Use shared, expiring counters with consistent trusted-proxy and key-normalization policies before horizontal production deployment.

## Authorization for new modules

Use the [authorization guide](docs/development/AUTHORIZATION-GUIDE.md) for route policies, scoped repositories and transaction-time authorization.

## Angular authentication

Run the current NestJS build with the documented loopback configuration and Mailpit, then start Angular from `frontend`. Navigate to `http://localhost:4200/auth/login` or `/auth/signup`. The frontend restores eligible sessions under a same-origin lock, keeps JWTs in memory, and routes incomplete owners to the protected onboarding status page. Backend verification and recovery links resolve through the existing short aliases.

For unit and browser commands, runtime requirements, test database safeguards and troubleshooting, see the [frontend authentication guide](docs/development/FRONTEND-AUTH-GUIDE.md). The unit and browser suites use synthetic or mocked credentials. The browser suite uses an isolated backend and Mailpit. Public release requires approved legal terms and versioned terms acceptance.

## GitHub
GitHub Actions uses `npm ci`, builds and type-checks both projects, validates OpenAPI, and runs backend unit and integration tests against isolated Compose services. See [AGENTS.md](AGENTS.md) for Git conventions and approval boundaries.

## Validation and limits
Authentication infrastructure supplies validated configuration, cryptographic helpers, auth collection migration, transport protections, SMTP and encrypted email persistence. The Angular authentication screens and four-step onboarding wizard are available. Business services and AWS deployment remain planned. [Authentication implementation tracker](docs/development/AUTH-IMPLEMENTATION.md)

## Revision history

- 2026-12-08. Documented the approved authentication and onboarding design, tracked implementation status, and updated local install instructions.

- 2026-12-08. Added authentication infrastructure setup, local migration, Mailpit and validation commands.

- 2026-12-08. Documented signup, generic duplicate responses and the onboarding authorization gate.

- 2026-12-08. Added verification, resend, worker configuration and delivery guarantees.

- 2026-12-08. Added login, refresh, logout and the session-family policy.

- 2026-12-09. Added password recovery setup, notification and throttling documentation.

- 2026-12-09. Documented protected onboarding, business gating and scoped repositories.

- 2026-12-09. Added Angular authentication, browser coordination and isolated frontend verification.

### Business onboarding

A verified owner can confirm business details, GST status, default outlet and invoice settings at /onboarding. Both addresses need six-digit PINs. Check migration 005 with the existing migration status and dry-run commands before applying it. Review the [business onboarding guide](docs/development/BUSINESS-ONBOARDING-GUIDE.md) for compatibility, browser verification and dependency advisories.

## Backend dependency security

The backend uses Mongoose 9.13.3, MongoDB Node.js driver 7.9.1 and the existing NestJS 11 Mongoose adapter. Use npm ci to reproduce the audited dependency tree. See the [dependency security guide](docs/development/DEPENDENCY-SECURITY.md).

Account Settings is available at /settings/account after business onboarding. See the [account settings guide](docs/development/ACCOUNT-SETTINGS-GUIDE.md) for profile, password change and personal activity.

## Release hardening

Review the [release gates](docs/development/RELEASE-READINESS.md) and [security findings](docs/development/SECURITY-TEST-REPORT.md) before preparing a release. See [browser compatibility](docs/development/BROWSER-COMPATIBILITY.md) for engine-specific runs and the [performance report](docs/development/PERFORMANCE-REPORT.md) for the opt-in guarded benchmark.

## Prompt 012A isolated upgrade (2026-12-12)

Use Node 22.23.5 and run `npm ci` in each package. In the isolated upgrade, the frontend uses Angular 22.3.3, CLI/build 22.3.1 and TypeScript 6.0.3. The backend retains its separate TypeScript 5.8.3 installation. Install all supported browser binaries with `npx --no-install playwright install chromium firefox webkit` from `frontend/`. See the [upgrade report](docs/development/ANGULAR-UPGRADE-REPORT.md) for the tested checkpoints and integration procedure.

## Prompt 012B local integration (2026-12-12)

The original `feature/authentication` workspace now uses the Angular 22 dependencies verified in the [local integration report](docs/development/ANGULAR-INTEGRATION-REPORT.md). With the standard services running, open [PointPal locally](http://localhost:4200/auth/login).

## Atlas Sandbox initialization for v0.2.0

Use this workflow separately from the local setup. The local migration and index commands intentionally reject Atlas. From `backend/`, use `NODE_ENV=development`, an ignored `.env` and the approved Sandbox SRV host with an explicit `/pointpal_sandbox` path. Use `pointpal_sandbox_user` in `MONGODB_URI` and the temporary `pointpal-migration-user` in `ATLAS_MIGRATION_URI` for this command session only. Both usernames are checked exactly. Do not use administrator credentials. Never pass secrets on the command line.

```powershell
npm.cmd run atlas -- --atlas-sandbox status
npm.cmd run atlas -- --atlas-sandbox preflight
npm.cmd run atlas -- --atlas-sandbox dry-run
```

Keep application writers stopped. Review the [initialization gates and recovery procedure](docs/development/ATLAS-INITIALIZATION-REPORT.md). Only after approval, role and cluster checks, successful regression tests and a matching plan, run the single mutating command followed by both read-only checks.

```powershell
npm.cmd run atlas -- --atlas-sandbox apply --confirm=pointpal_sandbox
npm.cmd run atlas -- --atlas-sandbox verify
npm.cmd run atlas -- --atlas-sandbox dry-run
```

Require zero remaining operations and remove temporary access before startup. These commands are for the empty Sandbox foundation. They refuse business data. Normal application startup never invokes them. The [preflight record](docs/development/ATLAS-SANDBOX-PREFLIGHT.md) contains rollback instructions.
