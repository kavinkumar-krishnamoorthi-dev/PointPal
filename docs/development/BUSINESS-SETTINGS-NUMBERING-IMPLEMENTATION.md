# Invoice and credit note numbering configuration

20 December 2026 IST · Prompt 019 · FR-BS-06 / AC06 · D05, D11, D17, O04 · Local backend on migration 006

## Owner workflow

1. Read `GET /api/v1/settings`. Each series exposes its prefix and lock. Missing format fields mean the legacy series is unconfigured. Reading or previewing never fills defaults. Retain existing INV, CN or custom prefixes until the owner explicitly changes them.
2. For a new edit obtain a five-minute, single-use proof from `POST /api/v1/settings/verify-password` for the current version and purpose `numbering`. Submit both complete formats and the version to `PATCH /api/v1/settings/numbering` with Bearer access, Settings-Grant and Idempotency-Key. The generic PATCH does not accept this section.
3. Expect HTTP 200 with `version` and `changed`. Discard the grant after the attempt. Reload the projection. After an uncertain outcome use GET with Settings-Receipt-Key under the same owner. A duplicate PATCH still requires structurally valid headers. An authorized receipt match precedes proof consumption and returns the original result even if that grant was consumed. A different intent under that key conflicts.

The [controller](../../backend/src/modules/settings/settings.controller.ts) requires SettingsWrite. The transaction rechecks active owner, tenant, outlet and session. The proof binds membership, session family, purpose and version. Invalid structure returns 400, missing or unusable proof 403, stale version or locked changes 409 and invalid combinations 422. Review a conflict before starting another edit.

## Formats and examples

[The policy and sample formatter](../../backend/src/modules/settings/numbering.ts) use 1–6 ASCII letters, trimmed and normalized to uppercase. Send canonical uppercase prefixes. Invoice and credit prefixes must differ and neither can be PR. Letters followed by punctuation or digits keep the two number spaces distinct even if one prefix starts with the other.

Join prefix, optional compact year and a positive fixed-width sequence with an empty separator, hyphen or slash. Padding p is 1–10 digits with capacity 10^p − 1. The provisional 16-character ceiling includes all digits, the four year characters when present and each separator. The sample takes only a format, instant and hypothetical ordinal. It has no database access, API route or knowledge of the next number.

| Format | Illustrative India date and ordinal | Sample | Capacity |
|---|---|---|---:|
| INV, hyphen, YYZZ, 6 | 31 March 2026, 1 | INV-2526-000001 | 999999 |
| INV, hyphen, YYZZ, 6 | 1 April 2026, 1 | INV-2627-000001 | 999999 |
| CN, slash, none, 4 | 1 April 2026, 7 | CN/0007 | 9999 |
| C, empty, YYZZ, 2 | 1 April 2099, 99 | C990099 | 99 |

The FY changes at midnight in Asia/Kolkata on 1 April. Omit the entire year component and its adjacent separator for `none`. INV with YYZZ, hyphens and seven digits fits exactly. Eight digits would require 17 characters. Reject exhaustion, resets and supplied starts. No owner override can widen a used series.

## Persistence and concurrency

[NumberingService](../../backend/src/modules/settings/numbering.service.ts) compares each normalized prefix and the entire separator, year and padding tuple with the stored pair. A real change updates only the affected series and format fields, settings version and timestamp. It records one settings.numbering.update event listing invoiceSeries and/or creditSeries and a settings.v1 receipt. A no-op consumes the proof and records a receipt while preserving business timestamps, version and audit history. All writes share a transaction.

[The shared history check](../../backend/src/modules/settings/fiscal-use.ts) searches by tenant across outlets, registrations, prefixes and years. Only numeric zero indicates an unconsumed counter. Unknown consumed kinds block both. The existing conservative projection treats any invoice or credit note history, including drafts and cancellations, as a lock for that kind. A fully configured locked kind may be echoed unchanged while editing the other kind. A used legacy prefix without a reconstructable format cannot be silently completed. Reject the entire command on conflict. No update to counters, historical documents or registration revision is permitted.

Numbering and registration compare the settings version, registration revision and fiscal fence. Future writers must reserve fiscal use in the same transaction as any use. A competing use forces snapshot retry and a fresh history check. If configuration wins, a stale writer must reload. [Local validation](../VALIDATION.md#prompt-019-local-backend-validation) uses a synthetic writer to test both orders and rollback.

## Future module boundaries

- **Sales and credit notes.** The future allocateNumber interface receives authenticated context, stable tenant-bound seller registration key, document kind, business date, expected revision, idempotency key and transaction session. Revalidate the draft and applicable configuration, call reserveFiscalUse and conditionally advance the bounded counter under the unique tenantId, registrationKey, fiscalYear, documentType and series key. No outlet partition. A new FY is a distinct scope even with the year hidden. Preserve cross-kind uniqueness and freeze the issued snapshot with posting effects, audit, receipt and outbox. On abort roll back the increment. Reconcile uncertain commits by key. Never wrap, decrement or recycle. The posting module owns the counter validator and real issuance tests.
- **Purchases.** Preserve supplier numbers. Purchase returns currently require tenant-wide uniqueness of number. FY-scoped counters with a hidden year could repeat a number across years. Keep PR reserved pending an explicit uniqueness decision.
- **Review.** The approved project rules are provisional. No specialist sign-off was available for the width, rollover or statutory treatment. Obtain that review before production issuance. Prompt 019 enables only local configuration. Angular controls, allocation, posting and Atlas changes remain outside this stage.
