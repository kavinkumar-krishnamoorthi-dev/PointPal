# Business Settings owner UAT

Prompt 024 · v0.3.0 · **Owner approved**. On 22 December 2026 IST the owner confirmed manual UAT approval in Prompt 025. This is milestone-level acceptance. Individual observations, devices, test dates and row verdicts were not supplied. The original checklist below preserves the pre-approval record. Automated checks are recorded [separately](BUSINESS-SETTINGS-INTEGRATION-VALIDATION.md).

## Before testing

1. Use only the current local synthetic run. Open [PointPal](http://127.0.0.1:4319/auth/login) and [Mailpit](http://127.0.0.1:8025). Keep the same host throughout. Never enter real business, banking, signature or tax information.
2. Use [Forgot password](http://127.0.0.1:4319/auth/forgot-password) for `gst@example.test`, open its newest reset message in Mailpit and choose a unique local password. Repeat for `nongst@example.test`. Each owner is already verified and onboarded. No initial password is shared. Use separate browser profiles or sign out between businesses.
3. Start from [Business Settings](http://127.0.0.1:4319/settings/business). Both businesses start with a single outlet. The current local run includes three synthetic colour blocks under `frontend/dist/024`. Use `logo.png`, `replacement.png` and `mark.png` for the image tests. They are disposable local fixtures. A password prompt means the current test owner's password. Allow for the five-check limit per owner in 15 minutes. Do the GST, numbering and signature checks with the GST owner, payment checks with the non-GST owner. Pause if limited.
4. Record date, browser, device, test ID, expected versus actual, pass or fail and a safe support reference. Exclude private fields, reset links, tokens and screenshots of sensitive content. Use a fresh run only by agreement because the process keeps temporary keys in memory.

## Original checklist at handoff

| ID | Steps | Expected result | Actual | Status | Defect |
|---|---|---|---|---|---|
| BS-01 | Change the trade name, try an invalid PIN, correct it, save and reload. | Field error prevents the invalid save. The new name persists. Personal sign-in is unchanged. | — | Pending | — |
| BS-02 | Try an invalid logo, then upload and replace a synthetic image. Enable its invoice display, then remove it. | Invalid input is rejected. The latest saved image appears. Removal clears display. | — | Pending | — |
| BS-03 | Compare GST and non-GST registration. On GST, add a synthetic taxable rate from today. Try seven fractional places, then six. Schedule a successor and inspect history. | Only valid precision saves. Old and new periods remain distinct. The non-GST owner cannot charge GST. | — | Pending | — |
| BS-04 | Confirm copying the business address to the outlet. Later edit the business street only. | The original outlet retains its copied address and identity. | — | Pending | — |
| BS-05 | Change tier, grouping and date format. Compare the GST price option with non-GST. | Reload preserves choices. INR and the financial calendar stay fixed. | — | Pending | — |
| BS-06 | Try a format exceeding 16 characters. Correct both unused series, inspect samples, verify and save. | Invalid input is blocked. Saved samples match. No transaction is issued. | — | Pending | — |
| BS-07 | Edit contact, words, terms and footer. Try markup. Switch templates and compare local, interstate and non-GST samples. | Markup is rejected. Mandatory facts, matching tax rows and final totals remain visible. Previewing alone does not save. | — | Pending | — |
| BS-08 | Use synthetic holder and bank names, `TEST0XXXXXX`, `001234567890` and `store@example`. Try mismatched confirmation. Save bank and UPI separately. Enable visibility, replace a destination and remove it. | Invalid confirmation blocks saving. Reload shows masks only. Changed or removed methods are hidden. | — | Pending | — |
| BS-09 | Filter Business Activity by action. Compare personal activity and the other business. | The correct changes and field names appear without private values or foreign events. | — | Pending | — |
| BS-10 | Upload a synthetic signature. Reload, view with proof, switch tabs, then remove it. | No automatic reveal. Leaving hides the protected view. Removal clears its binding. | — | Pending | — |
| BS-11 | Follow the [preview guide](BUSINESS-SETTINGS-THERMAL-VALIDATION.md). Compare A4 and 80 mm at fit and actual size with 200 items. | Reach the last footer and read all amounts. The 58 mm option stays disabled. | — | Pending | — |
| Cross-feature | Edit in two tabs. Save a competing change. Test keyboard navigation, enlarged text, phone width and sign-out. | A stale draft cannot overwrite a saved change. Focus and errors are usable. Logout protects both tabs. | — | Pending | — |

Report any later failure with its row ID and retest separately after correction. The owner approval above supersedes the original pending milestone status. Atlas changes require separate authorization.
