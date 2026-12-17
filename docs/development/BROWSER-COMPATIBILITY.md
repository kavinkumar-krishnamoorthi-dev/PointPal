# Browser compatibility

Playwright uses isolated ports 4319 and 3319, the guarded browser fixture database and local Mailpit. Set POINTPAL_BROWSER_ENGINE to chromium, firefox, or webkit before calling node test/browser/run.cjs from frontend after the browser-test build. Chromium may optionally use POINTPAL_BROWSER_CHANNEL=chrome. Install the matching Playwright browsers with npx playwright install chromium firefox webkit.

Run engines sequentially on the same machine. Trace, automatic screenshot and video collection are off. Safari and iOS device compatibility cannot be inferred from Playwright WebKit. PointPal requires an available Web Locks implementation and writable site storage. The session coordinator fails closed if either is unavailable.

Browser regression tests exercise account lifecycle, onboarding, cross-tab coordination and account settings. The suite checks public authentication and protected screens at 360, 768, 1024 and 1440 px and exercises keyboard focus on selected flows. No independent screen reader, physical touch target or full WCAG audit is recorded.

## Local execution

Desktop Chrome passed 22 tests, including real Mailpit flows, cross-tab guards, account settings and the public auth viewport sweep. The data-free benchmark is accounted for separately in [local performance](PERFORMANCE-REPORT.md).

Firefox 159.0 initially failed closed while a second tab waited for an in-flight refresh. A bounded wait under the same lock allowed the marker to settle without retrying a potentially consumed cookie. Three focused cases passed, and all 22 Firefox cases passed in the next full run.

WebKit 27.2 on Windows sent an ambient cookie in a recovery flow even though the client requested credential omission. The isolated proxy verified receipt using a boolean-only test response header. The API now clears only a cookie tied to the account being reset. The unrelated-account case verifies the previously signed-in tab can reload and restore its session. An initial full run after that correction passed 21 of 22 cases. The remaining failure was immediate login after recovery, where delayed route focus could interrupt email entry.

After the route-focus fix, WebKit passed all 22 cases. The latest full result for each engine was 22 of 22. Chrome and Firefox full passes preceded the final focus adjustment. Both engines then passed focused recovery and public viewport checks on the final build after clean installation. Test-specific failure artifacts are discarded by the harness because some browser accessibility snapshots can render form values. Physical Safari and iOS and assistive-technology coverage remain open.

## Prompt 012A isolated upgrade (2026-12-12)

The Angular 21 checkpoint and final Angular 22 build each passed all 22 cases on each of the three pinned Playwright engines. The existing Chromium capture path produced 12 screenshots per checkpoint. The four viewport widths, form validation, keyboard focus, wizard navigation, account sections, cursor pagination, cookie coordination and reset behavior passed. A separate Chromium probe verified reduced motion, palette tokens and keyboard password visibility controls at each width. The [upgrade report](ANGULAR-UPGRADE-REPORT.md) records the image comparison and coverage limits.
