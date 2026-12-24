# PointPal v0.4.0 Customer Management design

23 December 2026 IST · Prompt 027 · Design review · [Tracker](CUSTOMER-MANAGEMENT-IMPLEMENTATION.md) · [Delivery plan](CUSTOMER-MANAGEMENT-IMPLEMENTATION-PLAN.md)

## 1. Decision register

Owner approval covers Prompt 026 D01–D08 **as amended below**. This record supersedes differing recommendations in the [historical analysis](CUSTOMER-MANAGEMENT-ANALYSIS-v0.4.0.md). Technical selections implement those decisions and await design review. No runtime delivery is claimed.

| ID | Approved outcome | Trace |
|---|---|---|
| D01 | Optional individual/business and preferred retail/wholesale tier. Inherit the current business tier. Preserve the future transaction choice. | CM-04, CM-07 |
| D02 | Regular GST and unregistered entry, structural validation and matching state. Optional PIN. Carry forward the reviewed read-only treatment of legacy composition until specialist review. | CM-05, CM-06 |
| D03 | Warn on name, phone **and email**. Strong GSTIN warning. Deliberate submission-bound override. Unique internal identity, archive **and restore**, never delete. | CM-01, CM-02, CM-08, CM-09, CM-10 |
| D04 | Future-facing correction. Posted snapshots and financial references remain immutable. | CM-03, CM-12 |
| D05 | Record actor, time, action and changed identifiers for create, update, override, archive and restore. Customer-specific privacy amendment to FRD §2. | CM-11 |
| D06 | Defer CSV and Excel exports, including list downloads. | CM-01, CM-08 |
| D07 | Optional future credit days. Omit unavailable balances. No opening amounts, posting, allocation or enforcement. | CM-07, CM-12 |
| D08 | Refine API, add guarded 007, preserve historical data and validate supported successor inventories explicitly. External migration execution needs separate approval. | CM-01–12 |

