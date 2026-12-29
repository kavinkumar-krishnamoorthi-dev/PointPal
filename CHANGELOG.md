# PointPal changelog

## v0.7.0 — Suppliers and Purchases · development pre-release

- Added suppliers with GST registration details, duplicate review, archive and restore.
- Added purchase bills with drafts, printed GST rates, discounts, freight and round-off. A server-calculated review comes before posting.
- Posting a bill adds stock at exact weighted average cost and the amount owed. A wrong bill is cancelled as a whole, with a reason.
- Added full and part payments, payment reversals, owed and overdue lists, and supplier transactions.
- Added 24 supplier and purchase API operations in OpenAPI 1.5.0. Purchase returns, supplier refunds and sales remain deferred.
- Validated incremental migration 010 locally, then applied it to the Atlas Sandbox.
- See [release notes](docs/releases/v0.7.0.md) and [known limitations](docs/development/PURCHASES-RELEASE-READINESS.md).

## v0.6.0 — Inventory · development pre-release

- Added opening stock, stock additions and removals with reasons, exact weighted average cost, stock value, history and low-stock alerts. Stock cannot go below zero.
- Added a server-calculated review before saving, optimistic versions, save recovery, and a confirmation before the first entry locks GST registration.
- Added stock quantity to product screens. Products with stock cannot be archived.
- Added seven inventory API operations in OpenAPI 1.4.0. Purchases, sales, returns and CSV import remain deferred.
- Validated incremental migration 009 locally, then applied it to the Atlas Sandbox.
- See [release notes](docs/releases/v0.6.0.md) and [known limitations](docs/development/INVENTORY-RELEASE-READINESS.md).

## v0.5.0 — Product Management · development pre-release

- Added a tenant-scoped catalog of goods and services with unique SKUs, exact prices, wholesale inheritance, categories, barcodes, tax categories and HSN/SAC codes.
- Added search, filters, barcode review with bound confirmations, optimistic versions, save recovery, archive and restore, and private product activity.
- Added ten product API operations in OpenAPI 1.3.0. CSV import, stock and invoicing remain deferred.
- Moved customer screens onto shared record components without changing their behavior.
- Validated incremental migration 008 locally, then applied it to the Atlas Sandbox.
- See [release notes](docs/releases/v0.5.0.md) and [known limitations](docs/development/PRODUCT-MANAGEMENT-RELEASE-READINESS.md).

## v0.4.0 — Customer Management · development pre-release

- Added a tenant-scoped customer directory with GST and unregistered customers, independent addresses, price tier inheritance and credit days.
- Added name, phone and GSTIN search, duplicate review with bound confirmations, optimistic versions, save recovery, archive and restore, and private customer activity.
- Added ten customer API operations in OpenAPI 1.2.0. Financial history, balances and exports remain deferred.
- Validated incremental migration 007 on isolated local data. Atlas application is deferred.
- See [release notes](docs/releases/v0.4.0.md) and [known limitations](docs/development/CUSTOMER-MANAGEMENT-RELEASE-READINESS.md).

## v0.3.0 — Business Settings · development pre-release

- Added the owner Business Profile and single-outlet editors, verified GST registration changes, effective tax rate history, financial preferences and guarded invoice and credit note formats.
- Added private logos and signatures, invoice preferences, A4 and 80 mm synthetic previews, encrypted bank and UPI settings, payment visibility and scoped activity history.
- Added purpose-bound password checks, optimistic versions, mutation receipts and conflict recovery. Onboarding now rejects plaintext payment details.
- Validated incremental migration 006 on isolated local data. Atlas application is deferred. The 58 mm trial remains disabled.
- See [release notes](docs/releases/v0.3.0.md) and [known limitations](docs/development/BUSINESS-SETTINGS-RELEASE-READINESS.md).

## v0.2.0 — authentication development milestone · merged 18 December 2026 IST

- Added owner signup, email verification and resend, sign-in, refresh rotation, logout and password recovery.
- Added tenant-scoped business onboarding, account profiles, password changes, all-device revocation and personal activity history.
- Upgraded the Angular client to 22.3.3 and the MongoDB driver to 7.9.1. The frontend dependency graph now contains zero copies of the affected tar package.
- Added redacted diagnostics for recovery, refresh and authentication email polling failures.
- Completed authentication owner UAT on 16 December 2026 with 19/19 passes. Closed PP-AUTH-001, PP-AUTH-002 and the active PP-INFRA-001 incident.
- Verified separate regular GST wholesale and non-GST retail businesses in Atlas on 17 December 2026. The successful retest resolved the earlier persistence discrepancy. Final owner UAT remains 19/19.

- Added initial MongoDB connection retries, outbox availability checks and sanitized diagnostics for HTTP 5xx errors. Documented HTTP 503 for temporary database unavailability.
- Added a pre-install Node, npm, bundled tar and lockfile check to candidate CI. Replaced complete GSTIN literals in test fixtures with synthetic generation. [Final local validation](docs/development/FINAL-RESUME-REPORT.md) passed 369/369 executions including seven preflight cases. [PR #1 and the initial main run](docs/development/GITHUB-PUBLICATION-v0.2.0.md) each passed 351/351 hosted executions.

The owner [accepted the development milestone](docs/development/RELEASE-ACCEPTANCE-v0.2.0.md) on 17 December. [Recovery validation](docs/development/ATLAS-RECOVERY-REMEDIATION.md) passed 362 executions. See the [development release notes](docs/releases/v0.2.0.md).
