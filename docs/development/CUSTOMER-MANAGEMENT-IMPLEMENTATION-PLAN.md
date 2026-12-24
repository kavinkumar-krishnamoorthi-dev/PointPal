# PointPal v0.4.0 Customer Management implementation plan

22 December 2026 IST · Prompt 026 · [Analysis and decisions](CUSTOMER-MANAGEMENT-ANALYSIS-v0.4.0.md) · Baseline v0.3.0

**Prompt 030 · 24 December 2026 IST.** [D01–D08](CUSTOMER-MANAGEMENT-DESIGN-v0.4.0.md#1-decision-register) are owner-approved with safeguards. Prompts 026–029 are approved. See the [tracker](CUSTOMER-MANAGEMENT-IMPLEMENTATION.md), [007 design](CUSTOMER-MANAGEMENT-MIGRATION-DESIGN.md), [backend](CUSTOMER-MANAGEMENT-BACKEND-IMPLEMENTATION.md), [Angular](CUSTOMER-MANAGEMENT-FRONTEND-IMPLEMENTATION.md) and [integrated evidence](CUSTOMER-MANAGEMENT-INTEGRATION-VALIDATION.md). Prior v0.3.0 exceptions expired. See the [security reassessment](DEPENDENCY-SECURITY.md).

## 1. Milestone boundary

The release goal is a usable directory for a verified, onboarded owner. Create, find, inspect, correct and archive a customer without exposing another tenant's records, losing concurrent edits or changing financial history. Retain links from the customer to future work without activating posting or receivables.

Use [FRD §10](../FRD.md#10-customer-management) and the [aligned API](../API-traceability.md#customer-management-design-trace). The approved scope includes email matches, strong GSTIN review, archive and restore, a private customer event stream and receipt lookup. Customer exports and financial processing remain deferred.

| Acceptance boundary | Demonstrate in v0.4.0 if approved | Carry forward |
|---|---|---|
| FR-CUS-01 / AC-CUS-01 | Valid master available through a scoped active lookup. Immutable synthetic buyer fixture survives edits. | Actual invoice selector, buyer snapshot at issue and unchanged historical PDF require Sales. Keep AC open. |
| FR-CUS-02 / AC-CUS-02 | Search, filter, archive, exclude from active lookup, retain detail and activity, restore the original ID. | Sales must reject archived buyers at issue. CSV and Excel exports deferred by D06. |
| FR-CUS-03 / AC-CUS-03 | Define the future query boundary and prove no monetary side effects. | Link actual posted documents, allocations, refunds and credits. Reconcile balances with FR-RPT-02 and UAT-11. |
| CM-11 / FRD §2 | Under D05, display customer profile actions only. | No claim that activity covers financial transactions or fulfills AC-CUS-03. |

## 2. Proposed delivery sequence

| Prompt | Work package | Entry and dependencies | Exit evidence |
|---|---|---|---|
| 026 | Analysis and planning | Closed v0.3.0, existing FR-CUS obligations | Two proposal documents and a consolidated owner decision list. No application or database changes. |
| 027 | Approve scope and align contracts | Owner dispositions on D01–D08 | Versioned FRD, HLD, LLD, DDD, OpenAPI and API trace updates, design decisions and tracker. Resolve conditional fields, legacy records, examples, failure semantics, permissions and deferred tests. Validate references and unchanged unrelated contracts. |
| 028 | Persistence and backend | Approved design, verified baseline, isolated test target | One coordinated implementation across guarded expansion, scoped domain/service logic, APIs, audit and replay protection. Demonstrate migration, tenant isolation, concurrency, rollback and regression tests before enabling any customer writers. |
| 029 | Angular directory and workflows | Stable typed contracts and guarded synthetic backend | List, search, create, view, edit, duplicate review, archive, restore and activity delivered together. Responsive and accessible interaction tests pass with session and conflict handling. |
| 030 | Integrated testing, security review and manual UAT | Complete vertical workflows and synthetic fixtures | Record regression, performance, cross-tenant, accessibility, contract and migration evidence. Correct defects and rerun affected checks. Owner records UAT outcomes and acceptance. |
| 031 | Release review and publication if authorized | UAT accepted, release blockers resolved, current security disposition, explicit publication authority | Finalize notes and validation. Follow the then-approved branch, CI, tag and release policy. Verify results. Database rollout and production deployment remain separate decisions. |

These packages group implementation and tests by dependency. Within an authorized stage, make routine technical choices and fix defects without a separate approval for each file or test. Escalate changes to a business rule, architecture or security boundary. Stop at the requested stage. No proposed prompt authorizes external writes, publication or deployment.

### 027 · Design checklist completed for review

- Keep identifiers CM-01–12 traceable to FR-CUS-01–03, shared requirements, future Sales and Reports. Assign acceptance IDs to additions and track deferred parts explicitly. Record the owner's position on the audit and export departures before changing FRD §2.
- Reconcile the [six planned operations and proposed changes](CUSTOMER-MANAGEMENT-ANALYSIS-v0.4.0.md#5-contract-and-service-design-for-review). Specify response examples, distinct status/error codes, positive versions, clear versus omit, list summaries, key and cursor lifetimes, duplicate proof and loss of a response. Preserve all unrelated YAML aliases and consumers. Document how Angular handles a 401 during a read-only POST.
- Specify private field access by surface, log allowlists, bounded duplicate candidates, normalized search keys and stable sort behavior. Decide the dataset for measuring NFR-03. Record any approved substitute for permission-scoped exports and the review point.
- Derive the 007 manifest from the exact completed 006 inventory. Document compatible historical readers, writers, data checks, query plans, rollback boundaries and strict rejection for ambiguous states. Define representative synthetic upgrade fixtures. No live data inspection is required for design.

### 028 · Backend sequence inside one work package

1. **Protect existing consumers.** Pin prior manifests, checksums and inventory expectations before extending the model. Verify Auth against its existing supported baseline and Settings against exact completed 006 and the proposed successor. Keep strict drift checks. A terminal ledger count alone is insufficient.
2. **Expand safely.** In `backend/src/database/`, plan customer model changes, disjoint shared audit and receipt variants and version-specific indexes. Build status, preflight, dry-run and verify as read-only operations. Check target allowlists, exclusive locking, checkpoints, immutable predecessor state and retry. Rehearse only in isolated synthetic replica sets. Test empty and populated upgrades, interruption, compatible restart, failed preflight without writes and restoration of synthetic fixtures. Do not silently backfill ambiguous data, drop indexes, relax 006 or run migrations on startup.
3. **Implement the master.** In `backend/src/modules/customers/`, use a thin controller, allowlisted DTOs, dedicated query and command services, domain normalization, scoped repository, event projection and receipts. Register business read/write policies. Reuse [authorization rules](AUTHORIZATION-GUIDE.md) and the [Settings transaction pattern](../../backend/src/modules/settings/settings.repository.ts). Do not grant access through Settings permissions.
4. **Verify write ordering.** Authorize in the transaction, check prior receipt, load scoped state and version, validate the resulting record and duplicate decision, perform the conditional mutation, append the safe event and save the receipt. Commit together. Retry transient conflicts through the established transaction boundary. Never retry an unrelated business conflict blindly. A replay must still pass current authorization.
5. **Expose read paths.** Project list, detail, matches and activity separately. Provide an internal tenant-scoped lookup for future Sales, using a caller-supplied transaction session and an explicit active predicate. Test with a synthetic consumer. Do not create a public invoice endpoint, cross-module repository write or balance projection.

### 029 · Angular boundaries

Prompt 029 replaced the placeholder with a [directory](../../frontend/src/app/features/customers/page.ts) and [lazy standalone customer routes](../../frontend/src/app/features/customers/customer.routes.ts) under the existing [business shell](../../frontend/src/app/layouts/business-shell.ts). Keep `authenticatedRoute`, `completedOnboarding` and child guards in [app.routes.ts](../../frontend/src/app/app.routes.ts). Put typed contracts and HTTP calls under `frontend/src/app/core/customers/`. Keep form and view state within the customer feature and current session. Reuse the [auth interceptor](../../frontend/src/app/core/auth/auth-interceptor.ts), [frontend auth guide](FRONTEND-AUTH-GUIDE.md), Settings form/error and activity patterns. Preserve Web Lock coordination and the GET/HEAD-only automatic retry policy.

## 3. Screen specifications

Use the existing [Material theme and PointPal tokens](../../frontend/src/styles.scss), module navigation, notices, input styling and action hierarchy. Use a primary action per task and text alongside status colors. The following labels are proposed for usability testing.

| Route or state | Desktop layout and action | Narrow layout and recovery |
|---|---|---|
| `/customers` | Customers heading and **Add customer**. Toolbar, results, Previous/Next. Semantic table with linked name, masked contact, registration, preferred/inherited tier and status. No balance column. | Single-column cards maintain name as the primary link. Show status in text and move secondary fields below. Avoid whole-card click traps and horizontal page scrolling. |
| Search and filters | Labeled name, phone or GSTIN selector, term, status, registration, supported sort and **Clear filters**. Default to active names A–Z. | Stack controls. Show active filters and a visible Apply action. Cancel superseded requests, reset cursors when criteria change and ignore late responses after navigation. |
| `/customers/new` | Name and registration first, then contact, tax, billing and shipping, preferences and notes. Mark optional fields. **Save customer** and Cancel. | Single-column sections. Reveal GST/state controls when relevant. Do not lose hidden values silently or submit fields that stopped applying. Warn before abandoning unsaved changes. |
| Duplicate review | Show matched reasons, masked candidates and archived labels. Offer **Open existing**, **Review entry** and **Save separately** or **Restore separately** with extra acknowledgement for GSTIN. | Focus the titled dialog, allow Escape to return to the form, restore focus and preserve input. Never preselect the override. Confirm before discarding an unsaved entry. |
| `/customers/:id` | Name, status, **Edit**, **Activity**, secondary Archive action and grouped detail. Distinguish missing, inherited and explicit values. | Stack sections with readable line wrapping. Archive confirmation explains historical access and future selection. Archived details remain readable. Confirm Restore with fresh duplicate review. Composition stays read-only. |
| `/customers/:id/edit` | Reuse create sections. Distinguish omission and removal, require confirmation before replacing shipping data. Save against loaded version. | Inline and summary errors link to fields. Focus first invalid field. Keep unsaved input on recoverable failure and announce success on return to detail. |
| `/customers/:id/activity` | Read-only timeline with localized time, actor label, action, version and field labels. Newest first with cursor navigation. | Compact chronological list. Return to the same customer. No raw values, financial links or personal/security events. |

Declare static `new` before the ID route. Keep query text, duplicate results, drafts and cursor history in memory. On Back, restore the previous list position and criteria only within the same authorized session. After a save or archive refresh stale results. On logout, account change or access loss clear all private state and ignore pending responses.

| Condition | Required interaction |
|---|---|
| Initial empty / no matches | Offer **Add customer** for a genuinely empty active list and a way to inspect archived customers. For filtered searches offer **Clear filters**. Never show empty as a fallback for errors. |
| Loading / saving | Set aria-busy, expose a live status, retain keyboard focus and prevent repeat submits. Display the current query's results only. |
| Validation / conflict | Present safe field errors. On stale version show the latest authorized record alongside the unsaved draft, offer review and explicit reapply. If archived, switch to read-only. Never silently overwrite. |
| Uncertain save / offline / throttled | Explain that the result is unknown, preserve the original intent for deliberate reconciliation and show a support reference. Offer a safe retry for reads. Honor rate limits. No offline queue. |
| Session / denial | Follow existing auth and onboarding redirects. Give the same unavailable detail for missing and foreign IDs. Clear rendered data immediately on identity loss. |

## 4. Acceptance and test matrix

The matrix spans backend, Angular and integrated acceptance. Prompt 028 addresses the server portions of T01–T11 and T13. Each later evidence entry must identify the requirement, fixture, expected result, actual result and any deferred portion. Use synthetic buyer and tax fixtures only. Prompt 029 covers the client paths and T12. Integrated acceptance and owner UAT remain with Prompt 030.

| ID and trace | Test scope | Acceptance example |
|---|---|---|
| T01 · CM-01, CM-08 | Query and browser | Active defaults, archived filter, registration, both name directions, supported search modes and empty results work. Equal normalized names across multiple pages produce each authorized ID once on a stable dataset. Reject oversized limits, altered filters, expired or foreign cursors. |
| T02 · CM-02, CM-04 | DTO, service and browser | Minimal unregistered person and a registered business save and reload. Omitted kind remains absent. Confirm registered individual and unregistered business independence. Reject blank names, controls, malformed contacts, injected operators, unexpected scope and read-only fields. Test Unicode and exact length boundaries. |
| T03 · CM-05, CM-06 | Domain, database and UI | Pair regular/state/GSTIN, reject unsupported states, wrong prefix, bad shape and forbidden identifiers. Cover composition disposition, different seller state, no address, optional PIN, bad PIN, partial block, independent shipping copy and explicit clearing. |
| T04 · CM-03, CM-07 | Service and browser | Preserve unspecified data, clear optional fields, validate merged registration, distinguish zero terms from absence and inherited tier from explicit choice. A business-default change leaves the customer unchanged. Test no-op revision and event policy. |
| T05 · CM-09 | Guarded integration | Archive excludes active selection. Confirm scoped detail and history remain. Restore after duplicate review with the same ID. Test wrong state, stale versions, simultaneous restore and archive/edit races, repeated keys, delete denial and preserved snapshots. |
| T06 · CM-10 | Domain and concurrency | Match normalized names, phones and emails including archived candidates. Require stronger GSTIN review. Exclude self and foreign tenants. Reject changed body, actor, key, ID, operation, version, matches and expired proof. Verify warnings under concurrent independent keys and one auditable override on success. |
| T07 · CM-02, CM-03, CM-09 | Replica-set transactions | Race two edits and edit/archive at one version. Exactly one commits. Repeated identical key gives one mutation and one event. Changed intent conflicts. Drop a response and reconcile. Force audit or receipt failure and assert rollback. |
| T08 · CM-01–11 | Authorization | Real JWTs for two synthetic tenants and distinct outlets. Exercise list, lookup, edit, archive, restore, search, duplicate proof, receipt and activity. Deny scope substitution, disabled membership/outlet, incomplete onboarding, logout, reset, revocation races and missing permission. Confirm missing and foreign lookups match. |
| T09 · CM-11 | Privacy and events | Activity ordered by timestamp and ID survives archive. Check only the approved fields and actor scope. No leakage to personal or Settings feeds. Scan summaries, errors, logs, cursors, caches, browser history and artifacts for synthetic markers. |
| T10 · CM-12 | Integration boundary | No financial collections, counters, stock, seller defaults or sample previews altered by customer commands. Simulated active lookup and immutable buyer projection survive later changes. Record outstanding Sales and Reporting cases separately. |
| T11 · CM-01–12 | Database compatibility | Reject malformed direct writes with strict validators. Cover wrong-target refusal, concurrent runner exclusion, interrupted step recovery, replay, drift, synthetic restore and historical 005/006 compatibility. Verify exact post-upgrade ledger, indexes, validators and preserved rows. |
| T12 · CM-01–11 | Browser and accessibility | Test keyboard-only flow, assistive labels, focus restoration, high zoom and 320 px, tablet and desktop views. Include long multilingual content, validation, duplicate, empty, error, stale edit, slow response, two tabs, session expiry and Back navigation. Target FRD NFR-04 WCAG 2.2 AA. |
| T13 · CM-01, CM-08 | Performance | Inspect query plans on representative synthetic data with tenant skew. Record dataset, workload, tail latency, scan ratios and memory. Compare with the proposed NFR-03 target. Investigate unbounded scans or sort spills before release. |

### Regression and evidence

- Prompt 028 changed the placeholder 404 assertion in [authorization integration](../../backend/test/authorization.integration.test.cjs) to the protected 401 response and retained a separate unknown-route test. Keep [registration isolation](../../backend/test/registration.integration.test.cjs) line 124 and the incomplete-owner [browser redirect](../../frontend/test/browser/auth.spec.cjs) line 415. Signup must create no customer.
- Run the relevant backend and frontend `npm run typecheck`, `npm run build`, `npm run test:unit`, backend `npm run openapi:validate` and `npm run test:integration` in the approved isolated environment. Include opt-in migration, Settings and customer suites explicitly. The default backend Jest patterns cover only top-level matching files. Record separate suites and counts.
- Run Chromium, Firefox and WebKit browser flows with the existing harness and Edge where supported. Include auth refresh, onboarding, personal settings, seller tax and tier, private media, payment protection and synthetic invoice previews. Verify current development and production audits, lock integrity, CI preflight, credential safety, whitespace and scope before release. Report new findings for current disposition.
- For UAT use two synthetic onboarded businesses. Have the owner create and correct both buyer types, compare a duplicate, find by phone and GSTIN, copy then change shipping, override a tier, resolve a two-tab conflict, archive, restore and review activity on desktop and narrow layouts. Record pass, fail, blocked and retest outcomes separately. No live customer data or Atlas automation.

## 5. Status and next instruction

Prompt 026 reviewed the local tag and tree, governing documents, six planned API operations, models, migration dependencies, guard and session behavior, existing UI and test anchors. Only the analysis and plan are deliverables. Documentation checks cover relative links, trace coverage, whitespace, sensitive material and working-tree scope. No build, application test, benchmark, database verification or migration was performed in this planning stage.

The local documentation check resolved all 42 relative link occurrences and verified Markdown table widths, CM-01 through CM-12, FR-CUS-01 through FR-CUS-03, eight decisions and 13 planned test groups. The first pass found abbreviated CM references in the test matrix. Expanded them and reran the check successfully. A sensitive-pattern scan and per-file `git diff --no-index --check` found no issues. `git status --porcelain -uall` showed only these two new files, with no staged changes.

**Current handoff** · Owner approval of 029 initiated integrated validation. Review the [T01–T13 evidence](CUSTOMER-MANAGEMENT-INTEGRATION-VALIDATION.md) and complete [manual UAT](CUSTOMER-MANAGEMENT-MANUAL-UAT.md). The owner approved UAT on 25 December, then authorized 031 and publication of the v0.4.0 pre-release. See the [release gates](CUSTOMER-MANAGEMENT-RELEASE-READINESS.md). External databases and deployment remain unauthorized.

### Revision history

| Date | Prompt | Record |
|---|---|---|
| 22 December 2026 IST | 026 | Proposed grouped delivery stages, UI, acceptance matrix and deferred evidence. |
| 23 December 2026 IST | 027 | Owner-approved safeguards incorporated. Revised T05–T06, restore UX, API and implementation handoff. |
| 23 December 2026 IST | 028 | Owner approved Prompt 027. Local backend, migration, protection and performance evidence recorded. Browser work remains separate. |
| 23 December 2026 IST | 029 | Implemented five guarded routes, typed client, forms, conflict and recovery flows. Local 007 browser coverage uses an isolated schema copy. |
| 24 December 2026 IST | 030 | Owner approved 029. Local integration and regression, dependency review, benchmarks and UAT handoff recorded separately from release acceptance. |
| 25 December 2026 IST | 031 | Local release preparation. Publication remains unauthorized. |
| 25 December 2026 IST | 031 | Owner authorized publication. v0.4.0 pre-release published. |
