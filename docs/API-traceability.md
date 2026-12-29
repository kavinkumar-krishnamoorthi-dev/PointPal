# API traceability

Use OpenAPI implementation markers and dated amendments. The local Business Settings backend supports eleven operations and six PATCH sections as of Prompt 020B. Angular integrates all eleven through 021, 022 and 023A. Customer Management adds ten directory operations, integrated through 028 and 029. Combined FRD IDs refer to all listed requirements.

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
| CM-01/08 | GET | /customers |
| CM-02/04/05/06/07/10 | POST | /customers |
| CM-01/08 | POST | /customers/search |
| CM-10 | POST | /customers/duplicate-check |
| CM-02/03/09/10 | GET | /customers/receipt |
| CM-03/04/05/06/07 | GET | /customers/{id} |
| CM-03/04/05/06/07/10 | PATCH | /customers/{id} |
| CM-09 | POST | /customers/{id}/archive |
| CM-09/10 | POST | /customers/{id}/restore |
| CM-11 | GET | /customers/{id}/activity |
| FR-CUS-03 | GET | /customers/{id}/transactions |
| PU-01/11 | GET | /suppliers |
| PU-01/12 | POST | /suppliers |
| PU-01 | POST | /suppliers/search |
| PU-01 | POST | /suppliers/duplicate-check |
| PU-12 | GET | /suppliers/receipt |
| PU-01/11 | GET | /suppliers/{id} |
| PU-01/12 | PATCH | /suppliers/{id} |
| PU-01 | POST | /suppliers/{id}/archive |
| PU-01 | POST | /suppliers/{id}/restore |
| PU-01 | GET | /suppliers/{id}/activity |
| PU-11 | GET | /suppliers/{id}/transactions |
| FR-PRD-03 | GET | /products |
| FR-PRD-01 | POST | /products |
| FR-PRD-01/03 | GET | /products/options |
| FR-PRD-01 | POST | /products/duplicate-check |
| FR-PRD-01/02/03 | GET | /products/receipt |
| FR-PRD-01 | GET | /products/{id} |
| FR-PRD-01 | PATCH | /products/{id} |
| FR-PRD-03 | POST | /products/{id}/archive |
| FR-PRD-03 | POST | /products/{id}/restore |
| FR-PRD-01/03 | GET | /products/{id}/activity |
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
| PU-02/09/11 | GET | /purchases |
| PU-02/12 | POST | /purchases |
| PU-12 | GET | /purchases/receipt |
| PU-02/06/07/09 | GET | /purchases/{id} |
| PU-02 | PATCH | /purchases/{id} |
| PU-02 | POST | /purchases/{id}/discard |
| PU-03/04/05/06/07/08 | GET | /purchases/{id}/review |
| PU-03/04/05/06/07/08/12/13 | POST | /purchases/{id}/post |
| PU-10 | GET | /purchases/{id}/cancellation |
| PU-10/12/13 | POST | /purchases/{id}/cancel |
| PU-09 | GET | /purchases/{id}/payments |
| PU-09/12 | POST | /purchases/{id}/payments |
| PU-09/12 | POST | /supplier-payments/{id}/reverse |
| FR-PUR-03 | POST | /purchases/{id}/refunds |
| FR-PUR-04 | POST | /purchases/{id}/returns |
| FR-PUR-04 | GET | /purchase-returns/{id} |
| FR-SAL-03 | GET | /invoices/{id}/pdf |
| IM-01 | GET | /inventory |
| IM-10 | GET | /inventory/alerts |
| IM-06/08 | GET | /inventory/movements |
| IM-01/02 | GET | /inventory/products/{id} |
| IM-03/04/09 | POST | /inventory/adjustments/preview |
| IM-02/03/04/05/07/09/11 | POST | /inventory/adjustments |
| IM-07 | GET | /inventory/receipt |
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

- 2026-12-29 · Application v0.7.0, design documents v1.5.0, API 1.5.0. The 24 implemented supplier and purchase operations retain their wire contracts. See [release notes](releases/v0.7.0.md).
- 2026-12-27 · Application v0.6.0, design documents v1.4.0, API 1.4.0. The seven implemented inventory operations retain their wire contracts. See [release notes](releases/v0.6.0.md).
- 2026-12-25 · Application v0.5.0, design documents v1.3.0, API 1.3.0. The ten implemented product operations retain their wire contracts. The three import operations stay planned for a later release. See [release notes](releases/v0.5.0.md).
- 2026-12-25 · Application v0.4.0, design documents v1.2.0, API 1.2.0. Owner approved Customer Management UAT. The ten implemented directory operations retain their wire contracts. See [release notes](releases/v0.4.0.md).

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

