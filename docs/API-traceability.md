# API traceability

Use OpenAPI implementation markers and dated amendments. The local Business Settings backend supports eleven operations and six PATCH sections as of Prompt 020B. Angular integrates all eleven through 021, 022 and 023A. Combined FRD IDs refer to all listed requirements.

| FRD | Method | Path |
|---|---|---|
| FR-AUTH-01 | POST | /auth/signup |
| FR-AUTH-01 | POST | /auth/verify-email |
| FR-AUTH-01 | POST | /auth/resend-verification |
| FR-AUTH-01 | GET | /auth/onboarding |
| FR-AUTH-01 | POST | /auth/onboarding/complete |
| FR-AUTH-02 | POST | /auth/login |
| FR-AUTH-03 | POST | /auth/forgot-password |
| FR-AUTH-03 | POST | /auth/reset-password |
| FR-AUTH-04 | POST | /auth/refresh |
| FR-AUTH-04 | POST | /auth/logout |
| FR-DASH-01/02 | GET | /dashboard |
| FR-CUS-02 | GET | /customers |
| FR-CUS-01 | POST | /customers |
| FR-CUS-01 | GET | /customers/{id} |
| FR-CUS-01 | PATCH | /customers/{id} |
| FR-CUS-02 | POST | /customers/{id}/archive |
| FR-CUS-03 | GET | /customers/{id}/transactions |
| FR-SUP-02 | GET | /suppliers |
| FR-SUP-01 | POST | /suppliers |
| FR-SUP-01 | GET | /suppliers/{id} |
| FR-SUP-01 | PATCH | /suppliers/{id} |
| FR-SUP-02 | POST | /suppliers/{id}/archive |
| FR-SUP-03 | GET | /suppliers/{id}/transactions |
| FR-PRD-03 | GET | /products |
| FR-PRD-01 | POST | /products |
| FR-PRD-01 | GET | /products/{id} |
| FR-PRD-01 | PATCH | /products/{id} |
| FR-PRD-03 | POST | /products/{id}/archive |
| FR-PRD-02 | GET | /products/import-template |
| FR-PRD-02 | POST | /products/import-preview |
| FR-PRD-02 | POST | /products/bulk-import |
| FR-SAL-03 | GET | /invoices |
| FR-SAL-03 | GET | /invoices/{id} |
| FR-SAL-01 | POST | /invoices |
| FR-SAL-01 | PATCH | /invoices/{id} |
| FR-SAL-01 | DELETE | /invoices/{id} |
| FR-SAL-02 | POST | /invoices/{id}/issue |
| FR-SAL-04 | POST | /invoices/{id}/payments |
| FR-SAL-04 | POST | /payments/{id}/reverse |
| FR-SAL-04 | POST | /invoices/{id}/refunds |
| FR-SAL-05 | POST | /invoices/{id}/credit-notes |
| FR-SAL-05 | GET | /credit-notes/{id} |
| FR-PUR-03 | GET | /purchases |
| FR-PUR-03 | GET | /purchases/{id} |
| FR-PUR-01 | POST | /purchases |
| FR-PUR-01 | PATCH | /purchases/{id} |
| FR-PUR-01 | DELETE | /purchases/{id} |
| FR-PUR-02 | POST | /purchases/{id}/post |
| FR-PUR-03 | POST | /purchases/{id}/payments |
| FR-PUR-03 | POST | /supplier-payments/{id}/reverse |
| FR-PUR-03 | POST | /purchases/{id}/refunds |
| FR-PUR-04 | POST | /purchases/{id}/returns |
| FR-PUR-04 | GET | /purchase-returns/{id} |
| FR-SAL-03 | GET | /invoices/{id}/pdf |
| FR-INV-01 | GET | /inventory |
| FR-INV-03 | GET | /inventory/movements |
| FR-INV-04 | GET | /inventory/alerts |
| FR-INV-02 | POST | /inventory/adjustments |
| FR-EXP-02 | GET | /expenses |
| FR-EXP-01 | POST | /expenses |
| FR-EXP-01 | PATCH | /expenses/{id} |
| FR-EXP-01 | POST | /expenses/{id}/void |
| FR-EXP-02 | GET | /expense-categories |
| FR-EXP-02 | POST | /expense-categories |
| FR-EXP-02 | PATCH | /expense-categories/{id} |
| FR-EXP-02 | POST | /expense-categories/{id}/archive |
| FR-RPT-01/02/03/04 | GET | /reports/{type} |
| FR-RPT-05 | GET | /reports/{type}/export |
| BS-01/02/03/04/05/06/07/08/10/11 | GET | /settings |
| BS-01/03/04/05/07/08/11 | PATCH | /settings |
| BS-06 | PATCH | /settings/numbering |
| BS-03 | GET | /settings/tax-rates |
| BS-03 | POST | /settings/tax-rates |
| BS-03 | PATCH | /settings/tax-rates/{id} |
| BS-03/06/07/08/10 | POST | /settings/verify-password |
| BS-02/10 | PUT | /settings/assets/{purpose} |
| BS-02/10 | DELETE | /settings/assets/{purpose} |
| BS-02/10 | GET | /settings/assets/{purpose} |
| BS-09 | GET | /settings/audit |
| FR-SET-04 | GET | /auth/profile |
| FR-SET-04 | PATCH | /auth/profile |
| FR-SET-04 | POST | /auth/change-password |
| FR-SET-04 | GET | /audit |
| Shared | POST | /attachments |
| Shared | POST | /attachments/{id}/complete |
| Shared | GET | /attachments/{id}/download |
| Infrastructure | GET | /health |
| Infrastructure | GET | /health/ready |
## Revision history

