# Business Settings registration, tax and financial preferences

20 December 2026 IST · Prompt 018 · FR-BS-03, FR-BS-05 · Local backend on migration 006

The [FRD](../FRD.md#9-business-settings), [fiscal guard](../LLD.md#10-business-settings), [DDD](../DDD.md#13-business-settings-expansion) and [API](../openapi.yaml) govern this implementation. The [017 security foundation](BUSINESS-SETTINGS-PROFILE-SECURITY-IMPLEMENTATION.md) and [006 manifest](BUSINESS-SETTINGS-DATABASE-IMPLEMENTATION.md) remain in use.

## Owner API

Paths use the /api/v1 prefix. Every operation requires a current authenticated, verified owner with an active membership, active tenant, completed onboarding and active outlet. The API derives scope, checks a supplied Origin, rejects unknown input and sets private, no-store. Bearer authorization is independent of refresh-cookie CSRF handling.

| Method and path | Behavior |
|---|---|
| GET /settings | 200 with the current shared version, registration type, GSTIN presence, live eligibility lock, outlet version and financial preferences. Optional Settings-Receipt-Key reconciles a lost response. |
| PATCH /settings | 200 with a receipt for profile, outlet, registration or financial. Invoice and payment stay deferred with 422. |
| POST /settings/verify-password | Existing 200 flow. Supply purpose registration and the observed Settings version. Send the resulting short-lived grant only in Settings-Grant. |
| GET /settings/tax-rates | 200 with the Settings version and a page ordered by effectiveFrom then ID descending. |
| POST /settings/tax-rates | 201 with the created row ID, rate version and Settings version. |
| PATCH /settings/tax-rates/{id} | 200 with the retired row ID and revisions. The ID identifies the individual rate row. |
| GET /settings/audit | Existing 200 business history includes redacted registration, outlet, financial and tax events. |

Send an Idempotency-Key on every configuration mutation. One transaction revalidates authorization, checks the receipt and expected versions, consumes applicable proof, updates related records, advances Settings once per change, appends events and records the result. An unchanged valid registration consumes its grant and records only a no-change receipt. Identical authorized replays recover the original receipt without a second grant. The keyed digest binds the actor, tenant, method, canonical path including the rate ID, purpose and normalized intent. It excludes the proof.

Malformed input returns 400, unsupported combinations return 422, missing or invalid verification returns 403, foreign or missing resources return 404, and stale versions, blocked transitions or overlap return 409. A mismatched receipt intent returns 409 IDEMPOTENCY_CONFLICT. On database unavailability or uncertain success, reconcile and reload before considering an explicit retry.

## Registration and first use

Submit the current Settings and outlet versions, both confirmed complete addresses and regular or unregistered mode. Addresses must share a supported State/UT and pass the Indian PIN and country rules. The registered address determines seller state. The service trims and validates an uppercase regular GSTIN against the onboarding shape and state prefix. It performs no external verification. A direct replacement must preserve the embedded ten-character entity identifier. Different identifiers need manual review. Unregistered input forbids GSTIN. Deregistration clears GSTIN and any priceMode while retaining historical rates. No effective-date input is accepted.

A mode, GSTIN or seller/outlet state change requires the pre-use guard. Ordinary same-state address edits remain available. The protected comparison uses the current registration inside the transaction. The service increments registrationRevision from an effective initial value of one. Only a changed outlet advances its version. Audit entries record only approved field identifiers, including separate outlet and financial events when applicable.

The shared read and write check spans all tenant outlets and years. It considers firstFiscalUseAt, drafts and all other invoice, credit, purchase, purchase return, expense and payment history including supplier payments, consumed or uncertain counters, linked product categories, stock movements, adjustments and unresolved balances. Cancellation or reversal cannot unlock a used registration. Authentication and audit records alone do not lock it.

**Future integration requirement.** Sales, Purchases, Inventory, imports, linked product, draft, counter and other fiscal writers must call [reserveFiscalUse](../../backend/src/modules/settings/fiscal-use.ts) in their own transaction. Supply a fresh scoped snapshot and the expected Settings and registration revisions. Validate selected rate and series revisions, freeze the applicable snapshot and write the domain changes in the same transaction. Draft and product touches advance the fence without marking consumption. Consumption also records first use once. Registration writes condition on the same fence and revision. Re-evaluate on transaction retry and require recalculation of stale drafts. No posting writer was added or certified in this stage.

## Tax rate timeline

Only regular sellers can configure rates. Prior rows remain readable after deregistration. A first row supplies categoryName, sourceRef, treatment, rate, effectiveFrom and version. Category identity is generated per series. A successor supplies categoryId and the open predecessor's rateVersion instead of a new name. The name is a label. Uniqueness applies to the tenant, category ID and start date.

TaxPercent uses exact percentage-point strings and BSON Decimal128. For example, 5.100000 becomes 5.1. Taxable requires a positive value through 100. Exempt, nil and nonGST are three separate zero treatments. Signs, exponents, leading zeros, numeric JSON values and more than six fractional digits are invalid. No statutory catalogue is seeded.

Starts use real India calendar dates. First use of a category starts today or later. A successor starts after today and its predecessor's start, closes the previous row exclusively and inserts a new version-one row. Retirement sets a future exclusive end after the start. It never deletes or reopens a row. A new intent against a closed row conflicts. Only an identical receipt replay repeats the prior success. Each mutation records settings.tax.update and one of settings.tax.create, settings.tax.supersede or settings.tax.retire.

Filter by asOf, categoryId and scheduled, active or inactive status. An omitted asOf defaults to today in India and remains pinned across pages. The authenticated cursor binds the date, filters and ordered anchor. The server resolves the anchor again within the tenant. Limits default to 25 and cap at 100. The query uses bs006_tax_timeline.

## Financial ownership and limits

Financial owns defaultPriceTier from onboarding, dateFormat, indianGrouping and regular-only priceMode. Missing display fields read as DD/MM/YYYY and true. An absent priceMode stays undecided. The API projects INR and Asia/Kolkata. April–March, Int64 paise, three-place quantities, six-place costs, moving weighted average and blocked negative stock remain fixed domain rules. No corresponding write fields or historical recalculations exist.

Production use requires specialist review of applicability, provenance and statutory treatment. External GST checks, unsupported schemes, posting, document allocation, payment terms, asset and payment configuration, Angular and Atlas rollout remain outside this implementation.

## Local acceptance evidence

[Domain and contract tests](../../backend/test/018/domain.test.cjs) exercise normalization, bounds, classifications, India midnight, financial defaults, route-bound fingerprints and the wire contract. [HTTP and persistence tests](../../backend/test/018/settings.test.cjs) cover the following cases on synthetic replicas.

| Scenario | Evidence |
|---|---|
| A · Non-GST | Onboarding defaults, display edits and no-op projection, rejection of invariant edits and GST priceMode |
| B · Registration | Both directions, replacement, simultaneous address move, one-use verification and reconciliation without proof |
| C · Protected history | Fifteen history fixtures, cross-tenant controls, consumed versus zero counters and both fence orderings |
| D · Rate lifecycle | Decimal128 persistence, successor and retirement, stable category references, exclusive boundaries and paired audit events |
| E · Isolation | Foreign grant, anchor, category and rate rejection, disabled identities, invalid Origin and forged scope |
| F · Contention | Racing registration, category creation, competing successors, retirement, finance, cross-section writes and same-key replay. Failure injection before audit and after receipt insertion checks rollback. |
| G · Compatibility | Existing Authentication, onboarding, profile, outlet, audit, migration and verification regressions in the [validation record](../VALIDATION.md#prompt-018-local-backend-validation) |

Delivery remains local. Atlas backup, restore and rollout are deferred. No application source outside the backend Settings module changed.
