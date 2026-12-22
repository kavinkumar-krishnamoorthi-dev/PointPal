# PointPal Business Settings design review

Approved v1.1 · 19 December 2026 IST · v0.3.0 · Prompts 015 and 016 · Owner approved FR-BS-01–11, D01–D17 and O01–O12. Only local database infrastructure is authorized. See [tracker](BUSINESS-SETTINGS-IMPLEMENTATION.md).

## Evidence and authority

[Prompt 014](BUSINESS-SETTINGS-ANALYSIS-v0.3.0.md) remains the historical comparison, including its source key, dated line numbers and Sandbox evidence. Its nine preliminary decision groups are superseded by the seventeen owner decisions below. No standalone original brief found. Apply [AGENTS](../../AGENTS.md), [FRD §9](../FRD.md#9-business-settings), [HLD §8](../HLD.md#8-business-settings), [LLD §10](../LLD.md#10-business-settings), [DDD §13](../DDD.md#13-business-settings-expansion) and [API](../openapi.yaml) within their respective responsibilities. Versions advance 1.0 to 1.1 for the four designs and 1.0.1-draft to 1.1.0 for the API. OpenAPI stays 3.0.3. Existing release and authentication evidence applies only to the earlier revision.

Source verification against main 939b9e9c685365f2a8253e9188ef1b98ae666897 confirms the empty backend/src/modules/settings/settings.module.ts SettingsModule and frontend/src/app/features/settings/page.ts Page. Reuse backend/src/modules/auth/signup.service.ts STANDARD_A4, onboarding-rules.ts GSTIN and PIN, onboarding.service.ts onboardingFields and compare-and-set patterns. Do not reopen completed onboarding. Reuse account.service.ts projection conventions, not the personal history scope. Use backend/src/database/tenant-repository.ts for allowlists and scoped reads. Add narrow version-aware repositories since generic update does not advance V and outlets use their own _id. Keep connection-lifecycle.ts readiness, authorization.guard.ts in backend/src/common and Angular cookie-coordinator.ts in frontend/src/app/core/auth. [Recovery findings](ATLAS-RECOVERY-REMEDIATION.md) remain applicable.

## Approved decision index

| IDs | Approved outcome | Design detail and test |
|---|---|---|
| D01 | Legal name mandatory, optional trade, edit one outlet | FRD AC01/04 · T01/T04 |
| D02, D17 | Controlled before use, locked after, specialist gate | LLD fiscal guard · T03 |
| D03, D04 | Fixed accounting, reviewed display and pricing, defer payment terms | FRD AC05 · T05 |
| D05 | Preserve prefixes and validate full width against provisional 16 characters without allocation | LLD series · T06 |
| D06, D07 | Private local storage and future S3 port, immutable PNG/JPEG with 2/1 MiB caps | Security §2 · T02/T10 |
| D08, D15 | A4 and 80 mm, conditional 58 mm, synthetic browser rendering only | Rendering below · T07/T11 |
| D09, D10 | Encrypted optional bank and UPI groups with no QR | Security §3 · T08 |
| D11 | Five-minute bound verification | Security §1 · T12 |
| D12 | Tenant audit trail | LLD event projection · T09 |
| D13 | Additive 006 and separate runner | Migration design · T14 |
| D14 | Shared view, typed commands and explicit concurrency | API and LLD mutation protocol · T13 |
| D16 | Fourteen stages with separate media and thermal gates | Implementation plan · T16 |

## Design finding register

BS-GAP identifiers supplement the prior [UAT issue history](UAT-DEFECT-REPORT.md). All six have a proposed design disposition. Implementation and regression evidence remain open. No Authentication or infrastructure incident is closed by this record.

| Finding and requirement | Prior contract and runtime | Draft correction, security and compatibility | Stage and required test |
|---|---|---|---|
| BS-GAP-001 · BS-03 | taxRates.rate reused signed Cost. Decimal128 model, no rate service. | TaxPercent in percentage points with treatment and date rules. Preserve Cost elsewhere. Prevent negative charges. | 016, 018 · T03 negative and interval cases |
| BS-GAP-002 · BS-08, FR-AUTH-01 | OnboardingCompletion, OnboardingTemplateDto and onboardingFields accept and pass through nested paymentDetails. Earlier settingsInput also exposed raw text. | Exclude nested payment input from draft and block legacy plaintext before rollout. Breaking for clients sending optional text. Current Angular sends fixed preset. Require client inventory and enforcement approval. | 016, 017, 020B · T08/T14 legacy, DTO and storage |
| BS-GAP-003 · BS-01–11 | settings output version optional. No business controller. Tenant onboarding version serves another purpose. | Require V, O and applicable rate version. Old planned clients must regenerate after approval. Reject stale requests and review ambiguous outcomes. | 017–020B · T13 two tabs and lost acknowledgement |
| BS-GAP-004 · BS-02/10 | Three shared signed storage operations planned. No implemented private adapter. | Keep them for future other domains. Purpose-bound API only for settings. Enforce separation on metadata and bytes. | 020A · T02/T10 scope and recovery |
| BS-GAP-005 · BS-07/11 | Planned PDF operation, current wizard illustration only. | Retire the planned operation. Preserve shared Template for invoice reads. Client sample cannot issue or allocate. | 023A/B · T07/T11 no network effect |
| BS-GAP-006 · All | Planned settings errors omitted 503. backend/src/main.ts configureApp and common/http.ts currently target auth and audit. | Extend readiness classification and no-store to all outcomes. Add storage/key failures and safe browser recovery. Existing routes retain their contract. | 017–023A · T13/T15 outage and cache tests |

## Browser design

Preserve frontend/src/app/app.routes.ts business shell and account routes. Add a lazy standalone SettingsShell under /settings with default child business. Retain /settings/account, /settings/account/security and /settings/account/activity with existing AccountSettings behavior. Reuse current login and completion guards. Navigation guards assist users. All service access still requires current server policy.

| Child | Component hierarchy and primary action |
|---|---|
| business | BusinessProfileForm → AddressFields, AssetEditor(logo). Save or discard. |
| tax | RegistrationForm → protected review, RateTimeline → create, successor or retire. Show price-mode link to financial. |
| outlet | OutletForm → AddressFields. Confirm copied address before submitting. |
| financial | FinancialPreferences → readonly domain facts and editable preferences. |
| numbering | SeriesForm → SampleNumber. Show length, capacity and lock reason. |
| templates | InvoicePreferences → signature AssetEditor, SamplePreview → A4Layout or ThermalLayout. Link to payment visibility. |
| payment | PaymentInstructions → masked method cards and explicit replace/remove forms. Never prefill hidden values. |
| history | SettingsActivity → filters, cursor list and next page. Keep separate from personal activity. |

SettingsShell provides an in-memory SettingsStore per authenticated scope. A typed core SettingsApi uses same-origin relative URLs, existing Bearer interceptor and one closed union per operation. Discard stale responses by scope and request generation. Never use web storage, persistent offline caches or cross-tab payloads for values. Reset on logout, session change or route disposal. Preserve the same-origin Web Lock across existing cookie operations. Broadcast value-free invalidation only after a confirmed commit. Reload clean forms. Flag dirty tabs without overwriting edits.

Reactive forms separate canonical and working values. Track changed fields, map optional clear explicitly, and disable duplicate submit. Loading, absent data, empty history, access denial, unavailable, conflict and success have distinct views. Cancel restores canonical state. Confirm dirty navigation, back or tab close where supported. PasswordDialog uses current-password autocomplete, explains purpose, focuses input, traps focus, supports Escape and restores focus. Show a final confirmation. Never auto-submit a protected edit after a failed attempt. Clear private inputs and revoke blob URLs on replacement, leaving, timeout or logout. Fetch private bytes via authenticated HttpClient, never via tokenized image URLs.

On 400/422 link summary to fields. On 401 follow session recovery without repeating a mutation. On 403 distinguish proof prompt, denied route and onboarding redirect. On 404 refresh scope. On 409 show current safe fields and require explicit reapply with a new version. On 413/415 offer reselection. On 429 show cooldown. On 500/503, timeout or lost response keep support reference and use the LLD receipt protocol. Discard sensitive drafts on authentication loss. No error displays rejected secret values.

Verified frontend/src/styles.scss variables map primary #183456, accent #2563EB, success #0D9488, background #F4F7FB, surface #FFFFFF and text #172033. Test combinations for contrast. Never use teal alone as status. Target [WCAG 2.2 AA](https://www.w3.org/TR/WCAG22/), semantic headings, keyboard order, visible focus, labels, error associations, live status and 200% zoom.

| Viewport | Proposed wireframe in reading order |
|---|---|
| 360 px | Existing horizontal modules → section picker → single-column editor → save/cancel → separate preview with text equivalent |
| 768 px | Existing rail beside compact picker and one-column editor. Preview in a separate panel. |
| 1024 px | Rail beside collapsible sections, paired short fields, full-width address and preview switch |
| 1440 px | Rail, persistent section list, editor and scalable sample with full-size option |

## Rendering

Use a deterministic local SampleInvoice model, fixed synthetic FY and ordinal, generated buyer and seller labels, nonidentifying tax and payment placeholders, fake marks and precomputed exact decimal and paise strings. Never render real customer records, bank data, GSTIN or actual signature in a sample. Use configuration flags and layout choices only. Asset editor preview is separate. Watermark every page **Sample — no fiscal value**. A change recomputes the local view without HTTP, counters, stock, receivables, payment or audit writes.

Test regular intra-state component rows and separate inter-state totals with an explicit synthetic tax basis. Unregistered scenario shows no GST charge or tax invoice claim. Include single line, 200 lines, 200-character product name, full seller and buyer addresses, 16-character number, HSN/SAC, three-place quantity, six-place unit price, 18-digit paise total, maximum terms/footer, missing optional marks and long unbroken words. Keep amount in words an exact integer-paise conversion using Indian English grouping, rupees and paise for nonnegative sample values through the largest fixture. Do not infer statutory rates, rounding or filing. Reject a layout that cannot show required facts.

| Surface | Nominal size and proposed content area | Layout |
|---|---|---|
| Standard A4 | 210 × 297 mm with 12 mm margins, 186 × 273 mm | 10–11 pt, repeating table header, paged blocks with totals and signoff kept together |
| Thermal 80 | 80 mm roll, 4 mm per side, 72 mm usable | ≥9 pt, full-width item then tabular right-aligned quantity, rate and amount with separate overflow rows |
| Thermal 58 trial | 58 mm roll, 5 mm per side, 48 mm usable | ≥9 pt, stacked labels and values. Disabled capability outside the API enum. |

Browser print styles use explicit mm containers, 100% scale, monochrome-safe contrast, no fixed receipt height, wrapping at grapheme-safe boundaries, no ellipsis, no remote fonts or resources and an accessible text table. Never split digits inside a monetary amount. Move long values to full-width rows. Repeat seller and number context at breaks. Test the continuous 200-line document through its last footer and simulated page breaks. Terms and instructions wrap fully. Fit logo and signature proportionally inside width ≤50% of content and height ≤18 mm each, with labels and no cropping. GST breakdown and every required label must remain present. Require zero horizontal overflow beyond 1 CSS pixel rounding, zero clipped fields, overlapping boxes or missing glyphs, baseline alignment within 1 CSS pixel for numeric columns, line height ≥1.25 and 100% of fixture values readable at actual size in each engine. Reject illegible widths. A4 and 80 mm must pass. 58 mm requires all checks, owner review and an explicit contract update before selection. Device and driver printable widths still require physical evidence. No hardware compatibility claim.

Future issue consumes an immutable RenderSnapshot with seller and buyer particulars, supply facts, series and rates, line and totals strings, renderer ID/version, paper, flags, words, terms, footer, retained asset versions and digests and separately protected visible payment instructions. Preserve the chosen renderer version and access controls. A later PDF engine needs independent layout verification. No PDF or print integration here.

## Owner decision register

On 19 December 2026 IST the owner approved all twelve recommendations. The alternatives and prerequisites below preserve the design review. Specialist approvals, future implementation stages and Atlas execution remain independent gates.

| ID and context | Options and recommendation with rationale | Security, compatibility and implementation consequence |
|---|---|---|
| O01 · Fields and identity | Adopt FRD caps and free-text constitution or approve a controlled list. Prefer caps and legal projection to minimize identity coupling. | Preserve old text, screen sensitive inputs, never rename users or signup label. Approve before 016/017. |
| O02 · Outlet address | One-time confirmed copy versus live link. Prefer copy to prevent unexpected propagation. | Check O and prevent state bypass. Existing different addresses survive. Approve before 017. |
| O03 · Rates and governance | Decimal128 percent versus basis points. Prefer six decimal places and reviewed source references to preserve precision. Confirm registration eligibility and catalogue review. | No assumed rate, refuse unsupported cases. Specialist plus owner before production, representation before 016. |
| O04 · Series | Letters only versus alphanumeric with collision registry. Prefer letters, reviewed separators, optional compact FY and fixed width capacity to separate types. | Preserve legacy prefixes, lock used kinds, no start change. Confirm maximum, rollover and statutory review before 019. |
| O05 · Proof | Single opaque family slot versus signed claims with replay store. Prefer one-use write and bounded read proof. Confirm limits and purposes. | Competing tabs invalidate older slot. Requires family validator and revocation tests. Approve before 016/017. |
| O06 · Image bounds and decoder | Trial sharp versus Jimp under security §2 limits. Prefer isolated sharp evaluation for format controls. | Native package, memory and CI provenance risk. Freeze pixel limits before 016 and approve dependency separately before 020A. |
| O07 · Asset state and retention | Expand existing statuses versus separate lifecycle metadata. Prefer immutable versions and manual 24-hour/30-day review windows. | Accidental deletion and signature misuse require holds, backups and access review. Approve states before 016 and retention before 020A. |
| O08 · Payment, legacy and audit | Group encryption versus one vault. Prefer independent envelopes, minimal masked hints, key rotation, no raw deltas, no automatic legacy conversion. | Confirm custodians, retention, scope of display, onboarding rejection, historical key access and migration blockers before 016. Older clients require rollout planning. |
| O09 · API and receipts | Eleven operations with keyed receipts for every edit versus selective receipts. Prefer complete coverage for lost masked changes. | Extra persistent receipts and digest-key custody. Approve exact operations, key retention and replay scope before 016. |
| O10 · Thermal | Proposed readability limits versus stricter device-derived limits. Prefer browser gates first. | No activation of 58 mm on failure. Avoid illegible tax disclosures. Confirm candidate thresholds before 023B. |
| O11 · DDL and runner | Two indexes, seven validator operations and provisional ledger lock versus separate lock infrastructure. Prefer reuse under exact manifest. | Existing runners reject partial state. Approve index plans, command syntax and recovery before 016. Separately authorize Atlas execution. |
| O12 · Operations | Accept provisional budgets or revise after synthetic measurement. Prefer sequential testing and restore rehearsal. | Review availability, disk reserve, backups, alert retention and production limits. Finalize prior pre-release and approve implementation separately. |

Specialist review must establish dated authority for registration, place of supply, supported rates and treatment, product classification, pricing basis, discounts, rounding, invoice and credit numbering, cancellation, retention, required fields and signature rules. The earlier CBIC references in [analysis §4](BUSINESS-SETTINGS-ANALYSIS-v0.3.0.md#statutory-review-gate) are historical. Current applicability remains unverified.