## Customer Management design trace

24 December 2026 IST · Prompt 030 · [Integrated acceptance](development/CUSTOMER-MANAGEMENT-INTEGRATION-VALIDATION.md#coverage-and-evidence) covers the ten operations below. Read and search tests include expired or altered cursors, scope and private projections. Four command flows exercise conflict, review, receipt and activity behavior with durable state checks. No wire changes or financial endpoints added. The owner approved [manual acceptance](development/CUSTOMER-MANAGEMENT-MANUAL-UAT.md) on 25 December.

23 December 2026 IST · Prompt 027 · 1.1.0 → 1.2.0-draft · D01–D08 approved with owner safeguards. [FRD §10](FRD.md#10-customer-management), [HLD §9](HLD.md#9-customer-management), [LLD §11](LLD.md#11-customer-management), [DDD §14](DDD.md#14-customer-management) and [tracker](development/CUSTOMER-MANAGEMENT-IMPLEMENTATION.md) govern the ten directory operations. Slash-separated CM numbers inherit the CM prefix. R and W stand for customers:read and customers:write with business policy. R+W requires both. All successes use application/json.

23 December 2026 IST · Prompt 028 · API 1.2.0. The ten directory rows below are implemented in the [Customers controller](../backend/src/modules/customers/customers.controller.ts). They require verified 007 and independent customer keys. [Server evidence](development/CUSTOMER-MANAGEMENT-BACKEND-IMPLEMENTATION.md) covers the backend portions of the test groups below. The Angular stage follows below.

23 December 2026 IST · Prompt 029 · [Typed Angular API](../frontend/src/app/core/customers/customers-api.ts) consumes all ten directory operations. [Route and test evidence](development/CUSTOMER-MANAGEMENT-FRONTEND-IMPLEMENTATION.md#routes-and-operations) covers CM-01–11 including T12 and recovery. The five views have no dependency on getCustomersIdTransactions. The CM-12 financial boundary and OpenAPI 1.2.0 wire contract remain unchanged.

| Operation | Authority | Request and success | Requirement and tests |
|---|---|---|---|
| getCustomers | R | status, registrationType, sort, cursor, limit → 200 customersPage | FR-CUS-02 · CM-01/08 · T01, T13 |
| searchCustomers | R | CustomerSearch → 200 customersPage | FR-CUS-02 · CM-01/08 · T01, T13 |
| postCustomers | W | customersInput → 201 CustomerReceipt | FR-CUS-01 · CM-02/04/05/06/07/10 · T02–T07 |
| getCustomersId | R | id → 200 customers | FR-CUS-01 · CM-03/04/05/06/07 · T02–T05 |
| patchCustomersId | W | id, customersPatch → 200 CustomerReceipt | FR-CUS-01 · CM-03/04/05/06/07/10 · T03–T07 |
| postCustomersIdArchive | W | id, CustomerVersion → 200 CustomerReceipt | FR-CUS-02 · CM-09 · T05, T07 |
| postCustomersIdRestore | W | id, CustomerVersion → 200 CustomerReceipt | FR-CUS-02 · CM-09/10 · T05–T07 |
| checkCustomerDuplicates | R+W | CustomerReviewInput → 200 CustomerReview | FR-CUS-01/02 · CM-10 · T06 |
| getCustomerReceipt | R+W | Customer-Receipt-Key → 200 CustomerReceipt | FR-CUS-01/02 · CM-02/03/09/10 · T07 |
| getCustomerActivity | R | id, cursor, limit → 200 CustomerActivityPage | FRD §2 · CM-11 · T09 |
| getCustomersIdTransactions | Future Sales authorization | Existing TransactionRowPage contract stays planned outside v0.4.0 | FR-CUS-03 · CM-12 boundary only · T10 |

All ten directory operations require authenticated current business scope and T08 isolation, T09 privacy, T11 compatibility and T12 UI coverage as applicable. For four mutations and duplicate-check require Idempotency-Key. Duplicate-check is read-only. Create, edit and restore accept Customer-Duplicate-Confirmation only after explicit review. No receipt key, proof or private search text in URLs. See [OpenAPI](openapi.yaml) for exact branch-specific responses and the shared Error schema. Five revised master operations plus five additions leave the sixth legacy financial operation deferred. No export or new financial route.

## Product Management design trace

25 December 2026 IST · Prompt 033 · 1.2.0 → 1.3.0-draft · P01–P08 approved. Prompt 034 implemented ten operations locally. The three import operations are planned. [FRD §11](FRD.md#11-product-management), [HLD §10](HLD.md#10-product-management), [LLD §12](LLD.md#12-product-management) and [DDD §15](DDD.md#15-product-management) govern them. R and W mean products:read and products:write with business policy. Test groups are in the [design](development/PRODUCT-MANAGEMENT-DESIGN-v0.5.0.md#6-verification-plan).

| Operation | Authority | Request and success | Requirement and tests |
|---|---|---|---|
| getProducts | R | filters, mode, term, sort, cursor, limit → 200 productsPage | PM-01 · T01, T13 |
| getProductOptions | R | none → 200 ProductOptions | PM-01/04/06 · T04, T06 |
| postProducts | W | productsInput → 201 ProductReceipt | PM-02/03/04/05/06/07 · T02–T07 |
| getProductsId | R | id → 200 products | PM-02/04/05 · T02, T04 |
| patchProductsId | W | id, productsPatch → 200 ProductReceipt | PM-02/03/04/05/06/07 · T02–T07 |
| postProductsIdArchive | W | id, ProductVersion → 200 ProductReceipt | PM-08 · T07 |
| postProductsIdRestore | W | id, ProductVersion → 200 ProductReceipt | PM-07/08 · T07 |
| checkProductDuplicates | R+W | ProductReviewInput → 200 ProductReview | PM-07 · T07 |
| getProductReceipt | R+W | Product-Receipt-Key → 200 ProductReceipt or ProductImportReceipt | PM-02/08/10 · T09 |
| getProductActivity | R | id, cursor, limit → 200 ProductActivityPage | PM-09 · T09 |
| getProductsImportTemplate | R | none → 200 text/csv | PM-10 · T11 |
| postProductsImportPreview | R+W | ProductImportInput → 200 ProductImportPreview | PM-10 · T11 |
| postProductsBulkImport | W | ProductImportInput with confirmation → 201 ProductImportReceipt | PM-10 · T11 |

T08 isolation applies to every operation, T10 to readiness and T12 to screens. The three import operations belong to stage 036.

## Inventory design trace

26 December 2026 IST · Prompt 040 · 1.3.0 → 1.4.0-draft · N01–N08 approved. Prompt 041 implemented all seven operations locally. [FRD §12](FRD.md#12-inventory), [HLD §11](HLD.md#11-inventory), [LLD §13](LLD.md#13-inventory) and [DDD §16](DDD.md#16-inventory) govern them. R and A mean inventory:read and inventory:adjust with business policy. Test groups are in the [design](development/INVENTORY-DESIGN-v0.6.0.md#6-verification-plan).

| Operation | Authority | Request and success | Requirement and tests |
|---|---|---|---|
| getInventory | R | category, stock, mode, term, cursor, limit → 200 StockPage | IM-01/06 · T01, T13 |
| getInventoryAlerts | R | cursor, limit → 200 StockPage | IM-10 · T11, T13 |
| getInventoryMovements | R | productId, kind, from, to, cursor, limit → 200 StockMovementPage | IM-06/08 · T03, T05, T09, T13 |
| getInventoryProduct | R | id → 200 StockDetail | IM-01/02/11 · T01, T05 |
| previewInventoryAdjustment | R+A | StockEntryInput → 200 StockPreview | IM-03/04/09 · T03, T05, T06 |
| postInventoryAdjustments | A | StockEntryInput → 201 StockReceipt | IM-02/03/04/05/07/09/11 · T02–T07, T09 |
| getInventoryReceipt | R+A | Inventory-Receipt-Key → 200 StockReceipt | IM-07 · T09 |

T08 isolation applies to every operation, T10 to readiness and T12 to screens. getProducts and getProductsId gain an optional `stock` field. postProductsIdArchive gains PRODUCT_HAS_STOCK. These three changes were implemented in 041.

## Suppliers and Purchases design trace

27 December 2026 IST · Prompt 046 · 1.4.0 → 1.5.0-draft · S01–S10 approved. Prompt 047 implemented the first ten supplier operations locally, with evidence in the [supplier record](development/SUPPLIERS-IMPLEMENTATION.md). Prompt 048 implemented the other 14 locally, including getSuppliersIdTransactions, with evidence in the [purchase backend record](development/PURCHASES-BACKEND-IMPLEMENTATION.md). Prompt 049 added their screens (T16), with evidence in the [screens record](development/PURCHASES-FRONTEND-IMPLEMENTATION.md). [FRD §13](FRD.md#13-suppliers-and-purchases), [HLD §12](HLD.md#12-suppliers-and-purchases), [LLD §14](LLD.md#14-suppliers-and-purchases) and [DDD §17](DDD.md#17-suppliers-and-purchases) govern them. S and SW mean suppliers:read and suppliers:write. P, PW and PP mean purchases:read, purchases:write and purchases:post. Test groups are in the [design](development/PURCHASES-DESIGN-v0.7.0.md#6-verification-plan).

| Operation | Authority | Request and success | Requirement and tests |
|---|---|---|---|
| getSuppliers | S | status, registrationType, sort, cursor, limit → 200 suppliersPage | PU-01/11 · T01, T11, T17 |
| postSuppliers | SW | suppliersInput, proof → 201 SupplierReceipt | PU-01/12 · T01, T02, T12 |
| searchSuppliers | S | SupplierSearch → 200 suppliersPage | PU-01 · T01, T17 |
| checkSupplierDuplicates | S+SW | SupplierReviewInput → 200 SupplierReview | PU-01 · T01 |
| getSupplierReceipt | S+SW | Supplier-Receipt-Key → 200 SupplierReceipt | PU-12 · T12 |
| getSuppliersId | S | id → 200 suppliers | PU-01/11 · T01, T11 |
| patchSuppliersId | SW | suppliersPatch, proof → 200 SupplierReceipt | PU-01/12 · T01, T02, T12, T13 |
| postSuppliersIdArchive | SW | SupplierVersion → 200 SupplierReceipt | PU-01 · T01, T13 |
| postSuppliersIdRestore | SW | SupplierVersion, proof → 200 SupplierReceipt | PU-01 · T01 |
| getSupplierActivity | S | id, cursor, limit → 200 SupplierActivityPage | PU-01 · T01 |
| getSuppliersIdTransactions | S+P | id, from, to, cursor, limit → 200 SupplierTransactionPage | PU-11 · T11, T17 |
| getPurchases | P | view, supplierId, billNumber, from, to, cursor, limit → 200 purchasesPage | PU-02/09/11 · T03, T11, T17 |
| postPurchases | PW | purchasesInput → 201 PurchaseReceipt | PU-02/12 · T03, T05, T12, T13 |
| getPurchaseReceipt | P+PW | Purchase-Receipt-Key → 200 PurchaseReceipt | PU-12 · T12 |
| getPurchasesId | P | id → 200 purchases | PU-02/06/07/09 · T03, T04 |
| patchPurchasesId | PW | purchasesPatch → 200 PurchaseReceipt | PU-02 · T03, T05, T12 |
| discardPurchase | PW | PurchaseVersion → 200 PurchaseReceipt | PU-02 · T03, T12 |
| getPurchaseReview | P+PP | id → 200 PurchaseReview | PU-03–08 · T04–T08 |
| postPurchasesIdPost | PP | PurchasePostInput → 200 PurchaseReceipt | PU-03–08/12/13 · T04–T08, T12, T13, T17 |
| getPurchaseCancellation | P+PP | id → 200 PurchaseCancellationReview | PU-10 · T10 |
| postPurchasesIdCancel | PP | PurchaseCancelInput → 200 PurchaseReceipt | PU-10/12/13 · T10, T12, T13 |
| getPurchasePayments | P | id, cursor, limit → 200 SupplierPaymentPage | PU-09 · T09 |
| postPurchasesIdPayments | PP | SupplierPaymentInput → 201 PurchaseReceipt | PU-09/12 · T09, T12 |
| postSupplierPaymentsIdReverse | PP | SupplierPaymentReversalInput → 201 PurchaseReceipt | PU-09/12 · T09, T12 |

T14 isolation applies to every operation, T15 to readiness and T16 to screens. DELETE /purchases/{id} became POST /purchases/{id}/discard, so that a lost response can be resolved by receipt like every other command. getInventoryMovements gains two kinds and `purchaseId`. The drafted refund and return operations stay unrefined until v0.8.0.
