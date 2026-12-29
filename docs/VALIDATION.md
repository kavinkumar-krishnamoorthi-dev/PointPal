# Validation

## Prompt 051 release candidate

29 December 2026 IST · v0.7.0 candidate checks passed locally: preflight, audits, builds, 131 backend unit, 96 integration, 174 Angular and 26 browser cases on each of three browsers. Later published. See the [candidate checks](development/PURCHASES-RELEASE-READINESS.md#release-candidate-verification).

## Prompt 051 Atlas upgrade

29 December 2026 IST · Migration 010 applied to the Atlas Sandbox and verified: 10 migrations, 115 indexes, 21 validators and unchanged record counts. No backup, by owner decision. See the [execution record](development/ATLAS-UPGRADE-010-RUNBOOK.md#7-verify).

## Prompt 051 local Atlas preparation

29 December 2026 IST · The runner accepts the Atlas Sandbox for migration 010, tested on local synthetic data only. 210 migration, inventory and purchase tests and 131 unit tests passed, two after a setup correction. No Atlas access. See the [runbook](development/ATLAS-UPGRADE-010-RUNBOOK.md#local-evidence).

## Prompt 044 Atlas upgrade and release candidate

27 December 2026 IST · Migration 009 applied to the Atlas Sandbox and verified. See the [execution record](development/ATLAS-UPGRADE-009-RUNBOOK.md) and the [v0.6.0 candidate checks](development/INVENTORY-RELEASE-READINESS.md#release-candidate-verification).

## Prompt 043 Inventory integration

27 December 2026 IST · Backend, Angular and browser regression passed locally on synthetic data, with 76/76 on each of Chromium, Firefox and WebKit. The three WebKit cases left open by Prompt 042 are closed. The owner accepted the screens. See the [integration record](development/INVENTORY-INTEGRATION-VALIDATION.md).

## Prompt 042 Inventory screens

26 December 2026 IST · Angular 148/148. Chromium 76/76. Firefox 76/76 across grouped runs with reruns. WebKit 73/76, with three open image and timing failures outside the changed code. Local migration 009 only. Type checks and production build passed. No Atlas access. See the [screens record](development/INVENTORY-FRONTEND-IMPLEMENTATION.md).

## Prompt 041 Inventory backend

26 December 2026 IST · Migration 009 and seven inventory operations, local only. 492 tests and one benchmark passed excluding reruns, including 34 new inventory tests. One integration test failed once with an unexplained 503 and passed on every rerun. OpenAPI validation, type check and build passed. No Atlas access and no browser tests. See the [backend record](development/INVENTORY-BACKEND-IMPLEMENTATION.md).

## Prompt 035 Product Management screens

25 December 2026 IST · Angular 139/139. Full browser suite 69/69 on each of Chromium, Firefox and WebKit, local migration 008. Type checks and production build passed. No Atlas access. See the [screens record](development/PRODUCT-MANAGEMENT-FRONTEND-IMPLEMENTATION.md).

## Prompt 034 Product Management backend

25 December 2026 IST · Migration 008 and ten product operations, local only. 451 tests and one benchmark passed excluding reruns, including 43 new product tests. OpenAPI validation, type check and build passed. No Atlas access and no browser tests. See the [backend record](development/PRODUCT-MANAGEMENT-BACKEND-IMPLEMENTATION.md).

## Atlas Sandbox upgrade

25 December 2026 IST · Migrations 006 and 007 applied and verified. The migration and customer suites passed 70/70 locally with the explicit backup waiver. See the [execution record](development/ATLAS-UPGRADE-006-007-RUNBOOK.md#execution-record).

## Atlas upgrade preparation

25 December 2026 IST · [Runbook and evidence](development/ATLAS-UPGRADE-006-007-RUNBOOK.md#local-evidence)

- Guarded 007 Atlas target added. Unit 131/131, migration 28/28 and customer 41/41 passed locally, including four new tests. A synthetic backup, restore and 006 to 007 upgrade succeeded. No Atlas change.

## Prompt 031 v0.4.0 release candidate

25 December 2026 IST · [Results and defect analysis](development/CUSTOMER-MANAGEMENT-INTEGRATION-VALIDATION.md#release-candidate-verification)

- Fresh integration 96/96, migration 28/28, Settings 111/111, preflight 7/7, production build and registry audits passed. Hosted CI browser mode passed 26/26 on each engine after one WebKit onboarding test synchronization fix.
- Hosted CI skips the 34 browser cases that need the isolated local fixture, including all customer cases.
- Hosted CI passed on the branch, [pull request 3](https://github.com/kavinkumar-krishnamoorthi-dev/PointPal/pull/3), main and the `v0.4.0` tag. See the [publication record](development/CUSTOMER-MANAGEMENT-RELEASE-READINESS.md#publication).

## Prompt 030 Customer Management integrated acceptance

24 December 2026 IST · [Integrated evidence](development/CUSTOMER-MANAGEMENT-INTEGRATION-VALIDATION.md) · [Release gates](development/CUSTOMER-MANAGEMENT-RELEASE-READINESS.md) · [Manual UAT](development/CUSTOMER-MANAGEMENT-MANUAL-UAT.md)

- 538 distinct non-browser tests passed: 403 backend, 128 Angular and seven CI preflight. All 60 browser cases passed on Chromium, Firefox and WebKit in one uninterrupted run each. Four earlier browser failures and their corrections remain recorded separately.
- The representative workload completed 7,440 requests with zero errors. All six p95 values fell between 297.9 and 317.6 ms. Three earlier attempts failed during logged Windows standby periods.
- Migration calls ran only in isolated automated fixtures. No Atlas access. Two older empty-namespace 016 scenarios rely on Prompt 028 evidence.
- The owner approved UAT on 25 December without itemized results. The owner accepted the development dependency and host npm findings for the v0.4.0 pre-release only. Assistive technology checks remain open.

## Prompt 029 Customer Management Angular

23 December 2026 IST · [Frontend implementation and verification](development/CUSTOMER-MANAGEMENT-FRONTEND-IMPLEMENTATION.md) · [Delivery tracker](development/CUSTOMER-MANAGEMENT-IMPLEMENTATION.md)

- Strict application, browser-test and Jasmine type checks passed. Production and browserTest builds passed. Initial production size 365.82 kB, up 0.42 kB. The lazy customer route is 49.54 kB raw.
- Karma passed 128/128. All 59 Playwright cases have passing results on each of Chromium, Firefox and WebKit, including ten customer scenarios. The 177 distinct combinations include focused reruns. Chromium originally passed 57/58, then passed both separated scenarios and the full ten-case customer file. Firefox passed 59/59 together. WebKit passed 55/59, then 6/6 in the affected Settings file after a timing interruption. Its cause remains unconfirmed.
- Corrected cross-tab logout navigation and directory cursor retention. Checked post-commit response loss, deliberate retry, conflicts, expired confirmation, archive and restore review, scoped activity, route protection, 320 px reflow and enlarged text. Nine masked synthetic captures are under the ignored frontend/dist/029/ path.
- Browser tests used a verified local 007 schema and terminal ledger copied to empty test namespaces. No source business records copied, no migration execution and no Atlas access. Integrated acceptance and owner UAT remain pending.

## Prompt 028 Customer Management backend

23 December 2026 IST · [Implementation, commands, corrections and measurements](development/CUSTOMER-MANAGEMENT-BACKEND-IMPLEMENTATION.md) · [Tracker](development/CUSTOMER-MANAGEMENT-IMPLEMENTATION.md)

- Local evidence totals 405 passing tests excluding reruns. Jest unit 131, Jest integration 96, migration 006 including onboarding 30, Business Settings and boundaries 111, focused customer cases 36 and representative workload 1. Strict TypeScript and production build passed. No Angular changes or browser tests in this backend milestone.
- Verified isolated 006 → 007 and repeat-apply behavior, interrupted backfill, DDL recovery, malformed writes, rollback and a lost response following commit. Observed 28 application collections and one ledger, 29 automatic and 65 secondary indexes, 13 validators, seven completed migrations and zero pending steps. The synthetic BSON restore rehearsal used a second isolated schema. The distinct Docker archive test was unavailable.
- OpenAPI 3.0.3 passed with 93 operations, 74 paths, 142 schemas and 153 local references. Verified ten implemented customer operations, 30 CM links, 45 structural cases and unchanged unrelated contracts.
- The initial late-page explain showed a blocking sort. The corrected workload exercised all six indexes across 13 plans with no collection scan or blocking sort. Preserve earlier timeout and detail/review budget misses. The standalone rerun measured 7,440 responses with zero errors or timeouts. All six p95 values fell between 325.5 and 344.8 ms. Repeat in integrated acceptance.
- No Atlas access or publication. Owner review precedes Prompt 029. The prior pre-release exceptions below remain historical.

## Prompt 025A security acceptance

22 December 2026 IST · [Owner decision and limits](development/BUSINESS-SETTINGS-RELEASE-READINESS.md#prompt-025a-decision) · [Advisories and controls](development/DEPENDENCY-SECURITY.md#prompt-025a--v030-development-pre-release)

The 176-path candidate matched the Prompt 025 inventory before the acceptance record was added. The two production audits and frontend full audit reported zero. The backend full audit reported exactly ten moderate findings. All ten installed versions matched development-only lock entries. Backend `npm ls glob minimatch tar --omit=dev --all` returned an empty tree. Seven of seven preflight tests passed. Both `--check` runs verified the reviewed locks and the restricted 22.23.5 / 10.9.9 / 7.5.22 toolchain. No code or dependency change followed the 024 test evidence. The acceptance expires with this pre-release. Reassess before the next release and before production deployment.

## Prompt 025 release candidate

22 December 2026 IST · [Release gates](development/BUSINESS-SETTINGS-RELEASE-READINESS.md) · [Milestone UAT approval](development/BUSINESS-SETTINGS-MANUAL-UAT.md)

The release preparation changed documentation and version metadata only. Reused [Prompt 024](#prompt-024-integrated-business-settings) evidence for unchanged application sources, production builds, tests, browser matrix, isolated migration 006 and restore. Owner UAT approval is distinct from the 540 local cases and 687 channel-specific executions. No additional test counts are inferred from reruns.

Fresh checks used Node 22.23.5 and npm 10.9.9. The seven preflight tests and both `--check` gates passed. Both private package manifests match their lock roots. The existing restricted npm distribution remains flagged. `npm.cmd run openapi:validate` passed with 88 operations, 69 paths, 131 component schemas and 131 distinct resolved references. Four focused 018–020B OpenAPI tests passed after adding application version metadata. API version 1.1.0 and the wire contract are unchanged.

Fresh `npm.cmd audit --omit=dev` reported zero for each project. Full audits returned ten moderate backend findings and zero frontend findings. See the [security decision record](development/BUSINESS-SETTINGS-RELEASE-READINESS.md#prompt-025-candidate-review). The local inventory and reachable Git content were checked for private keys, credentials, tokens, complete GSTINs, exports and unapproved files. Reviewed matches were synthetic test inputs, policy descriptions and pre-existing paths or connection handling. Check both tracked and untracked whitespace and recheck the staged tree before committing.

## Prompt 024 integrated Business Settings

21–22 December 2026 IST · [Integration results, commands and defect register](development/BUSINESS-SETTINGS-INTEGRATION-VALIDATION.md) · [Owner checklist](development/BUSINESS-SETTINGS-MANUAL-UAT.md) · [Release gates](development/BUSINESS-SETTINGS-RELEASE-READINESS.md)

BS-01 through BS-11 have passing local regression evidence across 540 distinct cases and 687 channel-specific executions. This includes 491 non-browser cases and 49 browser scenarios in Chromium, Firefox, WebKit and Edge. The first Chromium pass had two media failures. Its isolated preferences rerun passed 7/7. The new route test required a YAML traversal fix. No assertion, security threshold or timeout was relaxed. Counts exclude repeats, parent suites and separately measured benchmark requests.

Production builds, strict frontend configurations, backend type checks, local CI preflight and OpenAPI validation passed. Both production audits returned zero findings. The two development audits retain 23 moderate affected packages in total. The restricted hosted tooling risk remains separate. See [measured p95 and load limitations](development/BUSINESS-SETTINGS-INTEGRATION-VALIDATION.md#performance). Only synthetic loopback data was used. Owner UAT and release decisions remain pending. Atlas migration 006 is deferred.

## Prompt 023B thermal validation

21 December 2026 IST · [Acceptance guide](development/BUSINESS-SETTINGS-THERMAL-VALIDATION.md) · FR-BS-07 and FR-BS-11 · T07 and T11. Local synthetic fixtures only. No Atlas connection, API contract change, new dependency or printer integration.

### Reproduction

Use Node 22.23.5, the existing built test backend and the isolated loopback migration 006 harness described under [023A](#prompt-023a-invoice-payment-and-activity). In `frontend`, run `npm.cmd run typecheck`, `tsc --noEmit -p tsconfig.spec.json`, `tsc --noEmit -p tsconfig.browser-test.json`, `npm.cmd run test:unit`, `npm.cmd run build` and `ng build --configuration browserTest` using the installed local binaries.

Run `node test/browser/run.cjs --reporter=list thermal.spec.cjs preferences.spec.cjs --grep 'Thermal validation|A4 and thermal samples'` sequentially. Set `POINTPAL_BROWSER_ENGINE` to chromium, firefox and webkit in turn. Use chromium with `POINTPAL_BROWSER_CHANNEL=msedge` for Edge. The run used the isolated 016 and 020A settings from 023A and `POINTPAL_SETTINGS_SHOTS=1` for synthetic captures. In `backend`, run `npm.cmd run openapi:validate` and, with `NODE_ENV=test`, `POINTPAL_016_ISOLATED=1` and `POINTPAL_017_ISOLATED=1`, run `node --test --test-concurrency=1 --test-name-pattern="onboarding defaults" test/020b/invoice-history.test.cjs`.

### Final local evidence

| Check | Result |
|---|---|
| Type checks and builds | All three TypeScript configurations passed. Browser build 9.873 s. Production build 7.714 s, 365.40 kB initial and 99.27 kB estimated transfer. No budget change. |
| Angular | 116/116 in Chrome Headless, 1.574 s including six new pagination cases. |
| Focused Playwright | 16/16 across four runs of four cases each. Chromium 24.6 s, Firefox 32.0 s, WebKit 28.1 s and Edge 21.1 s. |
| Settings integration | 1/1 in 6.76 s. Both permitted templates round-trip. Unsupported `thermal-58` and custom IDs returned HTTP 422. |
| Contract | OpenAPI 3.0.3 passed. 88 operations, 69 paths, 131 schemas and 131 distinct resolved references. |

[Browser checks](../frontend/test/browser/thermal.spec.cjs) use synthetic settings flags on the read response. The separate existing workflow verifies a real isolated preference save and zero invoices, movements, counters and payments. Preview interaction made no API or font requests. [Pagination tests](../frontend/src/app/features/settings/invoice-preview.spec.ts) cover text reconstruction, grapheme boundaries, item order, continuous mode and one closing block.

- A4 passed at 186 × 273 mm. The maximum inter-state fixture used 25 item pages, one summary and four terms pages. Totals and signoff stayed together. The final footer was reachable.
- 80 mm passed at 72 mm. A 200-item continuous roll and 58 simulated blocks including closing text were checked. The block count describes this stress fixture only.
- The 58 mm feasibility test at 48 mm passed in stacked form at 9 pt. It needs more vertical space. It remains disabled and outside the contract.
- Screen checks covered 320, 360, 768, 1024, 1280 and 1440 CSS pixels, 200% root text at 720 px and 2× CSS zoom. Print-media emulation restored physical CSS widths and removed the editor. Inspected synthetic captures under ignored `frontend/dist/023b` for right edges, digits, signatures, Tamil and Devanagari. Browser toolbar zoom, physical printers and specialist statutory approval remain separate.

### Findings and reruns

Initial width runs passed 3/3 in Chromium and 3/3 in WebKit. Firefox reported inline box clipping in 3/3 cases. Explicit inline blocks gave the number and numeric values measurable bounds. HSN stays with its code. Firefox passed 3/3 on rerun. The next four-browser pass was 16/16, but visual review showed that the 1280 px editor viewport hid the right edge of A4 totals at actual size. Moving side padding to the controls gave the page the full frame. Added frame and mobile edge assertions, rebuilt and repeated all four focused runs. The first Firefox run after this change passed 2/4. The 72 mm capture exceeded the 45 s timeout and the next synthetic signup returned a non-success response before 48 mm checks. The reason for the interruption was unconfirmed. Repeated the same tests against a fresh isolated fixture. The final 133 test executions exclude preliminary runs and prior milestone evidence. No tolerance or timeout was relaxed.

## Prompt 023A invoice payment and activity

21 December 2026 IST · [Frontend implementation](development/BUSINESS-SETTINGS-INVOICE-PAYMENT-ACTIVITY-FRONTEND.md) · T02, T07–T10, T12–T13 and the initial T11 browser surface. No backend application, dependency, schema or OpenAPI changes. The prior backend regression count is excluded.

Run the frontend type checks and builds listed under [Prompt 021](#prompt-021-angular-settings). In the isolated loopback migration 006 harness, set `POINTPAL_016_ISOLATED=1`. For full image coverage also set `POINTPAL_020A_ISOLATED=1` and point `POINTPAL_020A_TEST_ROOT` to a dedicated test directory provisioned per the [private storage guide](development/BUSINESS-SETTINGS-MEDIA-IMPLEMENTATION.md) and [fixture naming guard](../backend/test/020a/fixtures.cjs). Both media cases skip without this explicit opt-in. The [Nest test harness](../frontend/test/browser/backend.cjs) supplies independent payment material in memory only. Each invocation verifies a fresh random synthetic namespace on the dedicated local replica set. No Atlas or ordinary application database access.

Run `node test/browser/run.cjs --reporter=list` for each `POINTPAL_BROWSER_ENGINE` value chromium, firefox and webkit. Add `preferences.spec.cjs` for the focused suite. Chromium also used `POINTPAL_SETTINGS_SHOTS=1`. Traces, automatic failure screenshots and video stayed off. Manual inspection covered the 42 ignored synthetic images under `frontend/dist/023a`, including 320, 360, 768, 1024 and 1440 px, enlarged root text, validation, conflict and keyboard dialogs. Capture guards reject filled protected fields or visible signature images. Actor identifiers are masked. No claim of WCAG or printer certification.

| Check | Local result |
|---|---|
| Strict TypeScript and Angular templates | Application, Jasmine and browser configurations passed. The browser bundle built in 7.260 s. |
| Angular | 110/110 including 32 new cases, Chrome Headless 1.392 s. |
| Production | 6.319 s, 364.47 kB initial, 98.96 kB estimated transfer, up 0.91 kB initial from 022. No budget configuration change. |
| OpenAPI | Backend `npm.cmd run openapi:validate` passed for 88 operations, 69 paths, 131 schemas and 131 distinct resolved references. |
| Full browser runs | Chromium 44/45 in 3.3 min, Firefox 45/45 in 4.0 min, WebKit 44/45 in 3.6 min. The existing 25 Authentication and Personal Account, six 021 and seven 022 workflows passed in every engine. |
| Final focused 023A runs | Chromium 7/7 in 1.0 min, Firefox 7/7 in 1.1 min, WebKit 7/7 in 1.0 min. All 21 passed. |

The 114 previous-workflow passes came from the full matrix. The final focused runs use the revised Business Activity refresh logic, explicit payment response checks and updated test synchronization. Excluding repeats, 110 Angular and 135 browser cases passed across these runs.

The new workflows check immutable attachment history and dependent visibility, unauthenticated and missing-proof signature denial, single and 200-item synthetic examples, precise integer-paise words, encrypted payment envelopes, independent removals, hidden destinations, safe receipt recovery after a lost bank response, cross-tab conflicts and 26 redacted events across a cursor boundary. The sample test confirms zero Settings calls during preview and zero scoped invoice, movement, payment or counter records. Angular cases cover proof expiry, session and URL cleanup, stale responses, draft isolation and verification purposes.

Development exposed a disabled removal form with no editable controls, a missing file-input label and an editor reset that depended on object identity. Removal now validates explicit intent, the hidden picker is labelled and confirmed saves reset private drafts even if a projection object is reused. The full Chromium run missed the logo save acknowledgement. The test now checks the PUT response and canonical GET separately. WebKit's bank scenario reached the test deadline without identifying the exact step. The test now checks focus before and after cancellation and intercepts only the intended PATCH for response loss. No assertion or timeout was relaxed.

## Prompt 022 fiscal Settings

20 December 2026 IST · [Angular implementation](development/BUSINESS-SETTINGS-TAX-FINANCIAL-NUMBERING-FRONTEND.md) · T03, T05, T06 and applicable T12 and T13 cases. Local Angular, Material and CDK 22.3.3, TypeScript 6.0.3, Node 22.23.5 and Playwright 1.65.2.

Use the frontend type, build and isolation commands under [Prompt 021](#prompt-021-angular-settings). For the focused run use `node test/browser/run.cjs fiscal.spec.cjs --reporter=list`. The final matrix used `node test/browser/run.cjs --reporter=list` sequentially in all three engines with `POINTPAL_016_ISOLATED=1`, a fresh migration 006 namespace per run and isolated loopback MongoDB and Mailpit. No Atlas access. Only the dedicated test containers were stopped after the browser runs. Backend application code was unchanged. The earlier backend suite is excluded from these counts.

| Check | Observed result |
|---|---|
| TypeScript, Angular templates | App, Jasmine and browser TypeScript checks passed. Strict production and browser builds passed. |
| Production bundle | 363.56 kB initial, 98.82 kB estimated transfer, 7.231 s build. Up 0.77 kB from 021. No budget configuration changes. |
| Angular unit | 78/78 in Chrome Headless including 29 new cases. Three consecutive full passes after fixture isolation in 1.396, 1.145 and 1.182 s. |
| Chromium | 38/38 in 1.7 min |
| Firefox | 38/38 in 2.5 min |
| WebKit | 38/38 in 2.1 min |
| OpenAPI | Backend `npm.cmd run openapi:validate` passed. 88 operations, 69 paths, 131 schemas and 131 distinct resolved local references. |

Each engine ran 25 Authentication, onboarding and Personal Account scenarios, six prior Settings scenarios and seven new fiscal scenarios. Total 114 browser and 78 unit executions, excluding reruns. Persistent assertions cover both registration states and addresses, financial defaults, exact rate strings, predecessor identity, exclusive retirement and series formats. Synthetic history and consumed counters arriving during edits caused real refusals. Dropping a committed numbering response recovered the receipt with one write. Preview and save left counters empty. The cross-tab test changed the shared version during verification. A separate simulated 401 required sign-in with zero protected writes.

The initial focused Chromium run exposed missing reactive form submit wiring in the verification dialog. After the fix 7/7 passed in 30.5 s. A later Angular run passed 77/78 when the route spec inherited signed-out state. It now supplies a fresh session and still asserts exactly one Settings read. No timeout or assertion relaxation.

With `POINTPAL_SETTINGS_SHOTS=1`, Chromium captured 37 synthetic images under ignored `frontend/dist/022`. Rendered review included registration, address editing, list, creation, retirement, financial settings, numbering, verification, field errors and conflict feedback. Checks covered 320, 360, 768, 1024 and 1440 CSS pixels, 200% root text at 720 px, control fit, keyboard dismissal and focus return. Manual screen reader, full browser zoom and owner acceptance remain separate. No WCAG certification is implied.

## Prompt 021 Angular Settings

20 December 2026 IST · [Frontend foundation](development/BUSINESS-SETTINGS-FRONTEND-FOUNDATION.md) · T01, T04, applicable client cases from T13 and Authentication regression. Local Angular, Material and CDK 22.3.3, TypeScript 6.0.3, Node 22.23.5 and Playwright 1.65.2. No dependency, backend application, schema or wire changes.

From frontend, run `npm.cmd run typecheck`, `.\node_modules\.bin\tsc.cmd --noEmit -p tsconfig.spec.json`, repeat for `tsconfig.browser-test.json`, then `npm.cmd run test:unit` and `npm.cmd run build`. The browser build uses `.\node_modules\.bin\ng.cmd build --configuration browserTest`. In a fresh loopback MongoDB rs0 and Mailpit project with the built local backend, set `POINTPAL_016_ISOLATED=1`. For each `POINTPAL_BROWSER_ENGINE` value chromium, firefox and webkit run `node test/browser/run.cjs`. Append `settings.spec.cjs` for the focused suite. Each invocation creates and checks a random synthetic namespace through the 016 helpers before starting the test API. Without explicit isolation the existing 005 auth harness omits Settings tests.

The tests read persisted profile and outlet data, check independent V/O increments and unchanged outlet ID, force a real 409 during address copy, and verify receipt reconciliation after losing the committed response. Synthetic HTTP faults cover read failure, session rejection and nested validation. The Angular suite also checks duplicate suppression, key reuse on deliberate retry, scope loss and stale response rejection. OpenAPI validation from backend passed with 88 operations, 69 paths, 131 schemas and 131 distinct local references.

| Check | Observed local evidence |
|---|---|
| Strict TypeScript and Angular templates | Application, Jasmine and browser configurations passed. Production build completed in 6.622 s with a 362.79 kB initial bundle. |
| Angular unit | 49/49 in Chrome Headless, including 14 new Settings cases. |
| Full Playwright runs during development | Chromium 31/31, Firefox 31/31, WebKit 29/31. All 25 existing Authentication, onboarding and Personal Account cases passed in each engine. WebKit caught focus restoration and ran a new nested validation assertion against the earlier bundle. |
| Copy regression | A later Chromium timeout recurred when run alone. The test now waits for the destination's own identity field before targeting address inputs shared between screens. Three consecutive isolated Chromium copy runs passed in 19.2 s. No timeout increases. |
| Final focused Settings runs | Chromium 6/6 in 19.6 s, Firefox 6/6 in 28.1 s and WebKit 6/6 in 23.0 s. All 18 passed with the corrected browser bundle and final assertions. The 75 existing regression passes above came from the earlier full runs. |

All 36 State/UT display entries matched the onboarding catalogue. The credential review traced two synthetic fixture matches to the original tracked auth tests. Screenshots remain ignored. Only the two test containers created for this stage were stopped, retaining the synthetic MongoDB volume.

Review found duplicate field IDs, a redundant initial read, poor header contrast, a WebKit focus difference and missing nested field paths. Fixes include explicit input IDs and dialog return focus, deduplicated loading, mobile module navigation, relative type sizing and allowlisted validation paths. Both editors were inspected in Chromium at 360, 768, 1024 and 1440 CSS pixels, including mobile loading, errors and the discard dialog. Tests also check 320 px profile reflow, 200% root text sizing and keyboard operation. This is partial accessibility evidence. Manual browser zoom, assistive technology and owner acceptance remain separate. No Atlas or hosted workflow ran.

## Prompt 017 · 19 December 2026 IST

[Local profile, outlet and security evidence](development/BUSINESS-SETTINGS-PROFILE-SECURITY-IMPLEMENTATION.md) lists commands, timing, corrections and isolation. Fresh results were 8 focused unit, 20 focused integration/security, 31 Prompt 016 regression, 131 existing backend unit and 96 existing integration executions. Total 286 passed, including the 016 validator parent. No skips. Typecheck, build, OpenAPI 3.0.3 and trace checks passed. Counts remain 88 operations, 69 paths, 131 schemas and 131 distinct local references.

T01, T04, T09, T12, T13 and the onboarding parts of T08/T14 have local backend evidence. Verified secured profile and single outlet, concurrent V/O checks, tenant history and tied cursors, keyed replay and conflict, authorization races, family-scoped replacement and consumption with rollback, connection recovery and final 006 restore. BS-GAP-002 runtime closure passed for synthetic GST and non-GST on both 005 and 006. The browser already submits the supported preset. No browser, hosted CI or Atlas run. Remaining features and full end-to-end acceptance stay planned.

## 015 design checks · 19 December 2026 IST

**Draft evidence only.** The installed backend/scripts/validate-openapi.cjs passed on both the main baseline and the revised OpenAPI 3.0.3 contract. Operations 83 → 88, paths 66 → 69, component schemas 109 → 131 and distinct local references 96 → 131. All local references resolve. Operation IDs are unique and method/path pairs agree with the trace. Five settings operations were revised, six added and one unimplemented PDF preview removed. No runtime code changed.

Compared the parsed baseline and revision, including all 77 other operation definitions apart from the onboarding correction annotation. OnboardingCompletion now excludes nested paymentDetails in the draft. Template remains available to existing invoice reads. The first draft exposed that dependency through a failed reference check. Restoring the shared schema resolved it. Checked all eleven planned Settings operations for security, request bodies, idempotency headers, status families, shared errors and private cache headers. A local AJV shape check passed 38 synthetic positive and negative cases for section unions, versions, thermal selection, number formats, rate bounds, receipt fields, payment redaction and the onboarding exception. Format plugins were disabled for the shape check. Business rules, authorization, actual privacy and transaction behavior require later tests.

Cross-checked the eleven FR-BS requirements, seventeen decisions, six findings, fourteen stages and sixteen test groups. Reviewed the DDD BSON dictionary, index totals, validator deltas and 006 dependency order against the source and historical inventory. No database validator, migration, Atlas connection, application build or regression suite was run. Local Markdown links, fragments, tables and whitespace passed. Credential and sensitive-pattern checks found no unresolved hits after distinguishing numeric limits, CI run IDs and header documentation. Pattern checks cannot establish absence of all sensitive information. The initial untracked analysis is unchanged. No application, workflow, manifest, lockfile or release change.

## 013-FINAL-MERGE · 18 December 2026 IST

[PR #1](https://github.com/kavinkumar-krishnamoorthi-dev/PointPal/pull/1) merged as `c28e6c884cbd36a472fe6f252c4c4ee04e58819d` with the feature tree unchanged. Both the PR and the [initial main run](https://github.com/kavinkumar-krishnamoorthi-dev/PointPal/actions/runs/50126774676) passed 351/351 executions each. The [publication record](development/GITHUB-PUBLICATION-v0.2.0.md) separates these runs from the local 369/369 and manual 19/19. All three npm installations in each hosted run passed preflight. PP-CI-001 is closed. The final documentation revision still requires its own hosted run before tagging.

## 013-FINAL-RESUME · 17 December 2026

**Local candidate passed.** The [resume report](development/FINAL-RESUME-REPORT.md) records 369/369 executions across 294 distinct cases. Both focused retries and post-cleanup repeats are excluded. All builds, type checks, 83 operations, 66 paths, 109 schemas, 96 distinct local references, traceability and migration dry run passed. Production audits remained clean. The same 23 moderate development findings remain accepted. Atlas matched the private UAT baseline and services returned to readiness. The publication inventory contains 181 files. PP-ENV-001 and PP-SEC-001 are closed. PP-CI-001 passed locally. Actual hosted verification awaits publication.

## 013-FINAL-UNBLOCK · 17 December 2026

**Blocked on sustained commit headroom.** [Resource and publication review](development/FINAL-VALIDATION-UNBLOCK-REPORT.md) records seven passing npm preflight tests, two successful check-only invocations, workflow structure checks and the complete GSTIN exclusion scan. The earlier 362 executions and 19/19 owner UAT remain historical evidence. The seven additional tests alone cannot establish a new candidate total. The two earlier integration timeouts remain under investigation. No test deadline was changed.

## 013-ATLAS-REMEDIATION · 17 December 2026

**Passed for development.** [Recovery and diagnostic evidence](development/ATLAS-RECOVERY-REMEDIATION.md) supersedes the remediation hold below. The guarded loopback fault test verified unavailable startup, 503 to 200 readiness recovery without restart, independent liveness, two further outages, interrupted lease recovery, stale settlement rejection and no replay of the failed signup.

- 131 backend unit, 96 local replica-set integration and 35 Angular unit tests passed. All 25 browser workflows passed on Chromium, Firefox, WebKit and Edge. The final matrix totals 287 distinct tests and 362 passing executions, up from 350. This excludes interrupted and repeated runs. The report preserves the Windows memory interruption and Firefox timeout history.
- Both builds, backend and frontend type checks, OpenAPI and exact traceability passed. The contract has 83 operations, 66 paths, 109 schemas and 96 distinct local references. The local migration dry run found zero blockers. Production dependency audits returned zero findings. Full audits still report five frontend and 18 backend moderate findings.
- After the controlled development restart, liveness and both readiness paths returned 200. Mailpit HTTP and SMTP passed. All three members passed TLS and discovery. Runtime scope, projected records and approved schema matched across the restart. There were no pending initialization operations or unexpected worker failures. No Atlas fault injection, schema change or synthetic registration ran.
- The earlier owner UAT remains 19/19. No clean dependency installation, hosted run, publication or deployment occurred.

## 013-ATLAS-DIAGNOSTICS · Final release investigation · 17 December 2026

**Remediation required.** See the [incident timeline, evidence and recovery tests](development/ATLAS-CONNECTIVITY-DIAGNOSTICS.md). The API previously remained disconnected after fresh clients could reach Atlas. Source and build inspection confirmed the missing initial retry. An isolated disconnected Mongoose read reproduced the worker’s `unclassified` category. The historical HTTP route, exception, transaction outcome and relationship to the poll remain unknown.

Fresh liveness, readiness and Angular proxy checks passed. Mailpit HTTP and SMTP responded. Three members passed DNS discovery, TCP, TLS and replica-set checks. The runtime identity and scope matched. The probe returned all 57 checkouts. Both tenant configurations, their owners and completion events matched the GST verification below. The schema matched all 29 collections including the ledger, 86 indexes, nine validators and migrations 001–005 with zero pending operations.

No service was restarted or database record changed during this review. The owner’s 19/19 UAT and prior 350/350 regression are existing evidence. Candidate tests, builds, audits and hosted checks were not rerun. The [development acceptance](development/RELEASE-ACCEPTANCE-v0.2.0.md) records the approval scope.

## 013-GST-VERIFY · 17 December 2026

**Passed.** The owner completed a separate GST retest. The [final result](development/MANUAL-UAT.md) remains 19/19. This supersedes the 16 December persistence discrepancy while retaining that snapshot below. No test account, application write, migration or schema change was made by the verifier.

| Read-only check | Result |
| --- | --- |
| Application | Backend liveness, direct readiness and Angular proxy readiness returned 200. The active API had connections to all three Atlas members. Mailpit HTTP returned 200 and SMTP greeted with 220. |
| Runtime | The permanent identity authenticated against the pinned Sandbox with database-scoped grants. All three TLS 1.3 certificate chains and hostnames verified. SRV, TXT, replica set and primary matched. |
| Snapshot | An explicitly aborted read-only snapshot counted two users, two active completed tenants, two owner memberships, two active outlets, two settings documents and two onboarding completion audits. The two owners were distinct, verified and active. Each tenant ID linked exactly one owner membership, outlet and settings document. Both signup and completion actors and targets matched the owner and tenant. Each audit showed the transition to complete and matched the saved version. |
| GST retest | One regular registration, wholesale tier, valid 15-character GSTIN structure and matching business State/UT code. Both business and outlet had required Indian address fields, recognized State/UT codes and valid six-digit PIN format. These are PointPal format checks only. No external GST registration or postal lookup was performed. |
| Original business | One unregistered retail tenant with GSTIN absent. Its distinct settings and outlet remain at version 2. Their last-update timestamps coincide with its original onboarding and precede creation of the GST tenant. This supports preservation without a previous field-by-field snapshot. |
| Shared settings | Both businesses passed the completion validator with required PINs. Each stores INV and CN prefixes, INR, Asia/Kolkata and Standard A4. April–March is fixed by the [onboarding design](development/BUSINESS-ONBOARDING-GUIDE.md) and shown in the wizard. There is no per-tenant financial year field. |
| Inventory | Compared live namespaces, collection options, validators, ordered index keys and constraints, and ordered ledger entries with the approved plan in memory. Found 28 application collections, one ledger, 29 automatic plus 57 secondary indexes (86 total), nine strict validators, migrations 001–005 applied and zero pending operations. The 19 deferred validators remain prerequisites for writes in their modules. |

The earlier submission outcome is unknown. The current GST signup and completion occurred after service recovery. The previous 350 passing regression executions and dependency audits were not rerun for this read-only review. See the [release acceptance report](development/RELEASE-ACCEPTANCE-v0.2.0.md).

Git whitespace checks and the eight-document link and formatting review passed. The scan found no configured secrets or selected credential patterns in 169 working files or 523 local Git objects, and no full GSTIN patterns in the reviewed documents. The runtime environment file remained ignored and untracked. HEAD and staging were unchanged. Only the eight requested documents changed.

## Authentication UAT closure · 16 December 2026

**Owner evidence.** [All 19 manual checks passed](development/MANUAL-UAT.md) with no final observations. Round 1 remains recorded as 15 passed, one failed and three pending. PP-AUTH-001, PP-AUTH-002 and the active PP-INFRA-001 incident are closed. See the [dispositions](development/UAT-DEFECT-REPORT.md) and [release acceptance report](development/RELEASE-ACCEPTANCE-v0.2.0.md).

**Prior automation.** The latest regression passed 350/350 executions (120 backend unit, 95 integration, 35 Angular unit and 25 each in Edge, Chromium, Firefox and WebKit). Closure did not rerun those tests, builds, installs, benchmarks, migrations or hosted CI.

| Fresh check | 013-UAT-CLOSE result |
| --- | --- |
| Readiness | Direct liveness and readiness, proxied readiness, login and recovery HTTP routes returned 200. Mailpit HTTP 200 and SMTP 220. The restarted API had nine database sockets across the three Atlas members and no repeated database or poll failures in the inspected logs. |
| Atlas | Pinned TLS 1.3 and hostname verification passed on all three members. Replica discovery and database-scoped runtime identity matched. Exact metadata matched the migration plan with 28 application collections plus the ledger, 29 automatic and 57 secondary indexes, nine strict validators and 001–005 applied. The 19 deferred collections remained empty. |
| Owner data | One verified owner linked to an active membership, completed non-GST tenant, outlet and settings. One completed reset audit, zero replay audits, zero unfinished outbox jobs and no retained delivery secrets. |
| GST reconciliation | The owner confirmed a separate GST submission to this Sandbox. Independent read-only snapshots counted one tenant and one settings document in total, zero regular and zero composition registrations, one signup, one verification and one onboarding completion. No records for another tenant appeared in the checked related collections. The GST business cannot be confirmed. No database repair, account creation or deletion was attempted. |
| Dependency audits | Both npm production audits exited 0 with zero entries. Full audits exited 1 with five frontend and 18 backend moderate package entries. No high or critical project entries. Normal user npm 11.14.1 bundles tar 7.5.13. Node distribution npm 10.9.9 bundles tar 7.5.22. These are separate from project lockfiles. |
| Repository | Read-only listing of origin found zero heads and tags. Git whitespace checks passed for the working tree and index. All nine review documents passed local link and whitespace checks. No configured credential or selected secret-pattern matches among 169 working files and 514 Git objects scanned. No sensitive file-path hits. The runtime environment file was ignored and untracked. Nothing staged. Pattern scans cannot rule out every secret. |

## Earlier verification history

The original v0.2.0 preflight rechecked both dependency trees and audits, strict TypeScript projects, OpenAPI, exact traceability and the development migration ledger. The [release preparation record](development/GITHUB-RELEASE-PREPARATION.md) preserves the earlier 296-execution baseline.

## Authentication documentation amendment

- OpenAPI 3.0.3 parses as strict YAML with unique mapping keys. It has 82 operations, 65 paths and 106 component schemas, up from 79, 62 and 104 respectively.
- All 93 distinct local references resolve. Operation IDs are unique, and all 82 method/path pairs match API traceability.
- Targeted checks covered auth POST success responses, browser CSRF headers, JWT expiry, signup payload and password limits, numeric profile and onboarding versions, and preservation of non-auth path definitions.
- The FRD, HLD, LLD, DDD and OpenAPI were reviewed together for the onboarding gate, conditional fields, session and token lifetimes, replay handling, revocation and email delivery lifecycle.
- A static check found duplicate `lines` entries in the existing `invoicesInput` and `purchasesInput` required lists. These are unchanged from the baseline. Full OpenAPI conformance validation remains pending.
- This stage made documentation and contract changes only. Runtime tests, migrations, Mailpit and CI changes are pending implementation.

## Revision history

- Foundation baseline. Static checks recorded 28 collection models, 79 operations, 62 paths and 104 schemas with resolved local references. Runtime checks were pending in the authoring environment.
- 2026-12-08. Updated counts and recorded authentication contract checks and existing conformance findings.
- 2026-12-08. Recorded Prompt 003 implementation verification below.
- 2026-12-08. Recorded Prompt 004 signup, onboarding and dependency review.
- 2026-12-08. Recorded Prompt 005 verification, resend, and outbox worker results.
- 2026-12-08. Recorded Prompt 006 login, refresh rotation and logout verification.
- 2026-12-09. Recorded Prompt 007 password recovery and credential revocation verification.
- 2026-12-09. Recorded Prompt 008 Bearer authorization, onboarding and tenant isolation verification.
- 2026-12-09. Recorded Prompt 009 Angular authentication and browser verification.

## Prompt 003 infrastructure results

| Check | Executed result |
|---|---|
| Environment | Windows, Node 22.23.5, npm 10.9.9, Angular 20.3.36, NestJS 11.2.12, Mongoose 8.24.12. Local MongoDB reported writable `rs0`. |
| Installation and compilation | Both tracked lockfiles passed `npm ci`. Angular and NestJS builds and TypeScript checks passed. |
| Backend tests | 17 unit tests and 7 integration tests passed. Integration used `pointpal_test` on the local replica set. The checks covered transaction commit and rollback, migration idempotency, BSON schema validation, plaintext exclusion from outbox persistence, liveness, ready and disconnected cases, and SMTP receipt. |
| Development migration | Dry run had no incompatible records and no missing indexes. Applied migration 001 to nine collections after test validation. The original 28 collections contained zero records at verification and remained unchanged. The only new collection and index were `_pointpalMigrations` and its implicit `_id` index. |
| Startup | The built API started against `pointpal_dev`. Liveness, readiness and Swagger returned 200. The integration suite also confirmed 503 on database disconnect while liveness continued to return 200. |
| SMTP | Native Mailpit v1.34.0 with loopback-only bindings accepted the synthetic integration and smoke messages. Both were retrieved through its API. Docker was unavailable on the local execution host. |
| Argon2id | 19,456 KiB, 2 iterations, parallelism 1. After warm-up, 12 local samples each gave median hash 67.3 ms and verification 80.5 ms. These measurements are for this Windows environment. |
| OpenAPI | OpenAPI 3.0.3 conformance passed via Swagger Parser. 83 operations, 66 paths, 106 schemas and 93 local references. Required lists, operation IDs, security scheme references and traceability passed. The two baseline duplicate required entries were corrected. |
| Dependency audit | A targeted Nodemailer upgrade removed the backend high finding. The final scan reported 18 moderate findings in the backend test tooling chain. The unchanged frontend tree reported 10 moderate and 1 high. No forced audit upgrades were applied. |
| Hosted CI | Configured deterministic installs, builds, type checks, backend tests and OpenAPI validation. The GitHub-hosted Compose run has yet to execute. |

## Prompt 004 signup and onboarding results

- 42 unit tests and 18 replica-set integration tests passed, including the 24 existing infrastructure tests. All write tests targeted `pointpal_test`. The read-only development preflight confirmed migration 001, nine validators and the unique normalized-email index.
- HTTP signup returned the documented 200 acknowledgement and no-store header, rejected unexpected fields and hostile browser Origin, and returned 429 on the sixth attempt from one connection IP despite varied forwarding headers.
- The eight records were linked and committed together. The stored token hash matched the decrypted outbox secret, with no plaintext token in persisted records or the response. The outbox expiry matched the 24-hour token expiry. HTTP signup sent no SMTP message.
- Concurrent signup produced one registration. Faults at settings and audit writes rolled back the staged records. A driver transaction retry committed one logical registration. Completion rejected invalid and stale writes, reverted updates on an audit failure, and produced one winner under concurrency.
- Onboarding service tests used controlled owner contexts. Tenant and outlet substitution were rejected. Both onboarding HTTP routes returned 401. Verification, resend, login, refresh, logout and recovery were unavailable. Authorized HTTP tests remain pending until Prompt 008.
- Angular and NestJS builds passed. OpenAPI 3.0.3 conformance passed with 83 operations, 66 paths, 106 schemas and 93 local references. The signup contract now documents a generic 200 for valid duplicates.

### Dependency review

- Frontend `tar@7.5.24` is a development dependency through Angular CLI 20.3.43 and `pacote`, including its `node-gyp` path. It is absent from the browser runtime dependency tree. Affected advisories include [GHSA-mhqm-9wj8-w7r4](https://github.com/advisories/GHSA-mhqm-9wj8-w7r4), [GHSA-25mm-r35j-6hgm](https://github.com/advisories/GHSA-25mm-r35j-6hgm), and [GHSA-7c32-79xj-j3jp](https://github.com/advisories/GHSA-7c32-79xj-j3jp). The highest reported fixed floor is 8.0.2. npm confirms that release supports Node 22 or newer. Current parents constrain `tar` to 7.x. Track an Angular CLI/tooling update that resolves to a patched tree, then rerun install, build, and audit. Avoid a forced cross-major override without compatibility testing.
- Backend audit continues to report 18 moderate findings in the Jest tooling dependency chain, with zero high or critical findings. Track the upstream dependency resolutions for [GHSA-3g3m-2fjr-6pw4](https://github.com/advisories/GHSA-3g3m-2fjr-6pw4), [GHSA-c6wh-w8c3-cv3g](https://github.com/advisories/GHSA-c6wh-w8c3-cv3g), [GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249), and [GHSA-c859-jr93-m5j4](https://github.com/advisories/GHSA-c859-jr93-m5j4). No dependencies were changed in Prompt 004.

## Prompt 005 verification and email worker results

- The baseline passed 42 unit and 18 integration tests. The completed stage passed 53 unit and 33 integration tests. Writes targeted guarded `pointpal_test` and `pointpal_test_email`.
- Migration 002 applied and reran idempotently on test databases, preserving migration 001. It adds fields and validators to users, authTokens and outbox, one token lookup index, and three outbox indexes. Development dry-run found no blocker. No development migration or data write was performed.
- Two native Windows Mailpit end-to-end flows passed. A synthetic signup received the HTML/plain-text email and verified successfully. Resend delivered a replacement, while the superseded token returned 400. Verification consumed the token, activated the user and tenant, left onboarding incomplete, issued no credentials, and scrubbed the encrypted outbox envelope.
- Integration tests established one activation under concurrency, one replacement under concurrent resend, rollback after forced audit failures, safe verification-versus-resend outcomes, unique lease ownership, abandoned-lease recovery, stale-worker fencing, transient backoff, terminal failure and expiry cleanup, in-flight cancellation, SMTP abort, and matching resend acknowledgements and limits across account states.
- Worker polling and shutdown are tested with fake timers; Mailpit delivery tests explicitly advance the worker with one manual poll at a time. These tests run under the existing backend CI commands. No GitHub-hosted run was executed during this stage.
- Angular and NestJS builds, backend typecheck and OpenAPI 3.0.3 conformance passed. The contract remains at 83 operations, 66 paths, 106 component schemas and 93 distinct local references. Prior dependency advisories remain tracked above.

## Prompt 006 session results

- The baseline passed 53 unit and 33 integration tests. The completed stage passed 63 unit and 50 replica-set integration tests. Native Mailpit delivered the synthetic signup email used in the signup-to-verification-to-login-to-refresh-to-logout test. All test writes used guarded test databases.
- Login returned equivalent authentication failures, performed dummy Argon2id verification for unknown accounts, respected account and socket-IP limits, and kept independent device families. A late audit failure rolled back issuance. Opportunistic rehash used a conditional write and preserved a concurrent password change.
- Refresh preserved the 14-day absolute expiry, stable JWT session ID and issuance authVersion. Concurrent duplicate refresh, later replay and lost-response retry committed family revocation. Concurrent logout and account or membership disablement failed closed. Tests checked the secure and clearing cookie attributes, Origin, CSRF, no-store, stale claims, tenant substitution, and independent device sessions.
- The development preflight verified `pointpal_dev` on writable `rs0`, the installed 001 refreshSessions validator, and its unique token hash and TTL indexes. Migration 002 applied after a clean dry-run. Migration 003 then passed test validation, dry-run and development apply, adding only the authVersion validator field. Migration 001's ledger entry remained unchanged and no development records were deleted.
- Angular and NestJS built, backend type checking passed, and OpenAPI 3.0.3 conformance passed at 83 operations, 66 paths, 106 schemas and 93 distinct local references. The token response now documents onboarding status. Existing CI commands include these suites. No hosted run or dependency upgrade occurred.

## Prompt 007 recovery results

- The baseline passed 63 unit and 50 integration tests. The completed stage passed 74 unit and 66 replica-set integration tests. Recovery tests wrote only to guarded `pointpal_test_recovery`.
- Native Windows Mailpit delivered verification and password reset emails for a synthetic signup. The test logged in on two devices, reset the password, confirmed both old refresh families and access JWTs failed, and logged in with the new password. The worker delivered the secret-free confirmation. A separate Mailpit scenario verified that replacing a reset token makes the old link unusable.
- Tests covered generic responses for unknown and ineligible accounts, cooldown and rate limits, credential-version and purpose binding, failed DTO validation without token consumption, late transaction rollback, one winner on simultaneous resets, and reset racing with login, refresh, rehash, account disablement, token replacement and logout. SMTP confirmation failure left the committed password update intact.
- Migration 004 passed test application and idempotency checks, then applied to `pointpal_dev` after a clean dry-run. It extends two validators, adds no indexes or collections, and preserved migration ledger entries 001–003 and inspected record counts.
- Angular and NestJS builds, backend type-checking, OpenAPI 3.0.3 conformance and Git diff checks passed. Contract counts remain 83 operations, 66 paths, 106 schemas and 93 local references. The existing CI commands include the new suites. No GitHub-hosted run or dependency upgrade occurred. Prior tooling advisories remain tracked.

## Prompt 008 authorization results

- The baseline passed 74 unit and 66 integration tests. The completed stage passed 89 unit and 79 replica-set integration tests. Authorization exercised two real owner JWTs and the native Mailpit signup-to-onboarding flow. A test-only controller verified business gating, concurrent context isolation and scoped repository behavior. It is absent from the production module.
- Checks covered missing and invalid credentials, issuer and audience, expiry, stale authVersion, current tenant/owner membership/outlet state, permission denial, logout and password-reset revocation through the actual guard, and an unaffected separate session. Scoped reads, updates, archive, bulk rollback, creation, related IDs, cross-tenant joins, cross-outlet joins, and BSON precision passed.
- Concurrent HTTP onboarding accepted one versioned completion. Failure injection rolled back the settings and outlet writes. Logout and membership disablement committed before the transaction fence prevented the stale completion.
- Development migrations 001–004 are applied. The isolated authorization database passed the existing migration apply and dry-run. No new migration, index or production collection was required.
- Angular and NestJS built and type-checked. OpenAPI 3.0.3 conformance passed at 83 operations, 66 paths, 106 schemas, and 93 local references. Credential policies and applicable CSRF headers were checked across all 83 operations. Existing CI commands include the suites. No hosted run was executed.

### Frontend dependency reassessment

- The affected development dependency is `tar@7.5.24`, under Angular CLI 20.3.43 → `pacote@21.5.1`, directly and through `@npmcli/run-script` → `node-gyp@12.4.0`. Those parents require tar 7.x. The registry confirms tar 8.0.2 is available and requires Node 22 or newer. It is the highest fixed-version floor reported for this dependency tree. No patched tar satisfies the current parent ranges.
- npm proposes Angular CLI 22.3.0. Its Node 22 minimum is 22.22.3, and Angular Build 22.3.0 requires TypeScript 6.0.x while the current lockfile uses 5.8.3. Treat this as a coordinated Angular framework, CLI, build and TypeScript upgrade in a separate branch. Validate the resolved tar tree, clean install, build, auth browser flows, and audit before merging. No package changes in this stage.
- High-severity tar advisories returned by npm include GHSA-25mm-r35j-6hgm, GHSA-mhqm-9wj8-w7r4, GHSA-jmj2-9c5q-vw73, GHSA-hqgx-p3r3-2cfg, GHSA-gvrf-jx37-rjv5, GHSA-6wwr-g865-f46r, GHSA-4pf9-5fpx-xmr6, GHSA-3wwj-8j6r-q339, GHSA-98v3-7xjr-fg83, GHSA-wpwg-r92p-fjjh, GHSA-rgjp-p5j7-w36x, GHSA-qv2w-fc3h-pm27, GHSA-mpg7-vg3p-wc3m, GHSA-ffhw-4r4q-5cwv, GHSA-7c32-79xj-j3jp, GHSA-72fp-85cc-g945, GHSA-xm6h-2993-3ch9, GHSA-9hmx-4f52-v64x, GHSA-9239-v992-p74f, GHSA-5qxq-cgm8-6j7r, and GHSA-343g-5v7x-x325. The npm summary remains one high and ten moderate affected package entries. Prior backend dev-tool advisories remain tracked.

## Prompt 009 frontend authentication

- Angular production build and frontend typecheck passed on Node 22 and Angular 20. NestJS build and typecheck passed. OpenAPI 3.0.3 conformance passed with 83 operations, 66 paths, 106 schemas and 93 references. No wire-contract changes were required.
- Karma/Jasmine passed 22 Angular unit tests in local Chrome. Launching Chrome through the command sandbox caused a GPU process failure. Running the loopback suite with Chrome's normal process sandbox available passed without changing application security.
- Playwright passed 13 browser tests against the isolated NestJS instance and native Windows Mailpit. Verified UI signup, verification, login, onboarding gates, recovery, reset and generic errors. Tested one same-tab rotation for two protected requests, parallel two-tab restoration, logout propagation, late-response rejection, login waiting behind rotation, lost-response recovery, logout retry, and an unrelated account surviving reset.
- Keyboard navigation, focus and horizontal overflow were checked at 360, 768, 1024 and 1440 pixels. Sanitized screenshots contain empty forms. Full WCAG conformance, assistive-technology coverage and non-Chromium browser coverage remain unverified.
- The backend baseline passed 89 unit and 79 replica-set integration tests. Migrations 001–004 were applied locally. Browser test writes targeted only the guarded disposable database. The existing listener on port 3000 returned 404 for readiness, so real integration used a freshly built backend on isolated port 3319.
- The final production dependency audit reported no findings. The development tree reported one high tar entry and 14 moderate entries. An initial Vitest-compatible trial introduced critical findings and was removed. Angular CLI's tar path is excluded from the production browser build. The local build workflow uses the reviewed lockfile and avoids remote schematics or untrusted archive workflows. Coordinate the CLI and TypeScript upgrade separately before release.
- CI is configured for unit and browser tests against isolated services, including browser installation. No GitHub-hosted run was executed. Approved legal terms and versioned acceptance are public-release blockers.

### Prompt 010 verification scope (2026-12-09)

OpenAPI 3.0.3 and traceability validate 83 operations, 66 paths, 108 schemas and 95 distinct local references. Onboarding tests cover conditional GST, required PINs, transaction and authorization regressions, reconciliation and browser coordination. Migration 005 dry-run is mandatory before applying against development data. Dependency findings and checks are tracked in the [business onboarding guide](development/BUSINESS-ONBOARDING-GUIDE.md).

The local runs passed 30 Angular unit tests, 94 NestJS unit tests, 81 replica-set integration tests and 18 Chrome browser tests. The focused browser rerun also verified saved configuration and the expired-link fixture. Both production builds and type checks passed. Existing CI commands discover the updated tests. Hosted CI was not run.

The development dry run found zero incompatible business PINs and zero incompatible outlet PINs. Migration 005 applied successfully after verification. The legacy browser test database contained 29 synthetic completed tenants with missing PINs on both addresses. The current harness uses a separate guarded database and preserves those fixtures. The standard API readiness endpoint returned HTTP 200 after restoring Docker Desktop and supplying previously missing local authentication settings.

## Prompt 010A backend dependency remediation

Clean npm ci installs succeeded for both packages. The backend resolves Mongoose 9.13.3, MongoDB driver 7.9.1 and BSON 7.3.4. Its production audit now reports zero findings. The full audit reports 18 moderate development findings. Frontend dependency advisories are unchanged. See [dependency security](development/DEPENDENCY-SECURITY.md).

MongoDB 8.0.38 passed the read-only pointpal_dev migration preflight with migrations 001–005 applied and no compatibility blockers, missing collections, or proposed indexes. Standard readiness returned HTTP 200 directly on port 3000 and through the Angular proxy on port 4200. Angular and NestJS builds, type checks, OpenAPI conformance and traceability passed. The wire contract still has 83 operations, 66 paths, 108 schemas and 95 distinct local references.

Executed 96 NestJS unit tests, 81 replica-set integration tests, 30 Angular unit tests and 18 Chrome browser tests. All passed. The replica-set suite covered transaction commit, rollback and retry, authorization fences, tenant and outlet isolation, BSON precision, session revocation, onboarding and outbox leasing. Hosted CI was not run.

## Prompt 011 account settings

OpenAPI and traceability now validate 83 operations, 66 paths, 109 schemas and 95 distinct local references. The standard backend returned readiness 200 and unauthenticated profile 401. Development migrations 001–005 remain applied with no dry-run blockers. No migration 006 is needed.

The backend and frontend production audits both report zero findings. The full audits report 18 moderate backend development findings and one high plus 14 moderate frontend development findings. The production dependency versions remain unchanged. See the [account settings guide](development/ACCOUNT-SETTINGS-GUIDE.md).

The local full runs passed 101 backend unit tests, 91 replica-set integration tests, 34 Angular unit tests and 21 real Chrome tests. The account flows exercised profile conflicts, transaction rollback, concurrent credential replacement and revocation, Mailpit delivery, lost responses, and isolated cursor pagination. Both production builds and type checks passed. CI commands discover the tests. Hosted CI was not run.

A focused Chrome rerun passed all three account scenarios, including keyboard focus, stale profile delivery after sign-out, and no horizontal overflow across all three sections at 360, 768, 1024 and 1440 px. Assistive-technology and non-Chromium coverage remain unverified.

## Prompt 012 database and recovery validation

Fresh, guarded migrations 001-005 were applied and reapplied with all five ledger entries present. The pointpal_dev dry run found no compatibility blockers. MongoDB 8.0.38 and Mailpit reached healthy status on the existing loopback Compose ports after restart. No named volume was removed.

MongoDB Database Tools 100.20.1 backed up the synthetic release database into a 16,326-byte archive and restored it into a separate empty database. Read-only comparison matched record counts, index names and validators across 11 collections. The restored Int64, Decimal128 and UTC timestamp matched the seeded values exactly. Individual dump and restore durations were not retained. The initial combined command finished in 9.56 seconds, including an unsuccessful verification expression that was corrected and rerun. These results establish only local synthetic restore compatibility.

The bounded benchmark completed 428 measured requests and had zero HTTP errors. Profile read p95 was 352 ms against the provisional 300 ms target. Other measured p95 figures met their provisional targets. See the [performance report](development/PERFORMANCE-REPORT.md).

The approved Prompt 011 verification baseline was 101 backend unit, 91 replica-set integration, 34 Angular unit and 21 Chrome scenarios, totaling 247. Prompt 012 adds two backend HTTP integration cases and one Chrome viewport case. OpenAPI and traceability still resolve 83 operations, 66 paths, 109 schemas and 95 local references. HTTP 413 is now explicit on authentication mutations.

The latest backend runs passed 101 unit and 94 replica-set integration tests. Angular passed 35 unit tests. Chromium and Firefox each passed 22 full browser cases after the session marker and reset-cookie fixes. WebKit initially forwarded an ambient reset cookie and subsequently exposed a sign-in focus regression. The browser report records final rerun results and limits. The benchmark is separate from these counts.

The final WebKit rerun passed all 22 cases after route-heading focus was changed to preserve an already-active editable field. Chromium and Firefox previously passed all 22 cases with the revised refresh and recovery behavior. The focused audit rerun passed with new insertions between pages and foreign-tenant cursor rejection. Focused reruns and the opt-in performance run are excluded from totals.

Both packages passed clean npm ci on the final lockfiles. The final production audits remained at zero and the backend full audit remained at 18 moderate. The frontend full audit moved from one high and 14 moderate to one high and 17 moderate as CSS selector advisories appeared on the same lockfile. No Angular major upgrade was installed.

Both Compose services stopped with exit code zero and restarted against their existing volumes. MongoDB and Mailpit became healthy, the development dry run again passed for migrations 001-005, and the standard API reported readiness on port 3000. A focused secret scan found no candidates. Hosted GitHub Actions was reviewed but not executed.

## Prompt 012A isolated upgrade (2026-12-12)

The final isolated Angular 22 run passed 101 backend unit, 94 replica-set integration, 35 Angular unit and 22 browser cases on each of Chromium, Firefox and WebKit. This is 252 distinct regression cases and 296 executions. A separate Chromium reduced-motion, palette and password-control test passed. Both production builds, application and test type checks, clean dependency installations, OpenAPI 3.0.3 and exact API traceability passed. Both production audits returned zero. See the [upgrade report](development/ANGULAR-UPGRADE-REPORT.md).

## Prompt 012B local integration (2026-12-12)

The integrated suite passed 101 backend unit, 94 replica-set integration and 35 Angular unit tests, plus 22 cases on each of Chromium, Firefox and WebKit. OpenAPI 3.0.3 and exact traceability passed at 83 operations, 66 paths, 109 schemas and 95 distinct local references. Both production audits returned zero. See the [integration report](development/ANGULAR-INTEGRATION-REPORT.md) for build, database and host-tooling evidence.

## 013-ATLAS-INIT · 14 December 2026

Backend build, typecheck, 119 unit tests across nine suites, 94 replica-set integration tests across six suites, and OpenAPI 3.0.3 validation passed (83 operations, 66 paths, 109 schemas and 95 distinct local references). Angular production build, project, browser-test and spec type checks passed. No dependency changes. Integration tests used loopback fixtures with the developer file excluded. Mailpit returned HTTP 200 and SMTP 220.

The local reference snapshot matched before and after testing. Local status and dry-run found all five migrations with no blockers. The read-only metadata comparison reported 28 application collections, one ledger, 86 indexes, nine validators and zero pending steps. The runner test double confirmed recovery, concurrency protection and repeat execution. The approved 19 validator deferrals remain write gates.

The initial migration login failed before any writes. After the owner confirmed `pointpal-migration-user`, exact identity tests and both authenticated checks passed. The reconciliation run passed 120 unit tests and 94 local integration tests. The [initialization report](development/ATLAS-INITIALIZATION-REPORT.md) records all 99 completed steps. Both accounts verified 28 application collections, one ledger, 86 indexes, nine strict validators and five ordered entries. Independent counts found zero business rows. The second dry run returned zero pending operations. The local snapshot remained unchanged.

## 013-ATLAS-START · 15 December 2026

**Signed-out readiness passed.** Starting branch `feature/authentication`, commit `598525d72b70335c2bc5e0f706a10e78f4df1cbb`. Preserved existing work. The local backend build passed. MongoDB and Mailpit containers were healthy. The existing Angular dev server already served PointPal on 4200. Port 3000 was free. NestJS started with the supported backend start command and the permanent application identity. The running API's database sockets matched all three pinned Atlas members and zero loopback MongoDB endpoints.

| Check | Result |
| --- | --- |
| Local cleanup | Migration setting absent from the ignored backend environment, active shell, Windows user and machine settings and accessible VS Code settings. The example is credential-free. Owner reported Atlas-side cleanup. The database session cannot verify project user deletion or other cluster assignments. |
| Runtime authorization | Exact application username, explicit Sandbox database, verified TLS and a single database-scoped role with no collMod. Automatic collection and index creation disabled. |
| Inventory before and after | 28 empty application collections plus the ledger, 57 secondary and 29 automatic indexes, nine strict/error validators, five ordered records and no pending steps. No Atlas write tests or migrations. |
| API and proxy | GET `/api/v1/health` and `/api/v1/health/ready` returned HTTP 200 with the expected bodies on both 3000 and 4200. Swagger rendered 83 operations at [API docs](http://localhost:3000/api/docs/). |
| Authentication security | Signed-out GET `/api/v1/auth/profile` returned 401 directly and through Angular. Both had no-store, nosniff, DENY, no-referrer and a correlation header. Neither exposed X-Powered-By. |
| Isolated signed-out browser | Login and signup headings, controls and buttons rendered. At 390 CSS pixels both forms fit horizontally. Dashboard, account and onboarding redirected to login. The cookie-free refresh returned 401 as expected. No form submissions, external requests or page exceptions. |
| Default browser | Verified the PointPal login and Mailpit tabs in Microsoft Edge. |
| Local mail and logs | Mailpit SMTP greeted with 220 on 127.0.0.1 port 1025. HTTP UI and readiness returned 200 on 8025. The API reported successful startup, empty stderr, and no error or credential matches in captured startup logs. |
| Test isolation | No automated database tests targeted Atlas. Keep integration and browser fixtures on allowlisted loopback test databases. |

The [manual acceptance checklist](development/MANUAL-UAT.md) is pending approval. All 19 deferred validators remain write prerequisites. No signed-in, GST, email delivery or recovery result is claimed by the startup checks.

## 013-ATLAS-UAT-FIX · 15 December 2026

The [manual record](development/MANUAL-UAT.md) supersedes the startup-only result. PP-AUTH-001 remains unresolved after a correlated 500. PP-AUTH-002 is the intended uncertain-session warning, with its specific trigger unresolved. See the [incident timeline, safeguards and retest gates](development/UAT-DEFECT-REPORT.md).

| Check | Result |
| --- | --- |
| Backend | Unit 120/120 in 9 suites, integration 95/95 in 6 suites. Local network fault injection at reset lookup returned a generic error, exposed only safe diagnostic fields and left the link usable. |
| Angular | Karma 35/35 in headless Chrome. |
| Playwright | Edge 159.0.4402.55, Chromium, Firefox and WebKit each passed 25/25. All 100 browser executions passed. Includes recovery after change, Mailpit, login and reload, missing cookie, 500, lost response, parallel tabs, logout and revocation. |
| Build and contract | Both builds and TypeScript checks passed, including Angular spec and browser-test configurations. OpenAPI 3.0.3 passed with 83 operations, 66 paths, 109 schemas and 95 distinct local references. |
| Isolation | Test environment excluded runtime credentials. The test configuration requires an allowlisted loopback rs0 database with direct connection. The browser harness uses the dedicated frontend onboarding test database and local Mailpit. Local development status and dry run found 001–005 applied with no blockers. Data and metadata digests matched the baseline of 29 collections and five ledger records. |
| Live signed-out checks | Edge rendered login, signup, forgot and missing-link reset. Protected routes redirected. Anonymous refresh returned 401. Profile responses retained no-store and security headers. Swagger exposed 83 operations. Mailpit HTTP 200 and SMTP 220. |
| Live blocker | Direct and proxied liveness 200, readiness 503. All three Sandbox members failed TLS before authentication. Runtime-only inspection, record comparison, API restart and signed-in manual retest remain pending. No Atlas write test ran. |
| Preservation and safety | Unchanged local data and metadata after all four browser suites. All 39 earlier Mailpit entries remained. No configured secret or credential-pattern matches in the working files, scanned build artifacts, captured API logs or 499 local Git objects checked. The runtime environment file remained ignored and untracked. Git diff whitespace and local documentation links passed. HEAD and the empty staging area were unchanged. |

The original 15 passes, one failure and three pending checks remain unchanged. No release activity is approved.

## 013-ATLAS-UAT-RECOVERY · 16 December 2026

**PP-INFRA-001 connectivity restored.** The [incident report](development/UAT-DEFECT-REPORT.md) distinguishes this recovery from the pending live PP-AUTH-001 and PP-AUTH-002 retests.

| Verification | Observed |
| --- | --- |
| Transport and time | The pinned SRV lookup returned three members. One TXT record matched replica-set discovery. TCP, SNI, TLS 1.3, trust chain, certificate dates and hostnames passed for all three. The system clock was within about one second of the primary. The Windows network check during recovery found direct WinHTTP access, no configured user proxy or PAC, and no connected Windows VPN or identified tunnel adapter. No network or TLS settings were changed. |
| Runtime | Node 22.23.5, OpenSSL 3.5.9, Mongoose 9.13.3 and driver 7.9.1 connected successfully. The primary and three members matched the earlier baseline. The guarded identity check confirmed pointpal_sandbox_user with sandbox_dev_user scoped to pointpal_sandbox. No cluster-wide grant, collMod or validation bypass. Atlas project-wide user restrictions remain outside runtime visibility. |
| Integrity | Read-only metadata matched the approved final state before and after restart. There were 28 application collections, one ledger, 29 automatic and 57 secondary indexes, nine strict validators and ordered migrations 001–005. The recorded data digest across all collections matched. The linked owner and business remained present. The 19 deferred validator gates still apply. |
| Startup | The original backend logs retained their digests. Only the API was restarted. The existing Angular service was reused. The original Mailpit container was stopped and was started in place. Its active inbox was initially empty. The 12 earlier temporary database files remained. Mailpit HTTP returned 200 and SMTP greeted with 220. The stopped local MongoDB service was left untouched. Its offline data could not be rechecked during this run. |
| Diagnostics | A full in-memory TypeScript output comparison ran out of memory. Targeted checks of the existing build confirmed the three auth routes, timing, shared network classifier, registered filter and worker, logging and disabled automatic DDL. The supported start command launched that build with fresh logs. No forced live error or authenticated mutation was used. At 24 and 87 seconds, seven database sockets matched the three Atlas members, stderr was empty, and no database, poll or sensitive log matches appeared. |
| Local UI | API liveness, direct readiness and proxied readiness returned 200. Signed-out Edge 159.0.4402.55 rendered the email controls and buttons on login and forgot-password without page errors. No credentials were submitted. The prior 350 automated passes were not rerun for this operational check. |

## Business Settings acceptance matrix

19 December 2026 IST · Prior unversioned validation record → v1.1 planning amendment · D01–D17. Owner approved O01–O12 on 19 December 2026 IST for staged delivery. These are **planned tests** for the [approved requirements](FRD.md#9-business-settings) and [operation trace](API-traceability.md#business-settings-design-trace). Keep prior release evidence separate. Compatibility exceptions and O01–O12 are listed in the [design](development/BUSINESS-SETTINGS-DESIGN-v0.3.0.md). No financial issue, live Atlas tests, real payment data, real identifiers or physical printing.

Use generated users, two tenants representing the existing regular and unregistered shapes, an incomplete signup, synthetic private images and isolated replica-set fixtures. Never export UAT values. Preserve all Authentication tests. For each user workflow include backend unit boundaries, real guarded repository tests, typed Angular reactive forms, browser coverage and owner UAT unless explicitly infrastructure-only. Verify both allowed and denied effects, record changed documents and event counts, and inspect sanitized network and storage metadata.

| ID and coverage | Validation and integration | UI, acceptance and observable result |
|---|---|---|
| T01 BS-01 D01 | Unicode lengths, blanks, phone, email, website, clear semantics and forbidden state or identity injection | Edit legal/trade labels then cancel and reload. Profile refreshes, login unchanged. |
| T02 BS-02 D06 D07 | Synthetic format mismatch, link escape, EXIF, pixel and byte boundary ±1, animation, timeout, crash after each storage transition and duplicate upload | Logo preview, replace and detach. One active binding at most. Held history survives. |
| T03 BS-03 D02 D17 | Percentage string bounds, forbidden signs, impossible dates, zero classifications, overlapping successors, retirement, both registration directions, state change and GSTIN correction. Race first use against change in both orders. | Regular and unregistered cases. Reject post-use and draft conflicts, recalculate on stale simulation, no assumed catalogue. |
| T04 BS-04 D01 | Wrong outlet, disabled or duplicate active outlets, V and O conflicts, independent copied address | Confirm copy and later divergence. Same outlet ID, no switch. |
| T05 BS-05 D03 D04 | Reject mutable precision, invariant bypass, non-GST price mode and payment terms. Verify exact paise and decimal display. | Tier, date and grouping reload. No changes to posted data. |
| T06 BS-06 D05 D11 | Empty and repeated prefixes, FY boundary, maximum and exhausted sequence, length 16/17, rejected starting number and used-series escape | Synthetic sample has zero counter requests and writes. Simulate allocation rollback only in isolation. |
| T07 BS-07 D15 | Mandatory visibility, plain text escaping, markup and long strings, invalid binding and default events | Local deterministic A4 preview with no document, network or posting effects. |
| T08 BS-08 D09 D10 | Reject plaintext onboarding field, malformed IFSC/handle, mask echo and partial groups. Test randomized envelopes, AAD swap, tag/key failure, rotation and restoration | Explicit replace, remove and visibility confirmation. Only masked projection. No QR or payment record. |
| T09 BS-09 D12 | Rollback with audit failure, no-op, exact actions, changed fields, equal timestamps, foreign cursor, end of pages | No cross-tenant, personal or secret data. Empty, next page and filter reset work. |
| T10 BS-10 D06 D07 D11 | Repeat T02 with smaller bounds and signature grants. Test generic-route denial and revoke between stage and bind. | Editor access only under proof. Verify blob cleanup and synthetic mark on invoice. |
| T11 BS-11 D08 D15 | Apply full rendering matrix to both tax contexts with long, multi-page and missing-mark cases | 80 mm required. Record 58 mm trial separately. Verify absent selector and rejected unsupported template. |
| T12 D11 | Argon2 verification, limits, wrong purpose, displaced tab, replay, 299/300 seconds, earlier family expiry, rotation, logout, reset, password change, disablement and 503 | Password dialog cancel, focus, expiry and explicit retry. No persistent grants or cross-tab sharing. |
| T13 D14 | Verify policy and statuses on all eleven operations. Cross-tenant, expired identity, missing permission, stale V/O/rate, concurrent writes, audit abort, key mismatch, prior receipt, unknown commit and primary recovery | Typed sections, dirty route, validation errors, 409, 401, lost response, 503 and invalidation. Zero implicit write replays. |
| T14 D13 | Compare legacy and upgraded synthetic copies, prior ledger, exact index and validator definitions, interrupted DDL, collision, dry run, repeated apply, missing keys and backup recovery | Guarded infrastructure rehearsal only. No changed prior UAT projection, no new automatically created collections. |
| T15 D06 D09 D11 D12 D14 | Capture synthetic exceptions, no-store on all statuses, private headers, media recovery and dependency review | Inspect logs, history, caches, service workers and browser artifacts for leaks. Verify performance and accessibility budgets. |
| T16 D16 | Trace all 14 stages and rehearse one heavy suite at a time on the 8 GB host. Preserve Docker volumes and monitor actual commit headroom. | Chromium, Firefox, WebKit then Edge. Each at 360, 768, 1024 and 1440 px. Keyboard, zoom and screen-reader checks. Owner records each manual test result separately. |

### Provisional development targets

Extend FRD §5 for planning. Measure warm loopback API p95 over at least 100 sequential requests per case after ten warmups, both normal and long fields, on a documented isolated dataset with 1,000 audit entries per tenant. Report latency distribution, error rate, fixture and headroom. Exclude password verification and decoding from ordinary save timing. Report separately. Never relax an existing production gate with these proposed budgets.

| Area | Proposed target and measurement |
|---|---|
| Read and write | Settings read ≤300 ms, update ≤500 ms, audit page of 25 ≤300 ms. Preserve historical profile p95 360.2 ms versus 300 ms deviation separately. |
| Upload | p95 ≤5 s end to end for allowed fixtures. One decoder, hard decode timeout 5 s. Logo 2 MiB and 2048², signature 1 MiB and 1600 × 800. Canonical output within same limits. JSON ≤64 KiB, verification ≤4 KiB, multipart ≤purpose cap +16 KiB. |
| Preview | p95 ≤250 ms for 20 lines and ≤1 s for 200 on 30 local switches per engine. No counter allocation or outbound preview request. |
| Outage | Known unavailable dependency returns safe 503. Target recovery within 60 s of verified stable primary or restored verified object service, measure first successful scoped read. No silent fallback or replay. |
| Integrity | Zero unauthorized reads, partial mutations, detached historical references or duplicate committed events for one action. Require all critical paths WCAG 2.2 AA review including manual evaluation. |
| Backup | Before approved DDL rehearse a coordinated restore in isolation within 60 minutes with zero differences from the protected checkpoint. Include keys and media integrity when present. Production RPO/RTO require separate agreement. |

Production performance, resilience, key custody, shared storage, monitoring, compliance and printer support require separate acceptance evidence. The [plan](development/BUSINESS-SETTINGS-IMPLEMENTATION-PLAN.md#resource-and-regression-protocol) defines sequential validation. Historical Authentication results were 369 local executions, 351 original hosted, 294 distinct and 19 manual. None were rerun for this design.

## Prompt 016 local database infrastructure · 19 December 2026 IST

Owner approved FR-BS-01–11, D01–D17 and O01–O12. See [commands, environment, corrections and scenario evidence](development/BUSINESS-SETTINGS-DATABASE-IMPLEMENTATION.md). On an isolated synthetic replica set, migration 006 installed both nonunique indexes and seven strict/error validator operations. Measured 28 application collections, one ledger, 88 indexes, twelve validators, six applied migrations, sixteen deferred validators and no pending operations. Read-only fingerprints, competing executors, process exit, checkpoint recovery, legacy payment rejection and independent archive restore passed.

Final local runs passed 8 focused unit and 23 focused integration TAP entries (including one parent), plus 131 backend unit and 96 backend integration tests. Both seller modes passed post-006 signup through onboarding and session revocation. Backend typecheck, build and OpenAPI validation passed. The eleven Settings operations remain planned. BS-GAP-002 still needs Prompt 017. No Atlas, hosted CI, frontend or production validation claimed.

The Prompt 016 scope and trace scan covered all 36 paths, 147 local links, 11 planned operations, 24 matching Settings event names, 17 decisions and 16 planned test groups. Git whitespace checks included untracked files. Nine pattern matches were reviewed as local connection builders, existing synthetic test lines, an invalid-domain URI fixture and a BSON numeric boundary. No credential, complete GSTIN, live financial identifier or recovery artifact found in the changed files. The approved npm script was the only manifest change.

## Atlas migration 006 readiness · 19 December 2026 IST

The [017A assessment](development/ATLAS-MIGRATION-006-READINESS.md) matched the live 005 inventory and both seller configurations before and after inspection. All 33 documents present across seven proposed validator targets passed. Three targets were empty. No Atlas writes, exports, restores or regression suites ran. Managed backup capability remains unverified.

## Prompt 018 local backend validation

20 December 2026 IST · [Implementation and scenarios A–G](development/BUSINESS-SETTINGS-TAX-FINANCIAL-IMPLEMENTATION.md) · FR-BS-03 and FR-BS-05 · T03, T05, T09, T12, T13.

Used a fresh loopback-only Compose project with an empty rs0 application namespace, local Mailpit and synthetic fixtures. The existing 016/017 test helpers apply the local migration chain through 006. Run from backend with NODE_ENV=test, POINTPAL_016_ISOLATED=1 and POINTPAL_017_ISOLATED=1 after verifying the isolated primary. Each focused file uses node --test --test-concurrency=1. Run 016 migration before its dependent auth test on the same fresh project.

| Suite or command | Passing executions |
|---|---:|
| npm.cmd run test:unit · 10 Jest suites | 131 |
| npm.cmd run test:integration · 7 Jest suites | 96 |
| test/016 · guards 4, schema 4, validators 8, migration 11, interruption 2, auth 1 | 30 |
| test/017 · settings.unit 8, compatibility 4, profile 6, security 10 | 28 |
| test/018/domain.test.cjs · domain and OpenAPI checks | 7 |
| test/018/settings.test.cjs · HTTP, database, rollback and races | 12 |
| Total excluding exploratory reruns | 304 |

All listed suites passed. The initial new contract test encountered the YAML library default alias cap. It now uses the repository validator's options for the trusted local specification. The rerun passed all seven checks. The backend typecheck and build scripts passed. npm.cmd run openapi:validate confirmed OpenAPI 3.0.3 with 88 operations, 69 paths, 131 schemas and 131 distinct resolved local references. The nine-step 006 manifest digest matched the approved value. No migration edits, Atlas connections, backup rehearsals, Angular changes or browser runs.

## Prompt 019 local backend validation

20 December 2026 IST · [Numbering configuration](development/BUSINESS-SETTINGS-NUMBERING-IMPLEMENTATION.md) · FR-BS-06 / AC06 · T06, T09, T12

The isolated Compose project started with a writable rs0 primary on 127.0.0.1 and only the three system databases. Tests used synthetic fixtures and the existing migration 006 helpers. From backend, build first, then use the same isolated test environment and sequential file order as Prompt 018. Run each focused file separately with `node --test --test-concurrency=1`. These Node test files are separate from the top-level Jest scripts.

- [Six domain and contract tests](../backend/test/019/numbering.unit.test.cjs) passed. They cover complete formats, forbidden scope and starting values, ASCII normalization, PR, prefix separation, width 16/17, all ten padding capacities, India FY and century rollover, and the protected PATCH contract.
- [Eight HTTP and replica-set tests](../backend/test/019/numbering.test.cjs) passed. They cover both registration modes, tenant and proof isolation, receipt recovery, no-op consumption, audit minimization, stale writes, history locks, malformed counters, concurrent retries, conflicting edits and transaction rollback. A future writer double contended on settings in both orders. No issuance or allocation service ran.

| Suite | Passed | Test time |
|---|---:|---:|
| npm.cmd run test:unit · 10 Jest suites | 131 | 13.5 s |
| npm.cmd run test:integration · 7 Jest suites | 96 | 94.2 s |
| test/016 · guards, schema, validators, migration, interruption, auth | 30 | 57.1 s |
| test/017 · settings.unit, compatibility, profile, security | 28 | 74.9 s |
| test/018 · domain, settings | 19 | 52.6 s |
| test/019 · numbering.unit, numbering | 14 | 53.1 s |
| Total excluding repeat runs | 318 | |

Test times use Jest and Node runner reports, excluding builds. All suites passed on Node 22.23.5. The integration command emitted the existing experimental VM modules warning. Backend npm.cmd run typecheck and npm.cmd run build passed. After the final API description edit, npm.cmd run openapi:validate and the six numbering unit and contract checks passed again. OpenAPI 3.0.3 has 88 operations, 69 paths, 131 schemas and 131 distinct resolved local references. The two isolated containers were stopped and the synthetic database volume retained. No Atlas access, schema edits, backup rehearsal, browser tests or real posting in this stage.

## Prompt 020A local media validation

20 December 2026 IST · [Private image implementation](development/BUSINESS-SETTINGS-MEDIA-IMPLEMENTATION.md) · FR-BS-02, FR-BS-10 · T02, T10, T12, T13.

The local Windows x64 run used Node 22.23.5, npm 10.9.9 and synthetic inputs. The isolated Compose project started with only system databases on the loopback replica set. No Atlas access, development database mutations, backup rehearsal, browser runs, deployment or hosted CI execution. The local CI preflight suite passed all seven checks. Only the approved backend lock digest changed in that script.

| Regression suite | Passed | Runner time |
|---|---:|---:|
| npm.cmd run test:unit · 10 Jest suites | 131 | 18.4 s |
| npm.cmd run test:integration · 7 Jest suites | 96 | 106.3 s |
| test/016 · guards, schema, validators, migration, interruption, auth | 30 | 86.1 s |
| test/017 · settings.unit, compatibility, profile, security | 28 | 113.9 s |
| test/018 · domain, settings | 19 | 58.7 s |
| test/019 · numbering.unit, numbering | 14 | 35.5 s |
| Existing backend total | 318 | |

Run the Node test files from backend individually with `node --test --test-concurrency=1`. Use the isolated 016/017 environment and `POINTPAL_020A_ISOLATED=1`. Set `POINTPAL_020A_TEST_ROOT` to a fresh owner-only non-executable test storage directory named pp020a followed by eight lowercase hex characters. Use a private parent for the sibling junction fixture. No real images or keys are required.

The reviewed lock adds 30 entries with zero pre-existing package changes. The production audit reported zero vulnerabilities. The full audit reported 18 moderate development findings including glob and minimatch in the Jest tree. No forced fixes. npm audit signatures verified 688 registry signatures and 69 attestations. The host npm bundled tar risk is separate and unchanged.

| [Prompt 020A suite](../backend/test/020a/) | Passed | Coverage |
|---|---:|---|
| storage.test.cjs | 3 | Disabled and unsafe roots, exclusive creation, missing and corrupt content, tenant and purpose isolation, junction and hard-link denial |
| codec.test.cjs | 7 | Multipart grammar, spoofing, traversal, encoded limits, transparency and metadata pipeline, malformed and animated content, bomb dimensions, both pixel ceilings, deadline, lease and contract |
| assets.test.cjs | 4 | PNG and rotated JPEG workflows, visibility, access, signature reads, proof replay and expiry, stale commands, throttling, receipt recovery, immutable history and disabled storage |
| failure.test.cjs | 6 | Storage failure, aborted binding and audit, retained and held candidates, contention, revocation before promotion and streaming, integrity refusal |
| New total | 20 | 338 backend tests including regressions, excluding repeated runs and the seven separate CI checks |

The original junction setup could not create a child redirect inside the intentionally flat private store. The test now creates its junction in a separate sibling fixture and verifies rejection without permission changes. The parser checks the exact case-sensitive file field independently of case-insensitive MIME header names. Confirmed write failures attempt immediate rejection. Ambiguous transactions preserve a pending version for reviewed reconciliation.

Backend type checking, production TypeScript compilation and OpenAPI validation passed. OpenAPI 3.0.3 retains 88 operations, 69 paths, 131 schemas and 131 distinct resolved local references. Linux execution, upstream proxy limits, sustained performance, physical purge and coordinated restore were not tested.

## Prompt 020B local backend validation

20 December 2026 IST · [Invoice preferences, payment confidentiality and Settings activity](development/BUSINESS-SETTINGS-INVOICE-PAYMENT-IMPLEMENTATION.md) · T07–T13 backend scope.

Run from backend on the isolated loopback rs0 test environment described in 020A. A fresh Compose project started with system databases only. The existing synthetic helpers verify the target and apply the unchanged migration 006. Reuse the owner-only synthetic media fixture directory. Never load Atlas or real payment material. Run npm.cmd run typecheck, build, openapi:validate, test:unit and test:integration. For each numbered folder run each listed file individually with `node --test --test-concurrency=1 test/<stage>/<file>.test.cjs`.

| Suite | Passed | Coverage |
|---|---:|---|
| Backend Jest unit | 131 | 10 existing suites |
| Backend Jest integration | 96 | 7 existing suites |
| 016 | 30 | guards, schema, validators, migration, interruption, auth |
| 017 | 28 | settings.unit, compatibility, profile, security |
| 018 | 19 | domain, settings. Contract assertion now requires all six implemented PATCH sections |
| 019 | 14 | numbering.unit, numbering |
| 020A | 20 | storage, codec, assets, failure |
| 020B domain | 12 | Defaults, text, closed commands, marks, bank and UPI shapes, key validation, AES-GCM context, masks, eleven-operation contract |
| 020B payment | 7 | BSON and sentinel inspection, independent destinations, visibility, explicit removal, grant lifecycle, tamper rejection, historical keys |
| 020B invoice-history | 5 | Both presets, disabled 58 mm, live media and competing removal, timestamp ties, cursor isolation, personal history separation, onboarding handoff |
| 020B transactions | 4 | Duplicate and competing requests, shared versions, fault injection after encryption, Settings update, audit and receipt, two-event rollback |
| Total excluding reruns | 366 | 338 prior and 28 new tests |

The final focused runs took 3.5, 34.6, 33.9 and 17.0 seconds respectively. They include the correction that prevents onboarding from accepting public terms the invoice projection would subsequently reject. Prompt 017 settings.unit and compatibility passed again after this change. The strict type check and production build passed. OpenAPI 3.0.3 validates with 88 operations, 69 paths, 131 schemas and 131 distinct resolved local references.

No dependency change, migration edit, Atlas connection, browser test, printer test or backup exercise. Synthetic key tests cover continuity and authentication failure. Operational key custody, fleet-wide usage accounting, recovery exercises and rendering validation remain separate.

## Prompt 037 Product Management integration

25 December 2026 IST · All selected local suites passed after two environment interruptions. See the [integration record](development/PRODUCT-MANAGEMENT-INTEGRATION-VALIDATION.md) for counts, failed runs and limits.
