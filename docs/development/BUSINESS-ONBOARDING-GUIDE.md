# Business onboarding guide

A verified owner enters the wizard at /onboarding. Angular lazily loads a standalone page with Reactive Forms, a separate payload builder, and the existing typed auth API. The business shell stays gated until the API confirms completion.

| Step | Requirements |
| --- | --- |
| Business details | Confirm the signup legal name, up to 200 Unicode code points. Enter address line 1, city or locality, State/UT and PIN. Address line 2 and business phone are optional. Country is India. The verified owner's name and email are read-only. |
| GST configuration | Explicitly choose regular GST registration or unregistered. Angular trims and uppercases GSTIN for regular businesses. Format and business State/UT prefix must match. Unregistered requests omit GSTIN. |
| Outlet and invoice settings | Confirm the server-managed default outlet and enter its address or explicitly reuse the business address. Confirm the sales invoice and credit note prefixes and select retail or wholesale as the default price tier. Signup initializes Main Outlet, INV, CN and Standard A4. INR, Asia/Kolkata and April–March are fixed. |
| Review and complete | Review both addresses, registration and settings. Edit actions preserve entered values. Complete setup explicitly submits one versioned request. |

The existing completion contract keeps the outlet name server-managed and requires trimmed, nonblank prefixes. A stricter prefix character set and maximum length need an approved numbering rule before enforcement. Standard A4 is a static template illustration. Onboarding leaves numbering counters unchanged and creates no financial or inventory records.

## PIN and State/UT reference

Both completion addresses require a six-digit string beginning with 1–9. This checks format only. It cannot establish postal delivery, existence or correspondence to the selected address. Incomplete records may omit PINs. The shared Address schema for other operations retains its original shape.

The backend serves the domestic 28-state and eight-Union-Territory options, using the GST system's domestic state codes already used by PointPal's onboarding contract. Angular uses that same returned list for rendering and validation. The [GST Portal domestic state table](https://tutorial.gst.gov.in/downloads/news/gst_revenue_report_final_for_publishing_oct_2026.pdf#page=5) is the source. Special GST jurisdictions, foreign or other-territory codes, and obsolete codes 25 and 28 are excluded from setup. The codes are scoped to this contract. GSTIN checks do not establish active status, address, or statutory eligibility. Composition and live GSTIN lookup stay deferred.

## API, transactions and recovery

- GET /api/v1/auth/onboarding returns the tenant version and status, with allowlisted prefill and State/UT options for its verified owner while incomplete. Missing values remain absent. Completed tenants receive just status and version.
- POST /api/v1/auth/onboarding/complete accepts the current version, both addresses, and the documented settings. The API revalidates live authorization and its session-family and membership fences before writing. The matching tenant, active outlet, settings and audit event commit together. A stale version or completed tenant returns 409.
- A successful POST updates local session state and opens the dashboard. The change uses the existing session and JWT. A storage notification contains a random ID only. Other tabs recheck the server. Session-generation and logout fences reject late results.
- On 409, timeout, lost response or server failure, check authoritative status before making any further write. A committed result opens the dashboard. An incomplete result requires explicit review and resubmission with the checked version. Changed prefill is reloaded for review. The client never automatically repeats completion.
- Form state stays in memory. Leaving or reloading can discard edits and usually prompts while dirty. Completion, logout, identity changes and page destruction clear the form.

## Migration and local verification

Migration 005 adds an optional-if-absent PIN format constraint to the settings and outlet collection validators. No indexes change. A cross-collection application predicate requires both PINs for a new completion. Preflight counts complete tenants with missing or invalid business and outlet PINs and detects invalid supplied values. If blocked, obtain verified PINs from owners through an approved correction and repeat dry-run. Preserve existing records and never infer a PIN.

Use the backend migration status and dry-run scripts with the configured local development database. Apply only after compatibility and tests are verified. Backend integration and browser tests use preapproved isolated test databases. The browser harness uses the guarded pointpal_test_frontend_onboarding database and retains ports 4319 and 3319, while the standard frontend proxy uses 3000. Use the commands in the [README](../../README.md). POINTPAL_CAPTURE_UI=1 enables synthetic-only screenshots in the ignored test-results directory. Chrome responsive and keyboard checks cover the main wizard flow. Broader assistive-technology testing and statutory review remain separate.

Production backend dependency review flagged MongoDB Node.js driver and Mongoose production package entries as critical. The driver advisories cover a critical SRV hostname validation issue and a high-severity timeout reply handling issue ([SRV hostname validation](https://github.com/advisories/GHSA-qmhq-mh7j-xr7c), [timeout reply handling](https://github.com/advisories/GHSA-77w5-j825-v4qm)) in mongodb 6.20.0 through Mongoose 8.24.12. A coordinated dependency update that brings the driver to at least 7.8.0 addresses both advisories. The original loopback mongodb:// URI avoids the SRV condition. The readiness probe uses timeoutMS, so the timeout advisory still needs review before production deployment. The frontend CLI tar advisory and backend development-tool advisories remain tracked.

Prompt 010A remediated the production driver advisories recorded above. See the [dependency security guide](DEPENDENCY-SECURITY.md) for the current dependency status.
