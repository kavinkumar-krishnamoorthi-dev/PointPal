# GST and Tax, Financial Settings and Document Numbering

20 December 2026 IST · Prompt 022 · FR-BS-03, FR-BS-05 and FR-BS-06

Three lazy routes reuse the [Settings shell](BUSINESS-SETTINGS-FRONTEND-FOUNDATION.md), authenticated return paths, onboarding check and shared owner snapshot. The server derives scope and decides whether a change is still allowed.

## GST and Tax

At `/settings/tax`, [TaxPage](../../frontend/src/app/features/settings/tax-page.ts) shows the registration type, state, registered address, GSTIN presence and registration lock. GET deliberately omits the GSTIN. For regular GST enter it again when editing. The [form](../../frontend/src/app/features/settings/tax-form.ts) checks uppercase structure and state prefix with the onboarding rules. This provides no external verification. The backend alone can compare the existing entity identifier.

Registration replaces the registered and outlet addresses together with one State/UT, validated PINs, Settings version and outlet version. Non-GST omits the GSTIN and removes GST pricing. Changes take effect today in India. The server rechecks drafts, counters and other fiscal dependencies at save. A refusal keeps the draft for review. There is no history override or future registration date.

[RateList](../../frontend/src/app/features/settings/rate-list.ts) uses the server order and lifecycle labels active, scheduled and inactive (shown as retired). Status, category history and as-of date start a new query. Load more retains the applied filters and opaque cursor, including across India midnight. Pages contain up to 25 rows. Late or stale results cannot replace the current list.

Regular GST owners can create a category effective today or later. Taxable percentages must be positive and at most 100. Exempt, nil-rated and non-GST each require zero. Canonicalization uses decimal text with up to six fractional digits. Dates stay in YYYY-MM-DD. Confirm retirement or an atomic successor after today in India and after the previous start. End dates are exclusive. Both operations send the current row and Settings versions. The successor POST identifies the category. Retirement targets the row ID. History stays intact. A confirmed write refreshes Settings and the list.

## Financial Settings

At `/settings/financial`, [FinancialPage](../../frontend/src/app/features/settings/financial-page.ts) sends only changed tier, date format, Indian grouping and, for regular GST, inclusive or exclusive pricing. An absent pricing choice stays unset until selected. These defaults affect future drafts. The fixed summary shows INR, Asia/Kolkata, April–March, integer paise, three quantity and six cost decimals, moving weighted average and blocked negative stock. None enters the PATCH.

## Document Numbering

At `/settings/numbering`, [NumberingPage](../../frontend/src/app/features/settings/numbering-page.ts) saves both formats together. Keep existing prefixes such as INV and CN. Choose missing legacy fields explicitly. A locked series must remain identical. A locked incomplete format blocks the joint save pending review. PR stays reserved for purchase returns.

The [pure preview](../../frontend/src/app/features/settings/numbering.ts) joins a distinct 1–6 letter uppercase prefix, optional YYZZ and padded sample 1 with no separator, a hyphen or a slash. At 1 April 2026 in Kolkata, INV with YYZZ, hyphens and four digits changes from `INV-2526-0001` to `INV-2627-0001`. Capacity is 10 raised to the selected width (1–10) minus one. The full format must fit 16 characters at capacity. Preview does no counter reads. Neither preview nor save allocates a number.

## Verification and recovery

[EditorPage](../../frontend/src/app/features/settings/editor-page.ts) validates and captures the exact intent. Only registration and numbering currently open [PasswordDialog](../../frontend/src/app/features/settings/password-dialog.ts). The caller fixes the purpose. The dialog accepts the current password, supports password managers, prevents double submission, clears the field on submission and close, and stops retries on rate limiting. Cancel preserves the draft and returns focus. Late responses after cancellation are discarded.

The server binds a five-minute grant to the user, session family, scope, purpose and Settings version. The editor checks expiry, scope, snapshot, draft revision and command equality before sending the grant once in `Settings-Grant`. It clears the result immediately. No proof enters persistent storage, shared state, URLs, retry intents or cross-tab notices. Conflicts, session loss and destruction close verification. The server checks validity again at mutation time.

The [store](../../frontend/src/app/core/settings/settings-store.ts) keeps a single pending intent and applies canonical reads after success. Cross-tab notices carry only `changed`. Dirty drafts survive conflicts. Review and explicitly discard to reload. Field errors use allowlisted paths and local messages. After uncertain delivery, check the original receipt before considering an explicit identical retry. That retry retains the original key and needs fresh verification for protected writes. Auth refresh never replays a save.

## Interaction and reuse

The shared controls provide labelled inputs, associated errors, focus management, live feedback, dirty navigation checks and a temporary unload warning. Rate rows stack on narrow screens and lifecycle status is textual. Mandatory session redirects bypass draft prompts.

[Angular cases](../../frontend/src/app/features/settings/fiscal.spec.ts) cover form rules, cursor handling, version conflicts, dialog lifecycle and recovery. [Browser cases](../../frontend/test/browser/fiscal.spec.cjs) use the isolated migration 006 harness and check persisted state, real lock races, backend formatter parity and unchanged counters. See the [validation record](../VALIDATION.md#prompt-022-fiscal-settings) for results, screenshots and limits.

For 023A reuse the typed [API](../../frontend/src/app/core/settings/settings-api.ts), editor checks, confirmation, feedback and receipt handling where applicable. The dialog also recognizes `payment`, `signatureRead` and `signatureWrite`. Each needs explicit wiring and separate tests before use. Invoice, payment and business activity remain planned. Owner UAT and manual assistive technology review remain outstanding.
