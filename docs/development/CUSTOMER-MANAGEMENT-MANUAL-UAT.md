# Customer Management v0.4.0 · owner acceptance

Prompt 030 · **Owner approved 25 December 2026 IST.** Overall decision only. Individual check results were not supplied. No result is inferred from automation. Use Pass, Fail, Blocked or Unverified and record actual behavior, browser, date and a defect reference for each exception.

## Local setup

1. Use a fresh browser profile. Check [local readiness](http://127.0.0.1:4329/ready), then [PointPal](http://127.0.0.1:4329/auth/login) and [Mailpit](http://127.0.0.1:8025). Keep the IP literal for PointPal. Do not mix this profile with other loopback PointPal sessions.
2. Use Forgot password for `gst@example.test` (owner A). Open only the newest matching reset message for port 4329, set a synthetic password and sign in. Repeat for `nongst@example.test` (owner B) in a separate browser profile. These are separate test stores with initial retail defaults. Never share passwords, inbox links, raw IDs, proof values or cookies.
3. Open [Customers](http://127.0.0.1:4329/customers) as A. If readiness fails, stop and request a fresh local session. Relaunch creates a new disposable test namespace and process keys. See the [local run record](CUSTOMER-MANAGEMENT-INTEGRATION-VALIDATION.md). No Atlas or migration is required.

Use only fabricated entries. **Orchid Stationery** is an unregistered business with phone `98765 43210`, `orchid@example.test`, wholesale, zero credit days and note `<b>Sample</b>`. **Cedar Books** is a regular registered individual, Tamil Nadu (33), with the shape-only test GSTIN formed by joining `33`, `XXXXX`, `0000`, `X1Z0` without spaces. Use 1 Sample Street, Sample City, Tamil Nadu, 600001 as billing and 2 Sample Road, Delhi, Delhi, 110001 as shipping. Use inherited pricing and 30 days. **Maple** is a minimal unregistered customer. Never use real tax or contact details.

## Owner run sheet

| ID · requirement | Action | Expected result | Actual | Verdict | Defect |
|---|---|---|---|---|---|
| 01 · CM-01 | Visit Customers as A and B. Check both partitions. | Each starts empty. A failed read gives a retry state, never false emptiness. | — | Not itemized | — |
| 02 · CM-02 | As A save a blank form, then add Maple with name and unregistered status only. Reload. | Focus reaches validation. One active Maple persists. | — | Not itemized | — |
| 03 · CM-02/04/07 | Add Orchid. Try fractional days, 366, invalid contact details, then correct. | Invalid input blocks saving. Business, wholesale and zero persist. Note is inert text. | — | Not itemized | — |
| 04 · CM-04/05 | Start Cedar. Try missing GSTIN, then 33 prefix with state 07. Correct to 33. | Mismatch is rejected. Regular and individual coexist. No claim of external verification. | — | Not itemized | — |
| 05 · CM-06 | Try billing state 07, invalid PIN, then valid billing. Copy billing to shipping and change shipping to Delhi. Cancel a second copy. Edit billing city, omit its PIN and save. | Independent addresses survive reload. Supplied PIN must be valid. Omission works. | — | Not itemized | — |
| 06 · CM-03/04/07 | Clear Orchid kind, set explicit retail. Change the business default to wholesale in Settings. Check Cedar and Orchid. Clear Orchid tier and reset business default to retail. | Only inherited tiers follow the default. Clearing restores inheritance. Other fields survive. | — | Not itemized | — |
| 07 · CM-03/05 | Edit Cedar shipping separately. On a draft change registration to unregistered then cancel and test discard protection. | Shipping changes alone. Draft never silently replaces saved registration. | — | Not itemized | — |
| 08 · CM-08 | Search name prefix, exact formatted phone and GSTIN. Try a miss, filter registration and switch sorts. Clear filters. | Correct rows, distinct no-match state and no search data in address bar. | — | Not itemized | — |
| 09 · CM-01/08 | Add Sample 01 through 26 with unique names. Browse both pages on stable data. Change filter. After 15 minutes try the old next page if available. | No gaps or repeats. Query changes restart paging. Expired cursor offers recovery. | — | Not itemized | — |
| 10 · CM-10 | Add a different buyer with Orchid phone. Cancel, review again, wait over five minutes and try confirmation. Review afresh and approve once. | Old approval cannot save. Explicit fresh confirmation creates a separate buyer once. | — | Not itemized | — |
| 11 · CM-05/10 | Create Second Books with Cedar GSTIN. Try Escape, then reopen and acknowledge the stronger warning. Save separately. | Masked warning, focus returns, acknowledgement required. Two distinct IDs. | — | Not itemized | — |
| 12 · CM-03 | Edit Maple in two tabs. Save credit days in one and a name change from stale data in the other. Review and reapply deliberately. | Stale save rejected. Latest terms retained. No silent overwrite. | — | Not itemized | — |
| 13 · CM-09/10 | Cancel then confirm archive of Cedar. Check archived detail, try edit, then restore and review the matching buyer again. | Active list excludes archived record. Read-only detail remains. Restore retains the same identity. | — | Not itemized | — |
| 14 · CM-11 | Inspect Cedar and Second Books activity. Check create, edit, override and lifecycle events on their respective records. | Newest first, actor, time, version and changed fields only. No contact values, note, proof or free text. | — | Not itemized | — |
| 15 · CM-01/03 | As B open A’s local detail URL privately and search A’s names. Create a minimal Maple as B. | A’s records unavailable. B has independent results and no cross-store warnings. | — | Not itemized | — |
| 16 · CM-02/03 | Take browser offline before saving a new unique draft. Reconnect. Follow recovery guidance, check directory before any deliberate retry. | Clear failure or receipt check. No automatic repeat write. A lost success is also covered by automation. | — | Not itemized | — |
| 17 · CM-12 | Review detail, history and Settings after edits. | No balance, due amount, invoice history, export or posting action. Seller registration unchanged. | — | Not itemized | — |
| 18 · Regression | Reload signed-in tabs. Open profile, business profile, outlet and invoice preview. Sign out in one tab. Reopen Customers directly. | Session restores before logout. Both tabs lose private access. Login required. | — | Not itemized | — |
| 19 · Accessibility | Try keyboard only, Escape, tab order, required errors, narrow 320px, tablet, desktop and 200% text. Check physical device and screen reader separately if available. | Controls readable and reachable. Focus trapped and returned by dialogs. Errors perceivable. Record unavailable equipment explicitly. | — | Not itemized | — |

Report only sanitized steps, expected and actual behavior, time, browser and support reference. Avoid recording private fields or authentication screens with secrets.

## Owner approval

- Tester and date — owner, 25 December 2026 IST. Browser and device coverage not reported
- Passed / failed / blocked / unverified — not itemized
- Defects — none reported. No separate statement on residual limitations
- Owner decision and date — "UAT approved", 25 December 2026 IST
- [Security and release decisions](CUSTOMER-MANAGEMENT-RELEASE-READINESS.md) remain separate. UAT does not authorize publication or migrations.