Follow [FRD §10](../FRD.md#10-customer-management), [HLD §9](../HLD.md#9-customer-management), [LLD §11](../LLD.md#11-customer-management), [DDD §14](../DDD.md#14-customer-management), [OpenAPI](../openapi.yaml) and [traceability](../API-traceability.md#customer-management-design-trace). The customer register is tenant-wide even though access requires a valid outlet. A customer is a buyer, never a sign-in account. B2B/B2C treatment, kind, registration, pricing and seller registration are independent.

## 2. Field contract

Validate JSON types before normalization. Trim surrounding whitespace and normalize human text to NFC, measure Unicode code points, reject controls, blank supplied strings and unknown fields. Preserve display spelling. Wire examples and schemas describe normalized input. No implicit number conversion. Omit unspecified optional fields on create and response. For PATCH, omitted fields retain their values and explicit null clears an optional field only if the resulting profile is valid. Replace an address as one complete object. Reject empty edits, invalid nested nulls and unknown keys.

| Field | Create and update | Normalization or constraint |
|---|---|---|
| name | Required at create, never nullable | 1–200 personal or legal buyer name. nameKey collapses internal whitespace to a single space, lowercases using locale-independent Unicode rules and normalizes to NFC. Preserve script and accents. |
| customerKind | Optional | individual or business. Do not infer from GSTIN, pricing or contact details. |
| registrationType | Required at create, never nullable | regular or unregistered. A historical composition row may be read, searched and used for duplicate review as a candidate. Block mutations and future issue selection pending approved treatment. |
| gstin | Required for regular, forbidden for unregistered | Trim and uppercase. Exactly 15 ASCII characters matching the [existing GSTIN pattern](../../backend/src/modules/auth/onboarding-rules.ts). Match supported two-digit prefix. Switching to unregistered must explicitly clear any old GSTIN. No external lookup or claim of checksum validity. |
| stateCode | Required for regular, optional for unregistered | Supported two-digit string from INDIAN_STATES. Must match billing state if both present. Keep leading zeros. No silent derivation from shipping or seller state. |
| billingAddress, shippingAddress | Each optional and independent | Closed shape with required line1 1–200, city 1–100, supported stateCode, country IN. Optional line2 1–200 and postalCode six ASCII digits starting 1–9. No PIN locality claim. Shipping may differ. |
| phone | Optional | 7–25 characters including 7–15 ASCII digits. Optional leading plus followed by a digit. Allow spaces, parentheses, dot and hyphen after the first digit. Keep display form. phoneKey strips separators, retains explicit plus and prepends +91 only to bare ten digits. Do not guess other prefixes. |
| email | Optional | 3–254, validated email, preserve local-part case and lowercase domain. emailKey equals this normalized address. No plus-tag removal, provider-specific or local-part folding. |
| preferredPriceTier | Optional | retail or wholesale. effectivePriceTier is read-only and uses this preference or the current scoped business default. No tier propagation writes. |
| creditDays | Optional | Integer 0–365. Zero explicitly means no additional days. Absence is unspecified. No calculated due date or credit limit. |
| notes | Optional | Plain text 1–2,000. Escape on display. No HTML, search index or activity values. |
| id, version and metadata | Server-owned | Unique ObjectId represented as 24 hex characters, positive safe integer version, UTC timestamps, derived active state. Only version is sent back as a required precondition on edit, archive and restore. No client tenant, outlet or actor. |

Use exactly the same normalization in DTOs, comparison keys, backfill and test fixtures. GSTIN is already canonical for matching. Derive keys on the server and never return them. Omitted contacts do not match. Contact hints show only a fixed mask and final four characters. List and match projections exclude email, notes, detailed addresses and full phone or GSTIN. Read full values only on authorized detail.

## 3. Interaction and service contract

The [operation table](../API-traceability.md#customer-management-design-trace) specifies ten planned directory operations. Five refine existing planned operations and five add search, duplicate-check, restore, receipt lookup and activity. The existing transactions path stays deferred. No DELETE, bulk, export or balance route. Resolve inherited tier via the scoped settings service on query, with no access to payment or private media fields.

| Intent | Preconditions | Committed effect |
|---|---|---|
| Create | New key and valid profile, duplicate decision where needed | New active ID, v1, creation event, 201 receipt |
| Update | Active, expected version, changed profile and any required review | Same ID, next version, update event, 200 receipt. A normalized no-op returns existing version with changed=false and no event. |
| Archive | Active, latest version, user confirmation | Inactive, next version, archive actor and time, archive event and 200 receipt |
| Restore | Archived, latest version, user confirmation and fresh duplicate decision | Same ID active, remove current archive pair, next version, restore event and 200 receipt. Keep prior events. |

An override writes one additional duplicateOverride event at the same revision. Do not store match lists, tokens, evidence text or personal values in activity. Duplicates are warnings. Distinct parties can legitimately share a number or address. See [LLD §11](../LLD.md#11-customer-management) for tenant fencing, bounded candidate ranking, review validity, receipt resolution, errors and rollback.

**Example flow.** An owner restores an archived buyer that shares a GSTIN with another profile. The client generates one intent key, sends the restore operation, ID and version to duplicate-check and receives a strong warning. It shows masked matches, requires an explicit GSTIN acknowledgement and sends the same key plus the confirmation to restore. If a reviewed profile changes first, the write stops for fresh review. A lost committed reply is resolved by receipt lookup and detail reload. Both events remain visible exactly once. The restored customer keeps its ID and past invoices are untouched.

### Synthetic wire examples

With a fresh Idempotency-Key, POST /customers/duplicate-check can receive `{"operation":"create","input":{"name":"Sample Buyer","registrationType":"unregistered"}}`. A clear response is `{"level":"none","matches":[],"more":false}`. Send just the input object to POST /customers with the same key. Recheck on the server even after a clear result. A successful 201 response can be `{"resultId":"000000000000000000000001","version":1,"changed":true}`.

PATCH /customers/{id} with `{"version":1,"creditDays":0,"preferredPriceTier":null}` explicitly sets zero days and restores tier inheritance. Archive and restore each use `{"version":2}` only when 2 is current, with independent keys. A stale response can be `{"code":"STALE_VERSION","message":"Review the current customer.","correlationId":"00000000-0000-4000-8000-000000000001"}` at HTTP 409. A 401 on a read-only POST follows the existing non-GET interceptor path. Invalidate the affected session, clear private state and require fresh authorization before deliberate resubmission.

## 4. Angular screen contract

Keep the existing [Material theme](../../frontend/src/styles.scss), [business shell](../../frontend/src/app/layouts/business-shell.ts) and [session rules](FRONTEND-AUTH-GUIDE.md). Replace the placeholder with lazy standalone child routes. Declare new before the parameter route. Use typed reactive forms and a typed CustomersApi in core. Keep directory query and cursor stack, detail version, form baseline, pending command and review state in feature-scoped memory. Model loading, ready, empty, validation, conflict, uncertain and unavailable states explicitly. Clear on session, tenant or authorization loss. No customer data in local storage, query strings, analytics or browser captures.

| Screen and route | Layout, actions and recovery |
|---|---|
| Directory · /customers | Heading and Add customer. Active/Archived switch, registration filter, name/phone/GSTIN mode and labeled input. Name order A–Z or Z–A. Disable name order for exact searches. Default 25 per page, previous/next. Reset cursors on criteria changes, cancel outdated requests and ignore late responses. Linked name, masked contact, status, registration and effective tier with inherited label. No balance column. |
| Create · /customers/new | Name and registration first. Optional kind, contact, GST, separate address groups, pricing, days and notes. Reveal mandatory GST and state for regular. Confirm removing a GSTIN on registration change. Copy billing once with overwrite confirmation. Save or cancel. On success load current detail. |
| Detail · /customers/:id | Status and profile groups with Edit, Activity and secondary Archive. Archived view has Restore and history, no editing. Confirm implications before either transition. Composition shows a read-only explanation. Do not display financial history or unavailable amounts. |
| Edit · /customers/:id/edit | Share typed create controls. Bind loaded version, send changed fields only and distinguish clearing from omission. On conflict compare a fresh authorized copy and draft, require deliberate reapplication. If archived show read-only status. Never silently overwrite. |
| Activity · /customers/:id/activity | Read-only reverse chronological timeline with actor ID, localized Asia/Kolkata time, action, field labels and revision. Cursor paging and return to detail. No customer field values or other feeds. |

Use non-nullable name and registration choice controls with required validation, nullable typed optional scalar controls, nullable address groups, nested required controls when enabled and explicit removal actions. Keep numeric zero through serialization. Never post a raw form object. Use separate input, patch, receipt, review and projected API models. A loaded legacy registration must never be coerced to a supported entry.

The duplicate dialog lists field reasons, status and masked matches. Warn about additional results. Default focus on review, never on override. Offer open existing, edit/cancel or explicit save/restore separately. An additional unchecked acknowledgement gates strong confirmation. Editing any intent field invalidates prior proof. Never auto-submit on a failed proof or network timeout. Suppress repeated clicks and support deliberate receipt lookup. Preserve safe form input on recoverable failure, protect dirty navigation with canDeactivate and prompt before abandoning it. Session invalidation takes priority over draft retention.

Show an accessible progress status, separate initial empty and no-match copy, field errors plus a focusable summary, Retry for reads, clear filters, support reference and a neutral unavailable page for missing/foreign IDs. Keep search terms out of route history. Restore list position in the same session on Back. Use table headers on desktop and labeled stacked cards at narrow widths. Preserve visible focus, keyboard order, dialog focus return, text status alongside color, readable touch controls and wrapping without horizontal page scroll at 320 CSS pixels. Test WCAG 2.2 AA core workflows including zoom and assistive announcements.

## 5. Verification and limits

Use the [acceptance tracker](CUSTOMER-MANAGEMENT-IMPLEMENTATION.md) and [migration design](CUSTOMER-MANAGEMENT-MIGRATION-DESIGN.md). No additional material directory decision is needed to specify the current scope. Specialist treatment of composition, legal-identity replacement checks at issue, statutory snapshot fields, sales price overrides, walk-in settlement, historical financial reconciliation, export permissions and production retention remain outside this milestone. No ongoing tax-verification or production-readiness claim.

## Revision history

23 December 2026 IST · Prompt 027 · First aligned design following D01–D08 approval. Email matching and restore supersede the original Prompt 026 recommendations.
