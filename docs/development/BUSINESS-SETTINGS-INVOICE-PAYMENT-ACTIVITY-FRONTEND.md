# Invoice preferences, private images, payments and business activity

21 December 2026 IST · Prompt 023A · FR-BS-02, 07–10 and the preview foundation for 11

## Owner workflows

| Route | Purpose | Protection |
|---|---|---|
| `/settings/business` | Business Profile and separate logo editor | Current owner and Settings revision |
| `/settings/templates` | Invoice Preferences, sample, signature editor and link to payment visibility | Signature viewing uses `signatureRead`. Changes to the image or its visibility use `signatureWrite`. |
| `/settings/payment` | Bank, UPI, instructions and invoice visibility | Each command uses `payment` |
| `/settings/history` | Read-only business changes | Separate from `/settings/account/activity` |

The routes share the existing shell, onboarding guard, allowlisted return paths and [Settings API](../../frontend/src/app/core/settings/settings-api.ts). The API derives scope and checks current permissions. Each editor stages one intent at a time. Finish or discard form edits before choosing an image. Mandatory session changes bypass discard prompts.

## Private images

[AssetEditor](../../frontend/src/app/features/settings/asset-editor.ts) checks file size, PNG or JPEG headers and dimensions before browser decoding. Logo limits are 2 MiB and 2048 × 2048. Signature limits are 1 MiB and 1600 × 800. The [server processor](BUSINESS-SETTINGS-MEDIA-IMPLEMENTATION.md) enforces the full policy and retains immutable historical versions. PUT sends one multipart file with a generic name. PUT and DELETE carry Settings-Version and an idempotency key. Removal requires confirmation and clears dependent visibility.

A local preview is explicitly unsaved. After confirmation refetch the processed logo. Viewing the current signature always starts with an explicit password prompt. The server can authorize repeated reads until expiry at the same version. This editor discards the grant after one GET. Only an authenticated blob becomes a temporary URL. Clear it on close, replacement, removal, component disposal or scope loss. Protected viewing also ends at expiry, on hiding the page, a new verification or conflicting snapshot. A cross-tab close notice carries no proof or business data. The signature is a visual mark only.

## Invoice and sample

[InvoicePage](../../frontend/src/app/features/settings/invoice-page.ts) submits changed fields only. A4 and 80 mm are selectable. Contact and amount in words are optional. Logo and signature depend on active bindings. Terms allow 1,500 characters and 20 lines, footer 240 and three. Empty edits send null. Public text validation rejects markup, links and likely payment information. Invalid drafts stay out of the sample.

[InvoicePreview](../../frontend/src/app/features/settings/invoice-preview.ts) generates local seller, buyer, document, item and tax fixtures. Pick intra-state, inter-state or non-GST, one or 200 items, fit width or actual size. Each page carries the sample watermark. Marks and payment details are placeholders. Values are precomputed decimal strings. Words use integer paise and Indian English grouping. The preview has no HTTP, storage or posting dependency.

The A4 surface uses 186 × 273 mm with room to grow for wrapping. The 80 mm foundation uses a continuous 72 mm content width. The 48 mm trial width is reserved and 58 mm stays disabled. A focusable region scrolls independently at actual size. Responsive controls, accessible labels, associated errors and keyboard dialogs reuse the existing [foundation](BUSINESS-SETTINGS-FRONTEND-FOUNDATION.md).

## Payment privacy and recovery

[PaymentPage](../../frontend/src/app/features/settings/payment-page.ts) displays presence, a bank suffix and constant UPI mask. Replacement starts blank. Confirm the account number locally and keep leading zeros. Shape validation cannot establish account ownership or UPI validity. A command replaces or removes one group, or explicitly sets both visibility flags. Changed destinations are hidden until enabled. Instructions allow 500 characters and eight lines and require a visible method for future output. Encryption stays in the [backend](BUSINESS-SETTINGS-INVOICE-PAYMENT-IMPLEMENTATION.md).

[EditorPage](../../frontend/src/app/features/settings/editor-page.ts) captures the command before verification and rechecks scope, snapshot, revision and intended payload before sending. The shared store keeps only the section, key and receipt for payment and media. The editor alone retains pending private input for deliberate identical retry. A missing response triggers receipt checks. Never replay automatically. A confirmed change, discard or session loss clears private inputs. Conflicts preserve drafts pending explicit recovery. No payment credentials, image content or grants are written to browser storage.

## Business activity

[ActivityPage](../../frontend/src/app/features/settings/activity-page.ts) maps 24 action identifiers covering profile, outlet, registration, rates, financial defaults, numbering, template, invoice preferences, media and payment. Unknown actions use a neutral label. Render the actor ID, optional outlet ID, changed field names, committed revision and India timestamp using the selected date format. Preserve server ordering and the opaque cursor. An action change starts a fresh 25-row page. Retry restarts the query. A revision change in another tab refreshes page one with the current action still selected. Late results cannot replace a newer filter or scope.

## Evidence and limits

See [Angular tests](../../frontend/src/app/features/settings/preferences.spec.ts), [browser tests](../../frontend/test/browser/preferences.spec.cjs) and the [validation record](../VALIDATION.md#prompt-023a-invoice-payment-and-activity). Final thermal readability, paper breaks, printer qualification and the conditional 58 mm assessment remain outside this stage. Owner UAT and manual accessibility review remain open. No real invoice, number allocation, payment collection or PDF is produced.

21 December 2026 IST · [Prompt 023B](BUSINESS-SETTINGS-THERMAL-VALIDATION.md) adds preview pagination, continuous and simulated roll layouts, print styles and a 48 mm test-only comparison. Device qualification remains separate. The available templates and save workflow are unchanged.
