# Business Settings frontend foundation

## Prompt 023A amendment · 21 December 2026 IST

The [remaining business screens](BUSINESS-SETTINGS-INVOICE-PAYMENT-ACTIVITY-FRONTEND.md) activate templates, payment and history. Profile and templates host separate image actions. The editor retains private drafts locally for receipt recovery. The shared store retains only retry metadata for media and payment. Verification uses distinct signature read, signature write and payment purposes. A value-free close message invalidates protected views in other tabs. Personal routes remain separate. See [the isolated harness](../VALIDATION.md#prompt-023a-invoice-payment-and-activity) for test media and synthetic key isolation.

## Prompt 022 amendment · 20 December 2026 IST

The [fiscal editors](BUSINESS-SETTINGS-TAX-FINANCIAL-NUMBERING-FRONTEND.md) extend this foundation to five business routes. Invoice preferences, payment settings and business activity remain planned. [EditorPage](../../frontend/src/app/features/settings/editor-page.ts) now owns navigation, reset, conflict and save handling across all five. The API union includes registration, financial, rate lifecycle and numbering commands. PasswordDialog and the protected save path cover registration and numbering. The isolated 006 suite now has thirteen Settings scenarios per engine, with additional opt-in screenshots under ignored `frontend/dist/022`.

## Original Prompt 021 scope

20 December 2026 IST · Prompt 021 · FR-BS-01 and FR-BS-04 · [Validation](../VALIDATION.md#prompt-021-angular-settings)

## Navigation and access

The existing business layout hosts the [lazy Settings routes](../../frontend/src/app/features/settings/settings.routes.ts). The approved [design](BUSINESS-SETTINGS-DESIGN-v0.3.0.md) calls the default child `business`. Both `/settings` and `/settings/profile` open `/settings/business`. The other editable destination is `/settings/outlet`. Under Personal Settings, `/settings/account`, `/settings/account/security` and `/settings/account/activity` keep their existing component. Six future business destinations are labelled Planned without links. Unknown paths use the application fallback. Only fixed local paths are accepted on login return.

[SettingsShell](../../frontend/src/app/features/settings/settings-shell.ts) provides a store for the lifetime of the route. Existing session and completion guards protect navigation. The API checks verified identity, active owner membership, tenant, completion and the current active outlet. The browser sends no scope IDs. Bearer requests reuse the same-origin [auth interceptor](../../frontend/src/app/core/auth/auth-interceptor.ts). Cookie coordination, trusted Origin and CSRF rules stay unchanged. A rejected mutation is never automatically repeated after refresh.

## Reading and saving

- [SettingsApi](../../frontend/src/app/core/settings/settings-api.ts) types the safe GET projection and two PATCH commands on `/api/v1/settings`. The response includes registration and financial summaries, series, preferences, masked payment metadata and asset availability. It carries no signature content or payment keys.
- [SettingsStore](../../frontend/src/app/core/settings/settings-store.ts) shares one in-memory snapshot across editors. It deduplicates pending reads, compares scope and request generation before applying results and clears drafts and keys on scope loss or disposal. An invalidation on BroadcastChannel carries only the word `changed`. Clean forms refresh. Dirty forms keep their edits and require explicit reload. Version checks also protect browsers without channel delivery.
- Each distinct intent uses a random UUID in `Idempotency-Key`. Profile uses Settings version V. Outlet requires V and its own version O. Save locks submissions until the response and canonical read complete. PATCH returns a receipt. GET supplies normalized values and both current versions. HTTP 409 keeps the draft for review and requires deliberate discard and reload. There is no merge or automatic rebase.
- After uncertain delivery, GET uses `Settings-Receipt-Key`. Each check makes at most two reads with a delay before the second. Missing proof leaves the outcome unresolved. The owner can check again or explicitly confirm an identical retry with the original command and key. A confirmed save awaiting fresh data allows reads only. After losing the key, review activity with support before another attempt.
- Field errors use allowlisted paths and local messages. Generic rejections remain page-level. The UI shows safe support references where available. Read failure offers retry. Account loss bypasses draft prompts. No Settings payloads, receipts or tokens enter browser storage.

## Editors and reuse

[SettingsEditor](../../frontend/src/app/features/settings/settings-editor.ts) shares [typed form logic](../../frontend/src/app/features/settings/settings-form.ts) and [controls](../../frontend/src/app/features/settings/settings-controls.ts) between two explicit layouts. Legal name and outlet name are required in their respective sections. Profile also accepts trade name, constitution and HTTPS website. Each section owns its email, phone and address. Normalize NFC and outer whitespace, count code points, lowercase only email domains and reject controls. Save sends changed fields only. Clear nullable fields with null. Replace the entire address, omitting empty line 2. State and country come from the current snapshot. The read-only State/UT labels mirror the backend onboarding catalogue because completed setup omits the options. Keep them aligned on catalogue updates. PIN uses the onboarding rule, without postal verification.

Copy requires confirmation, replaces only the editable outlet address fields and leaves contacts intact. The draft remains editable. Saving uses the ordinary outlet command with both original revisions. Later profile changes never synchronize either address. No create, switch or delete operation is exposed.

Use the section heading, labelled fields, address group, actions and Material confirmation where the semantics match. Keep new sections explicit, extend the typed command union and reuse receipt handling. A protected command will also need the purpose-bound password flow before it can be enabled. Prompt 021 excludes media controls, tax, financial, numbering, invoice, payment and business history screens.

## Interaction and verification

The existing application header and module navigation remain in place. Below desktop widths the Settings menu collapses. Small phones also get a module disclosure. Container sizing adapts columns to available form width. Color tokens, route focus, associated inline messages, live statuses, keyboard focus and Material dialog focus restoration support the WCAG 2.2 AA target. Dirty navigation and Cancel require confirmation. The native unload listener exists only during meaningful edits and depends on browser support.

The [Angular tests](../../frontend/src/app/features/settings/settings.spec.ts) cover routes, revisions, errors, drafts, receipt retry and session loss. The [Playwright scenarios](../../frontend/test/browser/settings.spec.cjs) use a fresh synthetic migration 006 database, Mailpit, the Nest app and direct persistence assertions. Set `POINTPAL_016_ISOLATED=1` only on an isolated loopback rs0 environment. The existing 005-only browser mode omits these six scenarios. The test-only provider targets the checked random database, following the backend 017 fixture. No runtime allowlist changes. Optional `POINTPAL_SETTINGS_SHOTS=1` captures synthetic Settings screens under ignored `frontend/dist/021`. Do not publish test artifacts. Automated checks and rendered review leave manual assistive technology and owner UAT outstanding.
