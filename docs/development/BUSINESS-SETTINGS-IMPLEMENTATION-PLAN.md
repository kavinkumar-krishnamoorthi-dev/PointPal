# PointPal v0.3.0 Business Settings implementation plan

19 December 2026 IST · Prompt 014 unversioned plan → v1.1 · D01–D17 · [Historical baseline](BUSINESS-SETTINGS-ANALYSIS-v0.3.0.md)

**Prompt 016 locally verified · 19 December 2026 IST** · See [local database evidence](BUSINESS-SETTINGS-DATABASE-IMPLEMENTATION.md).

The baseline is main `939b9e9c685365f2a8253e9188ef1b98ae666897`. Authentication is in main and the annotated tag resolves to this revision. The v0.2.0 pre-release is verified. The owner approved the 015 design and 016 local implementation. Prompts 017 through 020B are implemented locally. Atlas and publication remain separate decisions.

## Delivery rules

1. Resolve previous milestone finalization separately. Do not create the implementation branch until finalization and an explicit implementation approval. Reconfirm repository, release and documentation state before starting.
2. Use the [design register](BUSINESS-SETTINGS-DESIGN-v0.3.0.md) for current owner decisions D01–D17 and open details O01–O12. The original D1–D9 groups are historical. Hold unresolved features and incompatible writers. No implicit statutory acceptance.
3. Keep account settings and business permissions separate. Do not reopen onboarding for edits. Preserve the existing single active outlet, both registration modes, the two Sandbox businesses and all prior document history. Never run synthetic tests against Atlas.
4. Each later stage requires its own approval. Review the scoped diff, update the requirement and test evidence for that stage, run relevant type checks, builds and tests, and close only demonstrated results. Any later contract difference must be reconciled before implementation. Separate all requests for infrastructure, dependency, Atlas apply or GitHub writes.

## BS traceability

