# Product Management v0.5.0 · owner acceptance

25 December 2026 IST · Prompt 037 · **Hands-on results pending.** The owner replied "Products approved" before any product was saved in the local trial. That approval stands. This sheet collects the hands-on evidence that is still missing. No result is inferred from automated tests.

## Setup

1. Open [PointPal](http://127.0.0.1:4339/auth/login) and [Mailpit](http://127.0.0.1:8025). Port 4339 is the only local portal with Products. The portal on 4200 uses an older server.
2. Choose Forgot password for `gst@example.test`, open the newest message in Mailpit and set a test password. Use `nongst@example.test` in a separate browser profile for check 08.
3. Use invented products only. Restarting the trial portal creates a new, empty database.

## Short run

Checks 01 to 05 take about five minutes and cover the main path.

| ID · requirement | Action | Expected result | Actual | Verdict |
|---|---|---|---|---|
| 01 · PM-01, 02 | Open Products and choose Add product. Save the empty form. | The list starts empty. Required fields are marked. Nothing is saved. | — | — |
| 02 · PM-02, 04 | Add Tea Powder, SKU `TEA-250`, Goods, Pack, retail 180.50, Prices include GST. Leave wholesale empty. | The product shows ₹180.50 and "Same as retail" in the list. | — | — |
| 03 · PM-03 | Add another product with SKU `tea-250`. | The SKU is refused and your entries stay on the form. | — | — |
| 04 · PM-02, 04 | Edit Tea Powder. Set wholesale to 170 and reload. | Both prices are kept. | — | — |
| 05 · PM-08, 09 | Archive Tea Powder, find it under Status Archived, restore it and open Activity. | It leaves and returns to the active list. Activity shows each action without prices or costs. | — | — |

## Full run

| ID · requirement | Action | Expected result | Actual | Verdict |
|---|---|---|---|---|
| 06 · PM-05 | Add Gift Wrapping as a Service with unit Service. | No stock alert is offered. | — | — |
| 07 · PM-06 | Add a tax category in Tax settings, then choose it on a product. Open Tax settings again. | You are asked to confirm first. Registration is then locked, with the reason shown. | — | — |
| 08 · PM-06, 11 | Sign in as the second store and open Products. | None of the first store's products appear. There are no GST fields. | — | — |
| 09 · PM-07 | Give two products the same barcode. | The matching product is shown and you decide whether to save. | — | — |
| 10 · PM-01 | Search by name, SKU and barcode. Use the filters, then clear them. | Correct products appear, with a clear message when nothing matches. | — | — |
| 11 · PM-02 | Open one product in two tabs. Save a change in each. | The second save is stopped and shows the latest details for review. | — | — |
| 12 · Accessibility | Try a phone-size window, keyboard only and 200% zoom. | Everything stays readable and reachable. | — | — |

CSV import is deferred to a later release and is not part of this check.

## Result

- Tester, date, browser and device: not reported
- Defects: none reported
- This sheet does not authorize a release or any Atlas change.
