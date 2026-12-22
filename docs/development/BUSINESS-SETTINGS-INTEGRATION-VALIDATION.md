# Business Settings integration and security validation

21–22 December 2026 IST · Prompt 024 · Local v0.3.0 candidate on `feature/business-settings`. Owner observations belong in [manual UAT](BUSINESS-SETTINGS-MANUAL-UAT.md). See [release gates](BUSINESS-SETTINGS-RELEASE-READINESS.md).

## Scope and evidence

Reviewed the 014 gap analysis, 015 decisions and trace, 016 schema and migration record, 017–020B service guides, 021–023A Angular guides and [023B layout gate](BUSINESS-SETTINGS-THERMAL-VALIDATION.md) against the current checkout. The [tracker](BUSINESS-SETTINGS-IMPLEMENTATION.md) links these stages. Use FRD §9, HLD §8, LLD §10, DDD §13 and the [operation mapping](../API-traceability.md#business-settings-design-trace) together. Approval records establish scope. The execution counts below come from this run.

| Requirement | Integration and integrity checks | Primary regression files |
|---|---|---|
| BS-01 | Current tenant and owner projection, pending onboarding denial, NFC, PIN, canonical reread, stale edits, clearing optional fields and personal profile separation | 017/profile, 017/compatibility, settings.spec |
| BS-02 | Private normalized logo, immutable versions, retry, no-op, rejected staging and clearing visibility on detach | 020a/assets, storage, failure and codec, preferences.spec |
| BS-03 | Both registration modes, same-state and changed-state address consistency, GSTIN correction, first-use fence, decimal strings, non-overlapping rate periods and historical rate identity | 018/domain and settings, fiscal.spec |
| BS-04 | Single active outlet, independent outlet revision and shared Settings revision, one-time copy, conflicts and later divergence | 017/profile and security, settings.spec |
| BS-05 | Canonical tier, date, grouping, non-GST restrictions and immutable precision and currency | 018/domain and settings, fiscal.spec |
| BS-06 | Both formats, 16-character limit, April boundary, consumed-series locks and concurrent first-use simulation. No actual allocation | 019/numbering and numbering.unit, fiscal.spec |
| BS-07 | Mandatory details, inert text, live image bindings, one or 200 rows, lost acknowledgement and preset history | 020b/invoice-history and transactions, preferences.spec |
| BS-08 | Confirmation, complete group edits, randomized encrypted BSON, masked projections, visibility reset, tamper and key failure, stale and concurrent edits | 020b/domain, payment and transactions, preferences.spec |
| BS-09 | Action filters, stable ordering, authenticated cursor and scoped anchor, no raw values, personal history separated | 017/profile, 020b/invoice-history, preferences.spec |
| BS-10 | Purpose-specific proof, delayed read authorization, blob revocation, immutable signature versions and concurrent removal | 020a/assets and failure, 020b/invoice-history, preferences.spec |
| BS-11 | A4, 72 mm usable roll, 48 mm test CSS only, long figures, script rendering, print media and preserved footer. Unsupported template rejected | 020b/invoice-history, invoice-preview.spec, thermal.spec |

Backend files are in [backend/test](../../backend/test), browser files in [frontend/test/browser](../../frontend/test/browser). The [024 checks](../../backend/test/024/boundaries.test.cjs) enumerate the eleven OpenAPI operations and check guest 401, untrusted origin 403, cache and security headers. A separate two-owner test reconciles a committed UPI receipt after an intervening template change, checks the latest view and prior receipt together, and rejects accidental disclosure or posting. The other tenant has no receipt or event. Counters, invoices, payments and stock movements stay empty.

## Security and data review

- [Controller](../../backend/src/modules/settings/settings.controller.ts) and [repository](../../backend/src/modules/settings/settings.repository.ts) use explicit business permissions, current membership, completed onboarding, a verified ledger and scoped session reads. Inputs cannot choose actor, tenant or outlet. Sensitive mutations reauthorize during the transaction. The top-level authentication suite also exercises trusted origin and CSRF checks on refresh cookies, rotation, replay, recovery and session revocation.
- [Password proof](../../backend/src/modules/auth/settings-verification.service.ts) binds the hashed slot to actor, tenant, family, auth version, membership, outlet, purpose and revision. It expires within five minutes or earlier at family expiry. Replacement invalidates the previous proof. Writes consume it transactionally. Signature viewing has a separate read window. Owner, family and IP limits remain intact.
- [Mutation orchestration](../../backend/src/modules/settings/mutation.service.ts), [receipts](../../backend/src/modules/settings/receipt.service.ts) and [audit](../../backend/src/modules/settings/audit.service.ts) bind intent to actor, tenant, route and payload. Tests cover conflicting keys, competing writes, rollback, revocation and lost responses. The [Angular store](../../frontend/src/app/core/settings/settings-store.ts) checks receipts and current state before success. Dirty tabs preserve drafts on conflict. Cross-tab invalidation sends no command or grant.
- The [payment service](../../backend/src/modules/settings/payment.service.ts) validates each encrypted group before projecting hints. The authenticated context binds the tenant, seller, group and key. Error, receipt, history and logger checks use synthetic sentinels. The browser harness checks URLs, console output, page errors, rendered content, storage and channel messages. Uploads use bounded multipart parsing, isolated decoding and immutable private writes. Asset reads recheck the binding and authorization before releasing bytes.
- Browser captures are opt-in synthetic fixtures. No automatic video, trace or failure screenshots. Protected images and populated private payment fields are excluded from captures and activity identifiers are masked. Review covered screens at 360, 768, 1024 and 1440 px, narrower layouts where available, enlarged text, focus, field errors, keyboard dialogs, and the 023B preview cases. This evidence is limited to exercised flows and the local font environment. Manual assistive technology review, native browser zoom and printer certification remain separate.

## Execution record

Use Node 22.23.5, npm 10.9.9, the installed reviewed locks and a new local Compose project matching `pp016` plus eight hex characters. Verify loopback-only ports, a writable rs0 and an initially empty synthetic instance. Use `NODE_ENV=test`, `POINTPAL_016_ISOLATED=1`, `POINTPAL_017_ISOLATED=1`, `POINTPAL_020A_ISOLATED=1`, the matching `POINTPAL_016_PROJECT`, and private external `POINTPAL_016_BACKUP` and `POINTPAL_020A_TEST_ROOT` directories per the [migration](BUSINESS-SETTINGS-DATABASE-IMPLEMENTATION.md) and [media](BUSINESS-SETTINGS-MEDIA-IMPLEMENTATION.md) guides. No Atlas connection, ordinary development database, migration identity or real business data.

| Command from its project directory | Fresh result |
|---|---|
| Backend `npm.cmd run typecheck`, `npm.cmd run test:unit`, `npm.cmd run test:integration` | Type check and production TypeScript compilation passed. Jest 131/131 unit in 10 suites (29.27 s), 96/96 integration in seven suites (94.223 s). |
| Backend `node --test --test-reporter=tap --test-concurrency=1` with the seven [016 files](../../backend/test/016). Run auth separately after migration | 30/30 including the validator parent in 73.169 s, then 1/1 compatibility in 9.385 s. 28 application collections plus ledger, 88 indexes, 12 validators and six applied migrations. Interruption, ownership, retries, incompatible data rejection and synthetic BSON restore passed. |
| Same Node runner with `test/<stage>/*.test.cjs` for 017, 018, 019, 020a and 020b | 28 + 19 + 14 + 20 + 28 = 109/109 in 484.476 s. |
| Same runner with `test/024/boundaries.test.cjs` | 2/2 in 18.671 s. |
| Frontend `npm.cmd run typecheck`, local `tsc --noEmit -p` for tsconfig.spec.json and tsconfig.browser-test.json, `npm.cmd run test:unit` | Strict checks and templates passed. Chrome Headless 116/116 in 3.13 s. |
| Frontend `npm.cmd run build` and local `ng build --configuration browserTest` | Production 12.635 s, 365.40 kB initial, estimated 99.27 kB transferred. Same initial size as 023B. Settings routes and editors remain lazy. Browser test bundle 20.912 s. Test timing hook is excluded from the production entry. |
| Backend `npm.cmd run openapi:validate` | OpenAPI 3.0.3 passed. 88 operations, 69 paths, 131 schemas and 131 distinct resolved references. Six Settings PATCH sections and eleven Settings operations. |
| Root `node --test .github/scripts/npm-preflight.test.cjs`, each package `node ../.github/scripts/npm-preflight.cjs --check` | 7/7 and both digests passed under the existing restricted bundled tar exception. No installation or hosted CI invocation. |

The top-level Jest glob omits the nested Node tests. Count only the seven validator leaf cases, excluding their grouping parent. Earlier 023A focused and full runs overlap. The 023B count of 133 included 116 Angular, one repeated backend case and four browser cases on four channels. Those are historical runs, excluded here.

### Browser coverage and reconciliation

Run `node test/browser/run.cjs --reporter=list` from frontend, with the synthetic flags above and `POINTPAL_BROWSER_ENGINE` set in turn to chromium, firefox and webkit. Edge uses chromium with `POINTPAL_BROWSER_CHANNEL=msedge`. Chromium also used `POINTPAL_SETTINGS_SHOTS=1`. No saved credentials, automatic failure images, videos or traces are part of delivery. Treat the named synthetic screenshots under ignored dist as local review material only.

Playwright discovery via `node node_modules/@playwright/test/cli.js test --list --reporter=list` reported 49 tests across six files. There are 25 authentication, onboarding and account cases, six profile/outlet, seven fiscal, seven preference and activity, three thermal and one preview timing. All four channels ran the same 49 cases including the two optional media cases.

| Browser | First run | 20 rows p50 / p95 ms | 200 rows p50 / p95 ms |
|---|---|---|---|
| Chromium | 47/49, 3.8 min | 5.2 / 8.9 | 32.1 / 51.1 |
| Firefox | 49/49, 4.6 min | 6.0 / 9.0 | 29.0 / 38.0 |
| WebKit | 49/49, 4.0 min | 9.0 / 12.0 | 60.0 / 82.0 |
| Edge | 49/49, 4.2 min | 3.5 / 5.2 | 30.9 / 69.4 |

Chromium repeated `preferences.spec.cjs` alone against a fresh namespace. All 7 passed in 58.7 s including both failures and five repeated passes. Firefox, WebKit and Edge passed all 49 without repeats. Every browser case therefore has a passing result. No timeouts, assertions, media limits or guardrails changed. This was a focused retry after a failed full Chromium run.

The [timing fixture](../../frontend/src/preview-timing.browser-test.ts) uses a disposable component in the browser-test entry. Each size has ten warmups and 30 switches between layouts, measured through Angular change detection and forced layout, excluding display compositor time. The short synthetic non-GST sample reduces the 200-item sample to 20 and scales its totals. The 250 ms and 1,000 ms p95 targets passed. The complete 023B geometry and no-posting checks ran independently of the timing hook.

[Earlier acceptance](RELEASE-ACCEPTANCE-v0.2.0.md) recorded 287 distinct cases and 362 executions, then 294 and 369 after seven CI gates. The current count is 131 Jest unit + 96 Jest integration + 30 migration leaves + 109 Settings + two new boundary cases + 116 Angular + seven tooling + 49 Playwright = **540 distinct cases**. Counting the same Playwright cases on the three additional channels adds 147, yielding **687 channel-specific executions**. Exclude repeated attempts, grouping parents, performance request loops, load cohorts, discovery commands and owner UAT. These numbers do not imply fresh hosted CI results.

## Defect register

| ID and scope | Severity | Reproduction and cause | Correction and regression evidence | Status |
|---|---|---|---|---|
| PP-QA-024-01 · BS-02, BS-10 | Medium · test reliability | Begin the media-enabled Chromium suite while the 020A/020B tests still use the exclusive decoder. Logo PUT returned 429. The first signature save did not reach UI confirmation in five seconds. The host-wide lease rejects parallel decodes. Overlap is consistent with the 429. No signature response status was captured to prove the same cause. | Separate media users in time. The isolated Chromium preferences run passed 7/7. Logo took 14.1 s and signature 12.7 s for the entire workflows. The other three browsers passed on first execution. Preserve the server's one-worker constraint. | Recovered in isolation. Avoid overlapping suites. Reopen for an isolated failure. |
| PP-QA-024-02 · T13 | Low · test harness | Converting the entire specification to plain objects for the new route test exceeded the parser's alias expansion guard. | Read operation metadata from the YAML syntax tree without expanding schema aliases. The first run passed 1/2, the corrected run passed 2/2 with the guard intact. The separate contract validator also passed. | Fixed |
| PP-QA-024-03 · BS-09 | Medium · measurement | A first loopback run shared the host with browser validation. The normal audit page measured 312.2 ms p95 versus the 300 ms planning budget. | Repetition after the browser matrix measured 96.9 ms normal and 79.7 ms long. | Within the isolated target. Retain contention data for load testing. |

The initial scheduling of the backend and browser work overlapped despite the plan's one-heavy-suite guidance. The full browser channels themselves ran sequentially. The isolated media rerun and performance repetition restore the intended measurement conditions. No production source correction was justified solely by those overlapping runs. Historical 023B clipping fixes remain covered. No new security exception is accepted.

## Performance

The [benchmark](../../backend/test/024/performance.cjs) runs separately from discovery. From backend, use the same guarded variables and `node --test --test-concurrency=1 --test-reporter=tap --test-name-pattern="Settings loopback" test/024/performance.cjs`, then repeat with `"Synthetic media"`. The server, guards, transactions, actual local replica set and HTTP client are included. Do not run browsers, other benchmarks or decoder workers concurrently.

Each API fixture uses one synthetic GST owner, 25 taxable rate categories and 1,000 tenant-scoped Settings audit entries including synthetic padding. Normal and long fixtures use 30/1,500 characters of terms and 12/240 of footer, with longer category names and sources in the second dataset. Each case has ten warmups and 100 sequential measurements. Profile reads are independent of the invoice text size. Saves alternate public terms with fresh keys and require a new version. The terminal checks require 1,110 activity rows and zero posting effects. This is a warm, single-client local measurement.

| Loopback operation | Reference p95 ms | Normal p50 / p95 ms | Long p50 / p95 ms | First run p95 normal / long ms |
|---|---:|---:|---:|---:|
| Settings read | 300 | 82.8 / 114.8 | 82.9 / 112.7 | 257.3 / 213.1 |
| Invoice preferences PATCH | 500 | 123.1 / 155.6 | 125.0 / 151.0 | 485.3 / 292.6 |
| Tax rate list | See below | 64.8 / 106.6 | 63.8 / 75.7 | 176.9 / 147.3 |
| Activity page | 300 | 72.7 / 96.9 | 62.8 / 79.7 | 312.2 / 178.6 |
| Personal profile | 300 | 23.1 / 34.8 | 17.4 / 22.2 | 81.4 / 35.9 |

The isolated run took 99.33 s, with zero unexpected HTTP outcomes in 1,000 measured requests. The first run with competing work took 175.22 s and also had zero unexpected HTTP outcomes. Worst isolated p95 headroom was 185.2 ms for reads, 344.4 ms for saves and 203.1 ms for activity.

These comparisons use the provisional [validation budgets](../VALIDATION.md#business-settings-acceptance-matrix). The FRD list target of under 1 s at 20 concurrent users is a separate load scenario. No independent numeric threshold was identified for the tax endpoint. Compare only as a reference. The old profile result of 360.2 ms versus 300 ms remains historical evidence.

The upload benchmark used eleven isolated test app cohorts of two synthetic owners each, five uploads per owner, with normal throttles. Ten warmups followed by 100 measured uploads of generated solid PNGs yielded zero HTTP failures, p50 2,788.7 ms, p95 2,961.5 ms and maximum 4,106 ms against the 5,000 ms p95 reference. Logo at 2048 × 2048 measured 3,235.3 ms p95 and signature at 1600 × 800 measured 2,919.3 ms p95, 50 samples per purpose. Signature password verification was separate at 245.4 ms p95. Wall time 341.60 s. Pixel ceilings and byte ceilings have separate correctness tests. These compressible images do not measure worst-case encoding complexity.

## Local owner handoff

**Prompt 025 update, 22 December 2026 IST.** The owner subsequently [approved manual UAT](BUSINESS-SETTINGS-MANUAL-UAT.md). The following evidence records setup at handoff only.

22 December 2026 IST · Used dedicated test project `pp016d9c2503a` for the regression. After testing, stopped only its two containers and retained the volume. Started separate project `pp024ce9e9f1a` for manual testing with a fresh Mailpit instance and an owner-only private media root. Both direct and proxied readiness returned 200, Mailpit HTTP returned 200 and SMTP greeted with 220. Chromium rendered sign-in and password recovery, redirected anonymous Settings access to login and found no preview timing hook or off-origin requests. Two verified owners, two tenants, two memberships, two outlets and two Settings records were present with one regular and one unregistered business. Zero live sessions, counters, payments, invoices or stock movements. These are setup checks only.

Working-tree review compared 163 original changed paths to 172 at completion. Nine files were added and six existing working files updated, all in test support or documentation. No original path disappeared. Git whitespace checks covered tracked, staged and untracked content. The index was empty of changes. Checked 207 local file references in the edited documents. A path and credential pattern scan covered 313 tracked or nonignored working files. All 19 candidate lines were synthetic test fixtures or OpenAPI password-policy extensions. No operational credential was identified. Both environment paths remain ignored. This is a local checkout scan, excluding ignored private files and history.

After automated testing, use a separate loopback MongoDB replica set, Mailpit and private media directory. Run [manual-uat.cjs](../../frontend/test/browser/manual-uat.cjs) from frontend with the 016 and 020A isolation variables, `NODE_ENV=test` and `POINTPAL_024_UAT=1`. This creates a fresh synthetic database each time. Leave it running for the owner. The production Angular bundle is served by a loopback test proxy on 4319. The local Nest test host on 3319 uses the checked database and ephemeral keys. Browser-test timing and reset-cookie inspection hooks are absent from this mode. Each synthetic owner starts verified, completed and signed out. Choose fresh local passwords via Mailpit as described in [owner UAT](BUSINESS-SETTINGS-MANUAL-UAT.md). No owner pass has been inferred from setup.