- 2026-12-22 · Application v0.3.0, design documents v1.1.1, API 1.1.0. Owner approved Business Settings UAT. The eleven implemented Settings operations and six PATCH sections retain their wire contracts. See [release notes](releases/v0.3.0.md).

- 2026-12-08. Added verification resend and onboarding operations to FR-AUTH-01. FR-SET-04 profile operations return the concurrency version.

- 2026-12-08. Added the database readiness operation.

- 2026-12-08. Signup is reachable. Onboarding traces to its implemented application service, with HTTP authorization integration deferred to Prompt 008. Verification and resend remain planned.

- 2026-12-08. FR-AUTH-01 verification and resend are implemented. Verification consumes via POST only. Onboarding authorization remains pending.

- 2026-12-08. FR-AUTH-02 and FR-AUTH-04 login, refresh and logout are implemented. Protected-route authorization integration remains pending.

- 2026-12-09. FR-AUTH-03 forgot-password and reset-password are implemented. Authenticated change-password and protected-route enforcement remain deferred.

- 2026-12-09. FR-AUTH-01 onboarding status and completion are implemented with live Bearer authentication and Owner policy. Other business operations remain planned.

- 2026-12-09. Angular now consumes signup, verify, resend, login, refresh, logout, recovery and onboarding-status operations. Onboarding completion remains backend-only for this stage.

### Prompt 010 amendment (2026-12-09)

FR-AUTH-01 and AC-AUTH-01 use owner-scoped status prefill for the wizard. The completion operation retains its versioned payload and now requires PINs on both addresses. The existing endpoint inventory is unchanged.

- 2026-12-10. FR-SET-04 profile read/update, password change and personal activity are implemented. Paths remain unchanged. The activity response projects account fields and accepts cursor and limit only.
- 2026-12-11. Authentication mutations document the existing request size limit as HTTP 413. No operation or requirement mapping changed.
- 2026-12-11. FR-AUTH-03 reset cookie clearing applies only to a received refresh cookie belonging to the account whose password was reset.
- 2026-12-17. The 14 implemented authentication, onboarding, profile and personal activity operations document HTTP 503 for temporary database unavailability. The shared error shape and operation mappings are unchanged. See [backend recovery](development/ATLAS-RECOVERY-REMEDIATION.md).

## Business Settings design trace