Every row includes baseline analysis in 014, contract review in 015, integrated validation in 024 and milestone review in 025. FR references are the closest existing anchors in [FRD §3.11](../FRD.md#311-settings). FRD §9 and the [operation trace](../API-traceability.md#business-settings-design-trace) add the acceptance IDs. Stage letters are work checkpoints within the supplied prompt sequence.

| ID | Scope and requirement anchor | Persistence | Backend | Angular | Required evidence and decision |
| --- | --- | --- | --- | --- | --- |
| BS-01 | Profile · FR-SET-01 | 016 settings | 017 | 021 | Edit affects business projection only. Login, other tenant and snapshots unchanged. D01 |
| BS-02 | Logo · FR-SET-01/03 + Shared | 016 attachments and binding | 020A | 021, 023A | Upload, replace, clear, tenant denial, durable historical reference. D06/D07 |
| BS-03 | Registration and rates · FR-SET-01/02, FRD §4.1 | 016 settings and taxRates | 018 | 022 | Pre-use positive and refusal matrix, interval races and unsupported GST blocks. D02/D11/D17 |
| BS-04 | One outlet · FR-AUTH-01 extension and FR-SET-01 | 016 outlets | 017 | 021 | Same ID, current outlet scope and dual version checks. D01/D02 |
| BS-05 | Financial preferences · FR-SET-03 and FRD §2 | 016 settings | 018 | 022 | Fixed invariants reject edits. Exact decimal and tier behavior. D03/D04 |
| BS-06 | Numbering config · FR-SET-02, FR-SAL-02 boundary | 016 settings, counter read only | 019 | 022 | Legal candidate formats, used locks, no allocation, no reset. D05/D11 |
| BS-07 | Invoice preferences and sample · FR-SET-03 | 016 settings | 020B | 023A | Optional visibility cannot hide required facts. Synthetic A4 and both seller modes. D08/D15 |
| BS-08 | Payment instructions · FR-SET-03 extension | 016 settings envelope | 020B | 023A | Masking, encryption, no plaintext or payment posting. D09/D10/D11 |
| BS-09 | Business history · FRD §2, FR-SET-04 personal boundary | 016 auditLogs | 017 foundation, 018–020B producers and query | 023A | Transactional, redacted and scoped cursor feed without personal-history changes. D12 |
| BS-10 | Signature image · new FR-SET-03 extension | 016 attachments and binding | 020A | 023A | Distinct purpose, explicit authority, no digital signature claim. D06/D07/D11 |
| BS-11 | Thermal · FR-SET-03 promoted from proposal | 016 template preferences | 020B | 023B | 80 mm stress proof, 58 mm disposition, statutory content intact. D08/D15 |

## Stage gates

The following paths are proposed work locations. Existing equivalents and symbols are indexed in the [analysis](BUSINESS-SETTINGS-ANALYSIS-v0.3.0.md). Backend module paths below are relative to `backend/src/`, frontend paths to `frontend/src/app/` and documentation paths to `docs/`. The future Settings controller should call application services that use existing Auth and Database module exports. No transaction module is authorized to issue documents in this plan.

### 014 · Baseline and gap analysis

- **Input and objective.** Inspect the validated main tree, release evidence, live read-only metadata, auth boundaries, seven core collections and planned operations. Identify unresolved decisions and approval boundaries.
- **Change surface.** Only the two Business Settings documents in development/. No application or persistence changes.
- **Evidence and exit.** Verify previous revision, current OpenAPI counts, references, document links, whitespace, sensitive-data exclusion and working-tree scope. Record the missing pre-release and missing standalone original brief. Owner supplied D01–D17 for design.

### 015 · Business rules, contracts and threat review

- **Depends on** 014 review and owner direction. Resolve field ownership, GST specialist assignments, roles, snapshots, effective dates, status codes, versioning, and feature exclusions before freezing affected contracts.
- **Change surface.** FRD.md, HLD.md, LLD.md, DDD.md, openapi.yaml, API-traceability.md, revision histories VALIDATION.md, dedicated records, roadmap and tracker only. Define BS acceptance IDs. Specify the data dictionary, permission matrix, lifecycle diagrams, response examples, component routes, preview fixtures and error envelope. Record schema intent only.
- **Evidence and exit.** Validate OpenAPI with `backend/scripts/validate-openapi.cjs`, reconcile planned versus implemented counts, include success, denial, stale, 503 and unknown-commit examples. Review every new field, removal and compatibility path. Require owner resolution or gating for O01–O12, especially planned signed URLs versus local delivery, PDF versus preview, redaction versus before/after requirements and legacy template input. No application work.

### 016 · Safe persistence expansion

- **Depends on** previous release closure, approved 015 design and explicit implementation permission. **Decision D13** covers sequencing, backfills, receipt retention and recovery. No implicit permission to apply to Atlas.
- **Change surface.** database/schemas.ts, database/migrations/, database/atlas/ and database/tenant-repository.ts where approved. Document DDD deltas, guarded incremental runbook, rollback evidence and revised deferred-validator matrix.
- **Database.** Design 006 against exact 001–005 state. Add optional typed settings/outlet fields and the family proof slot and conditional audit metadata, validators for newly enabled taxRates, attachments and idempotencyKeys, measured indexes and scoped CAS methods. Keep counters read-only. Preserve old signup and incomplete records. Do not generalize the empty-foundation runner.
- **Evidence and exit.** Isolated replica-set tests for missing or old PINs, role and host refusal, drift, validator rejection, duplicate scans, zero-write dry run, interruption after each DDL step, convergent retry and restore. Prove unchanged business relationships and no invented defaults. Hold enabling writers on unsafe drift or unresolved plaintext data.

### 017 · Profile, outlet and mutation foundation

19 December 2026 IST · See [Prompt 017 implementation](BUSINESS-SETTINGS-PROFILE-SECURITY-IMPLEMENTATION.md) for the implemented subset and local verification. New commands and Atlas execution require separate approval.

- **Depends on** 016, D01, D14 and a defined rule for state changes under D02. **Change surface.** modules/settings/ DTOs, controllers, projection and command services, scoped repositories, common/http.ts, main.ts and tests. Document API traceability and profile/outlet behavior. Implement the purpose-bound proof in modules/auth/ with Settings verification endpoint, throttling and root serialization. Enforce the reviewed onboarding input correction before enabling writers. Document both in the security guide.
- **Database.** Read the current settings and outlet. Revalidate permission in the transaction, conditionally update versions and append allowlisted audit events. Implement shared race protection and history writer first. Use current Auth profile projection and invalidate the personal profile view when needed.
- **Evidence and exit.** Real guarded requests prove no edits to personal login identity, no arbitrary scope, no second outlet, no stale overwrite, no partial audit and no sensitive cache. Race account logout, password reset and outlet or membership disablement. Hold generic state writes until controlled transitions are safe. Require T12 grant expiry, purpose, concurrent tabs, replay and revocation tests before any protected command is exposed.

### 018 · Registration, effective tax and financial preferences

Implemented locally on 20 December 2026 IST. See [the backend record](BUSINESS-SETTINGS-TAX-FINANCIAL-IMPLEMENTATION.md) and [validation](../VALIDATION.md#prompt-018-local-backend-validation).

- **Depends on** 017, D02 and D03. **Change surface.** modules/settings/ registration, rates and preference services, shared onboarding validators and contract tests. Record supported tax scenarios, effective dates, examples and exclusions in the business guide and traceability.
- **Database.** Versioned settings mutation, scoped tax rate history, fiscal-use guard and change events. No posting. Enforce fixed display-independent precision and reject client changes to country, FY, currency, valuation or stock policy.
- **Evidence and exit.** Test both directions before use, invalid state and GSTIN combinations, stale drafts and product references, interval boundaries and races, tax treatment restrictions and unsupported cases. Fail closed for relevant existing use or unknown state. Specialist sign-off gates transitions and tax policy. Block partial enablement that could produce incorrect charges.

### 019 · Numbering configuration

Implemented locally on 20 December 2026 IST. See [the numbering record](BUSINESS-SETTINGS-NUMBERING-IMPLEMENTATION.md) and [validation](../VALIDATION.md#prompt-019-local-backend-validation). Statutory review remains open before production issuance.

- **Depends on** 017–018 and D05. **Change surface.** modules/settings/ numbering policy and sample formatter. Document future Sales and Purchases integration contracts, supported examples and statutory review outcome.
- **Database.** Update settings only with an event. Inspect counters and existing use under tenant scope. A numbering change cannot create or reset a counter. No live number or invoice issuance.
- **Evidence and exit.** Test total length, characters, leading zeros, disjointness, rejection of starting-number inputs, immutable used series, exhaustion and Indian FY rollover. Use an isolated test double for future issue-versus-config contention. Record the tenant-wide purchase return uniqueness conflict. Defer actual allocation and posting tests to the responsible modules.

### 020A · Dedicated private media checkpoint

Local implementation on 20 December 2026 IST. See the [private media record](BUSINESS-SETTINGS-MEDIA-IMPLEMENTATION.md). The owner approved sharp and separately accepted the backend lock digest. The revised scope defers a coordinated backup rehearsal. No S3, Atlas, frontend or 020B work.

- **Depends on** 016–017 and D06/D07/D11. Review a bounded decoder, dependency graph, native binaries, supported platforms and storage recovery before introducing a package. **Change surface.** Proposed modules/attachments/ port and local adapter, settings asset controller, validation, retention and reconciliation. Document storage boundary, quotas, backup/restore and key separation. No S3 provisioning.
- **Database.** Quarantine untrusted input, verify canonical bytes, then bind metadata and settings atomically with audit and receipt. Retain old immutable versions when referenced.
- **Evidence and exit.** Prove fail-closed MIME and resource checks, owner authorization, replacement serialization, failure cleanup and recovery across filesystem and database interruption. Block rollout if an unauthenticated URL, orphan leak, signature exposure or unbounded decode remains possible.

### 020B · Invoice, payment and business history services

Local backend implementation on 20 December 2026 IST. See [the implementation record](BUSINESS-SETTINGS-INVOICE-PAYMENT-IMPLEMENTATION.md) and [local tests](../VALIDATION.md#prompt-020b-local-backend-validation). Browser work and deployment remain separate decisions.

- **Depends on** 017–020A and D06–D12. **Change surface.** modules/settings/ template presets, encrypted payment commands, masked projections and tenant history query. Recheck the 017 onboarding restriction and require 020A binding security. Document key rotation, retention, event catalog and review steps.
- **Database.** Store bounded preferences and an encrypted payment envelope, retain only purpose-checked image references, atomically append events. Do not write financial postings, personal activity duplicates or live QR data.
- **Evidence and exit.** Test tamper detection, controlled clear and re-entry, print visibility, safe history pagination, legacy nested template rejection and mandatory field protection. Missing keys, unapproved full reveal or unresolved reauthentication policy block sensitive writes.

### 021 · Settings shell, business profile and outlet

- **20 December 2026 scope amendment.** The owner's Prompt 021 limits the [Angular foundation](BUSINESS-SETTINGS-FRONTEND-FOUNDATION.md) to the shell, profile and single outlet. The original plan included logo and password verification. Media controls remain deferred. Require the verification client, purpose-bound dialog, cancellation, expiry and replay tests before enabling any protected command.
- **Depends on** 017 and D01. The authenticated layout loads the Settings routes, typed API and scoped store. Reuse onboarding rules and auth interceptor. Retain personal profile, security and history. Confirm address replacement and keep drafts in memory. No new schema.
- **Evidence and exit.** Angular unit and synthetic browser tests for deep links, narrow layouts, session changes, keyboard focus, loading, validation, dirty navigation, errors and stale responses. Confirm the active business name refreshes without altering the login. Avoid stale data across tabs.

### 022 · Tax, finance and series screens

- **20 December 2026 implementation.** [Three Angular editors](BUSINESS-SETTINGS-TAX-FINANCIAL-NUMBERING-FRONTEND.md) and the reusable recent password dialog now cover registration and numbering protection, rate succession, financial preferences and sample parity. The [local evidence](../VALIDATION.md#prompt-022-fiscal-settings) includes competing writes, receipt recovery and counter checks. Further protected purposes require explicit integration.

- **Depends on** 018–019 and 021, D02–D05. **Change surface.** features/settings/ tax, financial and numbering forms and API client. Document terminology, review confirmations, locks and rollover examples. No new database operations outside approved endpoints.
- **Evidence and exit.** Validate copy and current restrictions with owners. Test all allowed and denied registration changes, exact display formatting, stale rate and series changes, hypothetical numbering and disabled options. Server refusal must remain effective when UI checks are bypassed. No mutations on preview.

### 023A · Invoice preferences, payment, signature and history

- **21 December 2026 implementation.** The [Angular workflows](BUSINESS-SETTINGS-INVOICE-PAYMENT-ACTIVITY-FRONTEND.md) reuse the 022 protected editor. Logo belongs to Business Profile. Invoice Preferences owns signature management and links to the payment visibility editor. [Local validation](../VALIDATION.md#prompt-023a-invoice-payment-and-activity) separates the A4 and 80 mm browser samples from the 023B print-layout gate.

- **Depends on** 020A–B and 021, D06–D12. **Change surface.** features/settings/ invoice, payment, business activity and shared image controls. Add accessible synthetic A4 sample and settings guide. Use only contracted writes. No issuance, receipt, ledger or inventory change.
- **Evidence and exit.** Masked reads, explicit replacement, conditional visibility, mandatory protected-action verification, image URL cleanup, cursor navigation and browser history isolation. Exercise both seller modes, malicious text and long data. Require clear distinction between watermark previews and issued documents. Refuse unsafe reveal or accidental sample disclosure.

### 023B · Dedicated thermal checkpoint

- **Depends on** the 023A synthetic view model, D08, typography review and statutory mandatory-field matrix. **Change surface.** Proposed thermal layout components, CSS and print fixtures, plus preview acceptance guide. No printer integration or database change.
- **Evidence and exit.** Compare 80 mm and 58 mm using approved synthetic printable widths. Test long item names, scripts, totals, HSN and tax lines, non-GST layout, signature and optional sections, zoom and page boundaries. Require A4 and 80 mm. Keep 58 mm disabled pending full acceptance and approved contract amendment. Hardware verification is a later claim gate, not a purchase request.
- **21 December 2026 implementation.** See the [preview acceptance guide](BUSINESS-SETTINGS-THERMAL-VALIDATION.md) and [browser evidence](../VALIDATION.md#prompt-023b-thermal-validation). The 48 mm comparison runs only in the test harness. The owner review and hardware limits remain explicit.

### 024 · Integrated validation, recovery and owner UAT

- **Depends on** completed approved slices, resolved deployment boundaries and D01–D17 disposition. **Change surface.** backend/test/, frontend specs and test/browser/, synthetic test-support/, validation, security, compatibility and UAT records. Any fix outside these areas needs explicit scope and regression. Test persistence only on isolated replicas and private synthetic storage.
- **Evidence and exit.** Execute the matrix below, document actual counts and run identity, resolve failures and recheck both onboarding paths. Require owner acceptance of outstanding limits and specialist disposition. Hold for data leakage, unresolved financial rules, anti-replay failures, inaccessible core flows, destructive migration risk or new unaccepted advisories. No automatic Atlas rollout.

22 December 2026 IST · [Integration evidence](BUSINESS-SETTINGS-INTEGRATION-VALIDATION.md), [owner checklist](BUSINESS-SETTINGS-MANUAL-UAT.md) and [release gates](BUSINESS-SETTINGS-RELEASE-READINESS.md) track the local run. Record manual acceptance separately. Keep Atlas 006 deferred.

### 025 · Publication and v0.3.0 milestone review

22 December 2026 IST · Prompt 025A records [conditional owner acceptance](BUSINESS-SETTINGS-RELEASE-READINESS.md#prompt-025a-decision) of the existing development tooling exposure for this pre-release. Hosted checks, exact SHA verification and expiry of the exception remain mandatory.

22 December 2026 IST · Owner approved Prompt 024 manual UAT and authorized the gated v0.3.0 GitHub pre-release. Use a regular PR merge into main, preserve both feature refs and check hosted runs on the exact feature, PR, main and annotated tag targets. See [release readiness](BUSINESS-SETTINGS-RELEASE-READINESS.md) and [release notes](../releases/v0.3.0.md). Atlas 006 and deployment are excluded.

- **Depends on** 024 acceptance, risk sign-off and separate owner authorization for each publication action. **Change surface.** Proposed changelog, release notes, inventory and release evidence. No business features, schema application, migration credentials, package publication or deployment.
- **Evidence and exit.** Verify exact commits, tree and clean publication set. Scan current content and reachable history. Confirm protected installations, CI settings and configured triggers. Follow the then-approved branch, PR, merge, tagging and release policy. Recheck each hosted event by SHA and report actual coverage. Never carry the v0.2.0 Git authorizations into this milestone. If hosted or release gates fail, stop at the last verified step and report it.

## Verification matrix

Use only generated data, shape-only GST identifiers, nonsensitive mock payment fields and generated images. Synthetic copies should reproduce the field presence and relationships of the two UAT configurations without extracting their data. Never perform destructive or synthetic tests on Atlas. Keep personal or financial inputs, tokens, screenshots, private objects and logs out of the publication inventory.

| Layer | Minimum cases | Pass evidence |
| --- | --- | --- |
| Backend unit · profile and permissions | Empty, optional, whitespace, length, Unicode, website and contact boundaries. State list, PIN, business versus login identity, unknown/forged actor and scope, incomplete onboarding, no-op and stale V/O. | Explicit DTO and field errors. No scope input survives. |
| Backend unit · fiscal policy | All four transition types before and after use. State mismatch, malformed or forbidden GSTIN, exact date/interval edges, exempt/nil/non-GST, immutable domain constants, decimal scale, permitted formats, maximum number, exhaustion and non-reset. | Approved vectors match. Unsupported cases refuse. Rounding examples await specialist sign-off. |
| Backend unit · media and secrecy | MIME mismatch, double extension, traversal, symlink escape, SVG, corrupt, animated, oversized or compressed image, EXIF, image purpose confusion, masked echo, account confirmation, IFSC/UPI syntax, ciphertext and associated-data tampering, event redaction. | Deterministic rejection, bounded resource use, safe canonical metadata and no raw sensitive values in errors or telemetry. |
| Replica set · legacy and migration | Pending signup, complete seller modes, missing legacy PIN, legacy nested text, validator/index drift, duplicate and orphan detection, dry run, apply twice, pause after each step, forward repair and coordinated backup restoration. | Compare pre/post scoped projections, ledger and inventory. No invented data, unintended collection writes or double application. |
| Replica set · authorization and concurrency | Real guards, two tenants, guessed ids, foreign cursors and images, disabled membership/tenant/outlet, unverified user, expired session, logout, password reset and revocation during a transaction. Race settings and outlet saves, rate overlap, first-use guard and duplicate K requests. | One legal outcome per race. Same K/input safe receipt, changed input conflict, no unauthorized or partial success. |
| Replica set · transactions and resilience | Forced rollback after each write, audit failure, repeat callbacks, unavailable primary, unknown commit and recovery. Isolated simulation of simultaneous allocation and issue guard, duplicate numbers and aborted increments. File stage failure, crash before/after metadata commit, stale cleanup, history hold, concurrent upload and removal. | No duplicate event, number, live leak or silent replay. Known outage yields 503, ambiguous result reconciled explicitly. Test harness never emits real documents. Actual issue test remains a Sales gate. |
| Angular unit | Nested forms, cross-field errors, access denial, disabled fields, dirty guard, pending lock, error mapping, 409 reload and reapply, 401 mutation, 503, lost response, stale tabs, masked replacement and cleanup, preview switches and no counter requests. | Stable view transitions. In-memory secrets cleared. No mutation on read or retry without intent. |
| Browser | Chromium, Firefox, WebKit and Edge, sequentially. Deep links, tenant switching by sign-out/sign-in, protected redirects, session restoration, profile changes, multi-tab conflicts, file access and print styles at 360, 768, 1024 and 1440 px. | Accessible focus and labels, keyboard-only navigation, 200% zoom, no clipped totals, no data bleed. Keep all auth and cookie coordination coverage. |
| Manual owner UAT | Use separate approved synthetic environments matching existing GST and non-GST businesses. Confirm name, profile, outlet, address reuse, logo and signature lifecycle, rate restrictions, preferences, unused versus locked numbering, A4 and both thermal evaluations, payment hints, audit isolation, session expiry and responsive layouts. | Owner records expected/actual, device, safe reference and retest disposition. Existing Atlas businesses remain read-only comparison points unless separately authorized. |
| Security and performance | Audit both dependency modes and graph, new native binary trust, no-store, private path access, rate limits, decoder memory, denial metadata, leaks, settings read and history latency and profile regression. | Sanitized evidence. Compare profile against the prior measured deviation. Approve separate settings budgets before grading. |

### Resource and regression protocol

Use the [final resume evidence](FINAL-RESUME-REPORT.md#fresh-test-evidence), [publication record](GITHUB-PUBLICATION-v0.2.0.md) and [browser guide](FRONTEND-AUTH-GUIDE.md) as historical controls. The baseline was 369 local executions, 351 in the original hosted run, 294 distinct cases and 19 owner UAT cases. Record new totals, distinct cases, retries, engines and skipped or failed steps separately. Do not inflate counts by summing repeated jobs.

1. On the 8 GB host inspect physical RAM, paging and actual Windows committed bytes versus commit limit. Reuse the prior operational guide of 4 GiB free commit to start, 2 GiB sustained, preferably 2 GiB physical available and 20 GiB free project disk. These are planning guardrails. Pause if sustained paging, standby or exhaustion affects reliability.
2. Inventory watchers, approved loopback replica-set and Mailpit. Reuse healthy instances, preserve Docker volumes, use guarded disposable test databases and separate ephemeral media roots. No Atlas URI, admin key or personal data in test contexts. No system changes.
3. Run focused tests then one heavy suite at a time. Backend unit → isolated integration → Angular unit → Chromium → Firefox → WebKit → Edge → CI preflight. Check for leftover processes, resource lows, service health and standby interruptions between suites. Preserve original deadlines and assertions.
4. Run builds and type checks sequentially including Jasmine and browser configs, OpenAPI/traceability, migration dry run in isolated infrastructure, audits, whitespace and secret checks. Record interruption evidence. Repeat only invalidated runs after stabilization, without counting duplicates.
5. Obtain separate permission for hosted verification and any live operations. Demand actual job logs showing approved tooling before every install. Do not assume hosted Edge, test type checks, audit or a new dependency exception. Capture redacted evidence and residual risks.

## Decisions to test in design review

These design examples supplement the [current decision register](BUSINESS-SETTINGS-DESIGN-v0.3.0.md#owner-decision-register). They describe the planned contract only.

| Scenario | Expected design outcome for review | Owner decision |
| --- | --- | --- |
| Two tabs read the same settings revision. One renames the business while the other changes the outlet. | The first accepted edit advances the shared revision. The second receives 409 with no partial outlet or audit write. Reload and explicitly reapply. A business rename refreshes the profile label without invalidating the personal profile version. | D01, D14 · Accept cross-section conflicts in exchange for simpler consistency. |
| A regular seller changes state while the first invoice is being issued. | Both writers contend on the same tenant settings document. If issuance wins, block the change. If settings win, require a fresh draft review against the new registration before posting. Simulate the race without issuing a document in this milestone. | D02 · Define first use, draft treatment and cases requiring specialist review. |
| An owner supplies a negative number accepted by the current Cost pattern or schedules an overlapping rate. | Reject negative rates independently of general cost parsing. Define the unit, maximum and scale before accepting any rate. Use one category identity across successors and reject overlapping intervals. | D02, D03 · Decide rate lifecycle, price-mode precedence and first category creation. |
| An unused format fits the sample but the largest allowed sequence exceeds the reviewed width. | Reject the configuration. Count both separators at their actual width in a three-part format. Preview leaves every counter unchanged. An existing used series stays locked across renames and retries. | D05 · Review full-width capacity. Starting-number overrides remain excluded. |
| An older client sends nested payment text during onboarding. A legacy row contains conflicting text at two levels. | Specify how the request is rejected or phased out before enabling encrypted settings. The migration dry run reports a conflict count without values, makes no change and waits for an approved resolution. A masked hint alone cannot establish whether a lost replacement request succeeded. Define a safe reconciliation method before allowing another submission. | D09, D14 · Decide legacy compatibility, key custody, step-up and mutation receipts. |
| A replacement signature reaches storage but the session is revoked before binding. | Deny binding after revocation, retain the original reference and reconcile the orphan only after checking receipts, active links and historical holds. A stale removal request cannot detach the winner. | D06, D11, D14 · Approve permissions, retention and version preconditions. |
| Required seller or tax details overflow a narrow receipt. | Reflow or reject that width. Never hide required content or shrink it below a reviewed legibility threshold. Check both seller modes and keep Standard A4 available. | D08 · Require 80 mm. Confirm the readability evidence needed before enabling 58 mm. |

## Design review handoff

Owner approved O01–O12 and the [migration](BUSINESS-SETTINGS-MIGRATION-DESIGN.md), [security design](BUSINESS-SETTINGS-SECURITY-DESIGN.md) and [validation matrix](../VALIDATION.md#business-settings-acceptance-matrix) as the implementation baseline. See [current tracker](BUSINESS-SETTINGS-IMPLEMENTATION.md). Prompt 017 verified the BS-GAP-002 runtime correction. Keep legacy data checks and client rollout review as separate gates.

## Atlas migration 006 readiness · 19 December 2026 IST

Review the [017A evidence and maintenance checklist](ATLAS-MIGRATION-006-READINESS.md) before authorizing 017B. Require verified recovery, a writer hold and exact temporary grants before apply. Prompt 018 remains pending.
