# PointPal Customer Management Angular implementation

23 December 2026 IST · v0.4.0 · Prompt 029 · Local evidence for owner review

[Approved design](CUSTOMER-MANAGEMENT-DESIGN-v0.4.0.md) · [Delivery plan](CUSTOMER-MANAGEMENT-IMPLEMENTATION-PLAN.md) · [Tracker](CUSTOMER-MANAGEMENT-IMPLEMENTATION.md) · [Backend evidence](CUSTOMER-MANAGEMENT-BACKEND-IMPLEMENTATION.md) · [API trace](../API-traceability.md#customer-management-design-trace)

## Routes and operations

The [lazy customer feature](../../frontend/src/app/features/customers/customer.routes.ts) is mounted inside the business shell. Authenticated and completed-onboarding guards are unchanged. The existing module link highlights all five views. Static new precedes the ID match. The [typed client](../../frontend/src/app/core/customers/customers-api.ts) uses the same-origin API, Bearer interceptor and a 15-second request timeout.

| Path | Requirements | API operations and behavior |
|---|---|---|
| /customers | CM-01, CM-08 | getCustomers and searchCustomers. Browse separate lifecycle partitions, filter on registration, order by name or use exact phone/GSTIN order. The table becomes stacked cards at narrow widths. Only masked contact hints appear. |
| /customers/new | CM-02, CM-04–07, CM-10 | checkCustomerDuplicates, postCustomers and getCustomerReceipt. Enter either classification independently of registration and pricing. |
| /customers/:id | CM-03–07, CM-09–10 | getCustomersId, postCustomersIdArchive, checkCustomerDuplicates, postCustomersIdRestore and getCustomerReceipt. Confirm lifecycle changes, preserve identity and make composition read-only. |
| /customers/:id/edit | CM-03–07, CM-10 | getCustomersId, checkCustomerDuplicates, patchCustomersId and getCustomerReceipt. Send changed fields only and show the current record beside a stale draft. |
| /customers/:id/activity | CM-11 | getCustomerActivity. Newest first, IST, revision, actor ID, action and field identifiers. No before/after values or cross-domain feeds. |

CM-12 remains a boundary. No transactions page, financial posting, exports, credit enforcement or fictitious balances. The seller’s settings and posted snapshots are untouched. See [OpenAPI](../openapi.yaml) for wire shapes. This stage required no backend contract changes.

## Interaction and security decisions

- The feature holds the submitted directory query, cursor stack and scroll position in the current authenticated session only. A superseded subscription is cancelled. Back restores the page. A mutation clears page anchors. A rejected cursor offers a first-page reset. No private search term enters a URL.
- Typed reactive controls serialize a closed profile. Optional blanks are omitted on create and become explicit nulls only for cleared values on edit. Zero credit days is preserved. Unset price tier inherits the current business tier. GSTIN shape and state, supported Indian states, billing consistency and optional PIN checks give early feedback. The API remains authoritative. Registration changes that remove GSTIN require confirmation.
- Address groups can be added and removed independently. Copy billing takes a single snapshot and requires confirmation before replacing shipping. Required fields have accessible names, errors have described-by references, and validation moves focus to a live summary.
- Duplicate review and commit share one 192-bit random command key. The Material dialog opens on a non-override action, lists masked matches and overflow, and requires a separate unchecked acknowledgement for a GSTIN match. Cancellation returns focus. Expired or stale reviews require a new deliberate submission. The server validates its own evidence and expiry.
- While saving or reconciling, the draft is locked. A normalized input comparison avoids accidental full updates. On a version conflict the user can explicitly discard or reapply only edited fields against the latest version. Reapplying a changed address replaces its whole group. Reapplication never saves. A newly archived record becomes read-only.
- A network or server failure after dispatch leaves one in-memory attempt. Check save result sends the key only in a header. A 404 is unconfirmed and enables an explicit retry of the unchanged key, intent and proof. The existing interceptor retries eligible reads only. Navigation warns about losing a draft or pending recovery key. No automatic mutation retry or offline queue.
- Session or permission loss removes the customer outlet, clears feature state and dismisses customer dialogs. Late responses cannot rehydrate another identity. A missing or foreign customer has the same unavailable view. Generic errors and sanitized support references avoid echoing backend details.

## Local browser harness

[Fixture setup](../../frontend/test/browser/customer-fixture.cjs) accepts an explicitly selected random-suffix 016 test namespace with a verified terminal 007 inventory. It uses the existing direct loopback rs0 guard. It copies only collection options, indexes and the seven terminal migration records into a fresh empty guarded test namespace. Exact 007 inspection runs again before Nest starts. Source application records are never read or transferred. No migration runner executes in this mode. Application requests create synthetic records only in the isolated copy. The browser backend generates independent process-local keys. All test email goes to local Mailpit.

The usual browser ports were occupied. The opt-in 029 harness pins its API to 127.0.0.1 on 3329 and browser proxy to 4329. Existing service processes, port checks and prior harness defaults remain intact. The exact test origin is shared by Playwright, the proxy, the owner helper and the backend. Production configuration and Angular application URLs remain unchanged.

Use the compiled Prompt 028 backend and Angular browserTest build. In frontend/ set NODE_ENV=test, POINTPAL_016_ISOLATED=1, POINTPAL_029_ISOLATED=1, POINTPAL_029_SOURCE to the verified test namespace and POINTPAL_BROWSER_ENGINE to the selected engine. Full Settings regression also needs POINTPAL_020A_ISOLATED=1 and POINTPAL_020A_TEST_ROOT set to a newly created owner-only private test folder outside the repository and temporary tree, with non-executable file inheritance. Capture only synthetic Chromium fixtures using POINTPAL_029_CAPTURE=1. No passwords, JWTs or cookies are recorded.

```powershell
npm.cmd run typecheck
node node_modules/typescript/bin/tsc --noEmit -p tsconfig.browser-test.json
node node_modules/typescript/bin/tsc --noEmit -p tsconfig.spec.json
npm.cmd run test:unit
npm.cmd run build
npm.cmd run build -- --configuration browserTest
node test/browser/run.cjs customers
node test/browser/run.cjs
```

[Angular tests](../../frontend/src/app/features/customers/customers.spec.ts) check closed serialization, nullable patches, inheritance, credit, Unicode, GST and address rules, safe errors, methods, headers, pagination and request cancellation. [Playwright tests](../../frontend/test/browser/customers.spec.cjs) use the real isolated Nest API and Mailpit. Controlled fault cases expire a review in the client, corrupt a cursor, interrupt a response after a real create, drop a request before dispatch, and inject 401 and 503 responses. The previously verified server-side proof lifetime and tenant checks remain covered by Prompt 028.

## Build and browser evidence

Angular CLI production bundle totals changed from 365.40 to 365.82 kB raw and from 99.27 to 99.29 kB estimated transfer. The new customer-routes lazy chunk is 49.54 kB raw and 13.54 kB estimated transfer. Shared chunks can also be requested on first navigation. The browserTest configuration built separately and is excluded from these production figures.

| Check | Evidence |
|---|---|
| TypeScript | Application, browser-test and Jasmine strict checks passed. Both production and browserTest builds passed Angular strict template compilation. |
| Karma | Chrome Headless executed 128/128 successfully, including 12 new tests. The sandboxed GPU child failed to start, so the same command ran outside the sandbox. No assertion, security flag or timeout was relaxed. |
| Chromium | Initial full run 57/58 in 3.7 min. The failing test combined two scenarios in one signed-out browser context. Both separated scenarios passed in 6.9 s. Final customer file 10/10 in 46.1 s. The full run passed the 49 existing checks. |
| Firefox | All 59 passed together in 5.4 min. |
| WebKit | Full run 55/59 in 12.8 min. Four Settings failures during a timing interruption included an Outlet click timeout, a Mailpit request timeout and two unsuccessful signup responses. The complete six-test Settings file passed on a fresh fixture in 37.8 s. The interruption cause is unconfirmed. |

All 59 final cases have passing evidence on each engine, including the ten customer cases. This totals 177 distinct engine and test combinations across initial runs and focused reruns. Authentication, onboarding, account, Settings, private media and preview regressions were included. Retain the first failures for integrated regression review.

### Defects and adjustments

- An initial test used label text including a visual required marker. The textbox locator now checks the exact accessible name.
- Chromium reproduced a blocked cross-tab logout redirect during editing. Session loss had already cleared the protected outlet when the router checked the dirty guard. The guard now allows a removed component to leave, while live drafts still require confirmation. Cross-tab logout and a rejected mutation both clear private content.
- Applying filters replaced the cursor stack referenced by the pager. Browser Back returned 25 rows instead of the final two of 27. Resetting the same stack in place fixed this. A regression checks both pages, sort, filtering and a rejected cursor.
- The first combined route and isolation test used API-only login after visiting a signed-out route. This did not reset the client's sign-out fence. The signed-out redirect and tenant isolation now run in separate browser contexts. Authentication code and session protection are unchanged.
- The first operation in duplicate review is now a safe return to the draft. Escape restores focus to Save. Review approval after expiry is disabled, and a new review requires an explicit action.

## Responsive and accessibility evidence

The ignored directory frontend/dist/029/ contains nine opt-in Chromium captures using synthetic records. Account and actor metadata are masked. Recreate these with the customer spec and capture flag after building.

| Surface | Files |
|---|---|
| Directory | directory-desktop.png, directory-768.png, directory-320.png |
| Create and edit | form-desktop.png, form-mobile.png, edit-desktop.png |
| Detail and activity | detail-mobile.png, activity-desktop.png |
| Confirmation | duplicate-dialog.png |

Desktop coverage used 1440 CSS pixels, tablet 768 and narrow mobile 320. Checks included directory and form reflow at 200% root text, no horizontal document overflow, a narrow detail and timeline, labeled address groups, validation alert focus, Enter search, review focus, keyboard confirmation, Escape and focus restoration. These checks do not certify WCAG compliance or replace physical-device and screen-reader testing.

## Repository checks

OpenAPI validation passed with 93 operations, 74 paths, 142 schemas and 153 distinct local references. Checked 300 local links, 56 anchors and 98 Markdown tables across 14 documentation and contract files, including prior work. Tracked and new-file whitespace checks and the credential-pattern scan passed. Git reported existing line-ending notices for two backend files. The staged diff was empty. All nine PNG files were verified ignored by Git.

## Handoff

No backend changes, Atlas access, migration execution, dependency changes, Git publication or deployment. No pending customer test failure. The next stage is integrated regression, security, performance and owner UAT only after approval. Retest the WebKit timing risk there. The browser must retain the tab for uncertain-response reconciliation. Closing it discards the recovery key by design.

23 December 2026 IST · Prompt 029 · Initial frontend implementation and local verification record.
