# API traceability

Planned contracts; only health is scaffolded. Combined FRD IDs refer to all listed requirements.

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
| FR-SET-01/03 | GET | /settings |
| FR-SET-01/03 | PATCH | /settings |
| FR-SET-03 | POST | /settings/template-preview |
| FR-SET-02 | GET | /settings/tax-rates |
| FR-SET-02 | POST | /settings/tax-rates |
| FR-SET-02 | PATCH | /settings/numbering |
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
