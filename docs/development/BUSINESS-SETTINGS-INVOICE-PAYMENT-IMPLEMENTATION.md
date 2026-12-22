# Invoice preferences, protected payment settings and business activity

20 December 2026 IST · Prompt 020B · FR-BS-07, FR-BS-08, FR-BS-09, FR-BS-10, FR-BS-11

## Owner commands

Use the existing authenticated `/api/v1/settings` resource on migration 006. GET returns the current version, presets, optional visibility flags and masked hints. PATCH requires one section, the expected version and Idempotency-Key. Client-supplied tenant, actor, asset identifiers, arbitrary template fields and mixed actions are invalid. Read a lost result with Settings-Receipt-Key under the same owner. An identical committed intent returns its prior receipt. Different intent under that key or stale settings returns 409.

**Invoice.** Standard A4 defaults to standard-a4 / 1 / A4. The thermal-80 preset uses thermal-80 / 1 / thermal. Missing flags read as false. Optional showContact, amountInWords, showLogo and showSignature cannot suppress mandatory document particulars. Enabling either mark checks the current tenant's ready binding in the same transaction. Submitting showSignature requires the separate signature write permission and a signatureWrite grant. Asset removal clears visibility and preserves immutable historical versions. Both writers serialize on the settings version.

Terms allow 1500 Unicode code points and 20 lines. Footer allows 240 and three. New onboarding terms use the same public text rules as the invoice editor. Normalize CRLF and CR to LF, apply NFC and trim outer whitespace. Reject blank text, control characters, markup, expressions and identifiable payment patterns in public invoice text. Future renderers must escape text. Screening rejects runs of six or more digits, including space- or hyphen-separated digits. This may also reject some harmless numeric text. Screening cannot detect disguised payment data. Preserve omitted values, including unambiguous legacy template terms. Changes use the root terms field. Null clears both terms sources or clears the optional footer. Never use user-defined templates. The 58 mm preset stays disabled pending 023B and separate approval. No browser preview, printer compatibility or statutory rendering is validated here.

**Payment.** Obtain a payment grant from POST /settings/verify-password for every new payment intent. It is bound to the current tenant, owner, membership, outlet, session family, purpose and revision for at most five minutes. A new committed command consumes the grant, including a no-op. A failed transaction rolls back consumption. Omitted groups stay unchanged. Do not echo a hint, send null, or include password confirmation.

| One action per payment command | Effect |
|---|---|
| replaceBank | Full holder and bankName, optional branch, each 1–120 characters. Omitted branch clears it. Preserve all 6–34 ASCII accountNumber digits. IFSC uses four uppercase letters, zero and six uppercase alphanumerics. |
| replaceUpi | Case-preserving upiId up to 128 characters with one @. Each side requires a letter or digit. ASCII dot and hyphen are allowed, underscore only on the left. |
| replaceInstructions | Bounded plain text up to 500 characters and eight lines, encrypted independently. |
| removeBank, removeUpi, removeInstructions | Clear only the chosen group. Removing an absent group is a no-op. |
| visibility | Supply both showBank and showUpi. A true flag requires its method. Changing or removing a destination hides it until explicitly confirmed. |

Changes are compared by normalized plaintext inside the protected service. A no-op retains the original envelope, visibility, timestamps and version. The last removal unsets payment. Instructions are eligible for future output only with a visible method. The API provides presence, a four-star bank mask plus the last four digits, a constant ****@**** UPI hint and flags. No full reveal. Structural validation does not verify ownership, bank routing or handle existence.

## Local configuration and continuity

Use protected configuration. See [the commented placeholders](../../backend/.env.example). Never commit material. Leave both payment variables absent if no payment capability is needed. Unconfigured businesses still read empty summaries. Protected writes and reads requiring missing material fail with 503 PAYMENT_UNAVAILABLE. Partial or ambiguous configuration fails at startup.

- PAYMENT_ACTIVE_KID selects exactly one key. IDs are case-sensitive, 1–64 characters, start with an ASCII alphanumeric and otherwise allow alphanumerics, period, underscore or hyphen.
- PAYMENT_KEYRING uses comma-separated id=hex entries without whitespace. Each entry requires independently generated 32-byte material represented by 64 hexadecimal characters. Repeated IDs, repeated or obviously weak material, and reuse of JWT, outbox, Settings cursor or receipt material are rejected. Do not use passwords. No startup generation or key storage in MongoDB.
- Use [Node authenticated encryption](https://nodejs.org/docs/latest-v22.x/api/crypto.html) with AES-256-GCM per normalized JSON group. Version 1 stores schema, kid and BSON binary nonce (12 random bytes), ciphertext (1–4096 bytes) and tag (16 bytes). AAD consists of PointPalPayment, decimal schema 1, key ID, lowercase tenant and settings ObjectId hex strings and bank, upi or instructions. Encode each element as its four-byte unsigned big-endian byte count followed by UTF-8. The mutable revision is excluded.
- The authorized receipt check precedes encryption. A candidate is prepared once outside the retryable transaction. Reauthorize, consume the grant, verify all existing groups before use or overwrite, apply the versioned change, append field-only events and insert the keyed receipt atomically. Unsupported, unreadable or unauthenticated groups block disclosure and modification. Independent business activity remains readable.
- Add a new ID and key, retain old decrypt-only keys, then switch the active ID consistently. Never change material under an existing ID. Retain recoverable keys separately from encrypted backups. The local per-process count is an additional limit only. Custodians must bound total invocations across processes, restarts and restores and rotate before 2^32 invocations under one key. Multi-instance accounting and managed custody are deployment prerequisites. No automatic rewrap. Any future rewrap requires separate authorization, fresh nonces, version checks, audit and recovery evidence before key retirement.

## Business history and release boundary

GET /settings/audit uses the existing tenant and domain index. Filter by exact action. Order descending by UTC instant and ID, using a signed cursor and tenant-scoped anchor. Page size defaults to 25 and is capped at 100. Return the contracted actor ID, action, timestamp, changed field identifiers, committed revision and applicable outlet ID. Human labels belong to the client. Keep personal /audit separate.

Invoice changes emit settings.invoice.update and, for a preset change, settings.template.change. Payment events use settings.payment followed by bank, upi or instructions and replace or remove. settings.payment.visibility records changed flags, including implicit clearing. Earlier profile, outlet, registration, rates, financial, numbering and asset events use the same redacted projection. Never store before/after payment values in history, errors or receipts.

See [test evidence](../VALIDATION.md#prompt-020b-local-backend-validation) and [traceability](../API-traceability.md). Rendering, collection, QR codes, gateways, external validation, deployment and rotation jobs remain outside this stage.