19 December 2026 IST · Unversioned v1.0.1-draft mapping → v1.1.0 mapping · D01–D17 · Owner approved O01–O12 on 19 December 2026 IST for staged delivery. Only the BS rows change the operation inventory. Prompt 017 implements getSettings, getSettingsAudit and verifySettingsPassword plus the profile and outlet sections of patchSettings. Prompt 018 adds the three tax-rate operations and registration and financial PATCH sections. Prompt 019 implements patchSettingsNumbering. Prompt 020A implements all three Settings asset operations. Prompt 020B adds invoice and payment, completing all six patchSettings sections and eleven Settings operations locally. See the [decision register](development/BUSINESS-SETTINGS-DESIGN-v0.3.0.md) for compatibility, deferrals and open choices O01–O12. The trace below uses FRD §9, HLD §8, LLD §10 and DDD §13. Section names identify additional design detail. Each row inherits current owner and outlet checks, getSettings, the shared audit and receipt writes on mutations and stages 015, 016, 024 and 025. T identifiers map to [validation](VALIDATION.md#business-settings-acceptance-matrix).

22 December 2026 IST · [Prompt 024](development/BUSINESS-SETTINGS-INTEGRATION-VALIDATION.md) exercised all eleven operations against the isolated API. [Contract and two-owner regression](../backend/test/024/boundaries.test.cjs) checks authentication, origin, private caching and receipt reconciliation. The operation inventory, scopes and response contracts are unchanged.

| Area and FRD ID | Decisions | Design detail | Collections | Additional operation IDs | Angular | Delivery | Tests |
|---|---|---|---|---|---|---|---|
| BS-01 FR-BS-01 | D01 D14 | Profile | settings, tenants | getSettings, patchSettings | SettingsEditor profile | 017, 021 | T01 |
| BS-02 FR-BS-02 | D06 D07 | Security §2 | attachments, settings | putSettingsAsset, getSettingsAsset, deleteSettingsAsset | AssetEditor | 020A, 023A | T02 |
| BS-03 FR-BS-03 | D02 D11 D17 | Fiscal guard | settings, outlets, taxRates, fiscal history | getSettings, patchSettings, getSettingsTaxRates, postSettingsTaxRates, patchSettingsTaxRate, verifySettingsPassword | TaxPage, RateList, PasswordDialog | 017, 018, 022 | T03, T12, T13 |
| BS-04 FR-BS-04 | D01 D02 | Outlet | outlets, settings | getSettings, patchSettings | SettingsEditor outlet | 017, 021 | T04 |
| BS-05 FR-BS-05 | D03 D04 | Financial | settings | getSettings, patchSettings | FinancialPage | 018, 022 | T05, T13 |
| BS-06 FR-BS-06 | D05 D11 D17 | Series | settings, counters read only | getSettings, patchSettingsNumbering, verifySettingsPassword | NumberingPage, sampleNumber, PasswordDialog | 017, 019, 022 | T06, T12, T13 |
| BS-07 FR-BS-07 | D08 D11 D15 | Rendering | settings | getSettings, patchSettings, verifySettingsPassword for signature visibility | InvoicePage, InvoicePreview | 020B, 023A | T07, T12 |
| BS-08 FR-BS-08 | D09 D10 D11 | Security §3 | settings | getSettings, patchSettings, verifySettingsPassword | PaymentPage | 017, 020B, 023A | T08, T12, T13 |
| BS-09 FR-BS-09 | D12 | Event projection | auditLogs | getSettingsAudit | ActivityPage | 017–020B, 023A | T09 |
| BS-10 FR-BS-10 | D06 D07 D11 | Security §§1–2 | attachments, settings | putSettingsAsset, getSettingsAsset, deleteSettingsAsset, verifySettingsPassword | AssetEditor | 017, 020A, 023A | T10, T12 |
| BS-11 FR-BS-11 | D08 D15 D17 | Rendering | settings | patchSettings for default only | InvoicePreview, A4 and 80 mm | 020B, 023A, [023B browser checks and disabled 58 mm trial](development/BUSINESS-SETTINGS-THERMAL-VALIDATION.md) | T11 |
| All FR-BS | D11 D12 D13 D14 D16 | Migration, security and staging | refreshSessions, idempotencyKeys, auditLogs, ledger | verification and receipt policies above | SettingsStore, PasswordDialog | 014–025 | T12, T13, T14, T15, T16 |

**Prompt 023A · 21 December 2026 IST.** [Unit and API tests](../frontend/src/app/features/settings/preferences.spec.ts) and [isolated browser workflows](../frontend/test/browser/preferences.spec.cjs) exercise T02, T07–T10, T12 and T13. T11 covers the local foundation only. Previews require no API call. See the [implementation guide](development/BUSINESS-SETTINGS-INVOICE-PAYMENT-ACTIVITY-FRONTEND.md). No wire contract changes.

**Operation changes.** Retain getSettings (masked aggregate), patchSettings (six typed commands), patchSettingsNumbering (full formats), getSettingsTaxRates (scoped date and cursor) and postSettingsTaxRates (first or successor). Add patchSettingsTaxRate (retirement), verifySettingsPassword (purpose proof), putSettingsAsset, getSettingsAsset and deleteSettingsAsset (private bytes and binding), getSettingsAudit (tenant history). Remove only the unimplemented postSettingsTemplatePreview. Number samples and all invoice previews are client-only. No API for PR, counter allocation, payment collection, QR, document issue, PDF, printers or 58 mm activation. Generic attachments remain planned and cannot access business assets.

**Prompt 017 · 19 December 2026 IST.** FR-AUTH-01 postAuthOnboardingComplete rejects forbidden template payment input on both 005 and 006. BS-GAP-002 runtime coverage is recorded under T08 and T14. T01, T04, T09, T12 and T13 cover current owner access, edits, history, proofs and receipts. Registration, financial, invoice and payment PATCH sections remain deferred and return 422. See [Prompt 017 implementation](development/BUSINESS-SETTINGS-PROFILE-SECURITY-IMPLEMENTATION.md).

## Prompt 018 implementation · 20 December 2026 IST

The [backend record](development/BUSINESS-SETTINGS-TAX-FINANCIAL-IMPLEMENTATION.md) supersedes the 017 availability note. PATCH /settings remains partial for invoice and payment. The common controller, repository, mutation, audit and receipt services are in [modules/settings](../backend/src/modules/settings/).

| Requirement | Operations | Implementation | Evidence |
|---|---|---|---|
| FR-BS-03 · D02, D11, D17 | getSettings, verifySettingsPassword, patchSettings registration | [RegistrationService](../backend/src/modules/settings/registration.service.ts), [fiscal locks and reservation](../backend/src/modules/settings/fiscal-use.ts) | T03, T12, T13 · [guard, race and rollback cases](../backend/test/018/settings.test.cjs) |
| FR-BS-03 · O03, BS-GAP-001 | getSettingsTaxRates, postSettingsTaxRates, patchSettingsTaxRate | [TaxRateService](../backend/src/modules/settings/tax-rate.service.ts), [rate input](../backend/src/modules/settings/tax-rate.dto.ts) | T03, T09, T13 · [exact percentages and contract](../backend/test/018/domain.test.cjs), [timeline and cursor cases](../backend/test/018/settings.test.cjs) |
| FR-BS-05 · D03, D04 | getSettings, patchSettings financial | [financial defaults and mutation](../backend/src/modules/settings/financial.service.ts) | T05 · [financial field checks](../backend/test/018/domain.test.cjs) |
| FR-BS-09 · D12 | getSettingsAudit | [event projection](../backend/src/modules/settings/audit.service.ts), [receipt reconciliation](../backend/src/modules/settings/receipt.service.ts) | T09 · [atomic events](../backend/test/018/settings.test.cjs) |

## Prompt 019 implementation · 20 December 2026 IST

| Requirement | Operations | Implementation | Evidence |
|---|---|---|---|
| FR-BS-06 · D05, D11, D17, O04 | getSettings, verifySettingsPassword, patchSettingsNumbering, getSettingsAudit | [Format and sample](../backend/src/modules/settings/numbering.ts), [NumberingService](../backend/src/modules/settings/numbering.service.ts), [shared history checks](../backend/src/modules/settings/fiscal-use.ts) | T06, T09, T12 · [domain and wire](../backend/test/019/numbering.unit.test.cjs), [guarded requests and contention](../backend/test/019/numbering.test.cjs) |

The [implementation record](development/BUSINESS-SETTINGS-NUMBERING-IMPLEMENTATION.md) describes the configuration boundary. FR-SAL-02 allocation and posting remain future work.

## Prompt 020A implementation · 20 December 2026 IST

| Requirement | Operations | Implementation | Evidence |
|---|---|---|---|
| FR-BS-02, FR-BS-10 · D06, D07, D11, O06, O07 | putSettingsAsset, getSettingsAsset, deleteSettingsAsset, verifySettingsPassword | [Asset service](../backend/src/modules/settings/asset.service.ts), [version transitions](../backend/src/modules/settings/asset.repository.ts), [private storage and codec](../backend/src/modules/attachments/) | T02, T10, T12, T13 · [media tests](../backend/test/020a/) |

The [media record](development/BUSINESS-SETTINGS-MEDIA-IMPLEMENTATION.md) specifies the local storage boundary, decoder limits and quarantined versions. The generic attachment routes remain separate.

## Prompt 020B implementation · 20 December 2026 IST

| Requirement | Operations | Source and evidence |
|---|---|---|
| FR-BS-07, FR-BS-10, FR-BS-11 · D08, D11 | getSettings, patchSettings invoice, verifySettingsPassword | [Invoice service](../backend/src/modules/settings/invoice.service.ts), [preferences](../backend/src/modules/settings/preferences.dto.ts), [invoice and asset tests](../backend/test/020b/invoice-history.test.cjs) · T07, T10, T11 |
| FR-BS-08 · D09, D10, D11 | getSettings, patchSettings payment, verifySettingsPassword | [Payment service](../backend/src/modules/settings/payment.service.ts), [encryption](../backend/src/modules/settings/payment-crypto.service.ts), [configuration](../backend/src/config/payment-keys.ts), [domain](../backend/test/020b/domain.test.cjs) and [HTTP tests](../backend/test/020b/payment.test.cjs) · T08, T12 |
| FR-BS-09 · D12, D14 | getSettingsAudit, getSettings receipt reconciliation | [Audit](../backend/src/modules/settings/audit.service.ts), [mutation](../backend/src/modules/settings/mutation.service.ts), [history](../backend/test/020b/invoice-history.test.cjs), [rollback and races](../backend/test/020b/transactions.test.cjs) · T09, T13 |

See the [backend record](development/BUSINESS-SETTINGS-INVOICE-PAYMENT-IMPLEMENTATION.md) for the UI, thermal and key custody boundaries.

## Prompt 021 · 20 December 2026 IST

T01, T04 and the applicable T13 client checks exercise [SettingsApi](../frontend/src/app/core/settings/settings-api.ts) and [SettingsEditor](../frontend/src/app/features/settings/settings-editor.ts). Both sections read getSettings and send one patchSettings command. Confirmed address copy uses the existing outlet command with both revisions. Lost responses use getSettings with Settings-Receipt-Key. [Frontend evidence](development/BUSINESS-SETTINGS-FRONTEND-FOUNDATION.md) covers the unchanged personal routes and deferred screens. No wire contract changes.

## Prompt 022 · 20 December 2026 IST

[Fiscal editors](development/BUSINESS-SETTINGS-TAX-FINANCIAL-NUMBERING-FRONTEND.md) use the existing seven operations above. T03 covers registration with both versions, cursor reads, category creation, atomic succession and retirement. T05 covers preference deltas. T06 covers both series, sample parity and unchanged counters. T12 and T13 cover verification, stale drafts and lost-response receipt checks. See [Angular tests](../frontend/src/app/features/settings/fiscal.spec.ts) and [browser persistence checks](../frontend/test/browser/fiscal.spec.cjs). No OpenAPI changes.
