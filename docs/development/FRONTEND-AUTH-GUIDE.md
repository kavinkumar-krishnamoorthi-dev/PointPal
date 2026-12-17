# Angular authentication guide

## Routes and responsibilities

The lazy auth layout hosts `/auth/login`, `/auth/signup`, `/auth/check-email`, `/auth/verify-email`, `/auth/resend-verification`, `/auth/forgot-password` and `/auth/reset-password`. The anonymous layout has no business sidebar. Backend links still use `/verify-email` and `/reset-password`. Angular redirects those aliases after capturing the fragment. `/onboarding` is the protected business setup wizard. The existing dashboard and module placeholders sit under the authenticated and completed-onboarding guards. The NestJS guards remain authoritative.

`AuthFormPage` uses Reactive Forms and Material controls. It preserves password characters, validates confirmation locally, omits confirmation from API requests and displays only generic registration and recovery acknowledgements. Login accepts a return URL only from the fixed list of business paths. No email address travels in a query parameter. Approved legal terms and versioned acceptance metadata remain public-release prerequisites. The checkbox labels the local terms as provisional.

## API and session state

`AuthApi` uses relative `/api/v1` routes through the same-origin proxy. It sends the OpenAPI request shapes and carries safe correlation IDs through its error parser. Screens use controlled status messages and never display the server's raw exception.

`AuthSession` exposes initializing, authenticated, unauthenticated and unavailable states through Angular Signals. It retains the JWT in a private in-memory field. The signal contains expiry, user, tenant, family and onboarding metadata read from the documented API response and JWT. These browser hints do not grant access. Store no credential or identity metadata in localStorage, sessionStorage, IndexedDB, URLs or application-managed cookies.

Guest and protected-route guards resolve initialization when needed. Explicit verification, check-email, resend, forgot and reset pages do not restore a cookie session just to display. Protected content waits until the guard has resolved. The browser manages the HttpOnly cookie. The relative API interceptor adds Bearer only for protected routes, adds the required CSRF header to login, refresh and logout, and preserves the browser-generated Origin. Public email operations omit credentials. API redirects are rejected.

## Refresh and shared-cookie coordination

Within a tab, one in-flight refresh promise owns restoration. Subsequent waits share its result. A protected GET or HEAD that receives 401 may retry once with a replacement JWT for the same session family. Mutations, public routes, other origins, and ordinary 403 responses never trigger a refresh retry. `ONBOARDING_REQUIRED` redirects to the protected status page. Retrying a read under a different login family is prohibited.

Same-origin Web Locks serialize login, refresh and logout across tabs. The lock remains held until the browser has processed the cookie response. A waiting tab re-reads the current marker and either declines the request or uses the cookie that is current at dispatch. Since tabs do not share JWTs, two fresh tabs may each rotate once, in order. Origin storage events deliver non-secret notifications. BroadcastChannel alone would not provide locking and is unused. No JWT is transferred between tabs, even in memory.

| Storage key | Fields and lifecycle |
|---|---|
| `pointpal.session.marker` | Random `epoch` and phase `pending`, `active`, `signed-out`, `logout-unconfirmed` or `uncertain`. Replaced when the cookie operation changes phase. No account or token identifiers. |
| `pointpal.session.logout` | Random logout intent ID written before acquiring the lock, kept through logout and cleared only by a later confirmed login that saw the same intent. It prevents automatic restoration after failed logout. |
| `pointpal.session.notice` | Latest random reset notification ID. Replaced by subsequent notices. Existing tabs receive it through storage events. |

A pending operation is recorded before dispatch. If a response is lost or a tab exits before recording the result, the next lock holder stops restoration and requires explicit sign-in. A per-tab generation fences late completions. Both Web Locks and writable origin storage are required for cookie-backed sign-in and restoration. Unsupported environments fail closed. Public email flows remain available.

Logout clears in-memory access before calling the server. Other tabs observe the intent and discard access. A network failure leaves local access cleared and shows a retry action without claiming server revocation. The marker survives reload. Password reset requests ask Fetch to omit credentials. If a browser sends an ambient refresh cookie, the API clears it only when it belongs to the account whose password was reset. After a successful reset, tabs check their own Bearer session without automatic refresh. A revoked family clears local state, and an unrelated active family remains signed in.

## Token links and browser security

The bootstrap reads a single valid fragment token on the allowed verification and recovery paths and replaces the current history entry before Angular routing. The page keeps it in memory, discards it after success or terminal rejection and clears it on destruction. Opening a link performs no verification POST. An explicit action submits the token. Referrer policy is `no-referrer`. Forms and errors use normal Angular bindings and sanitization, with no analytics, external fonts or tracking assets.

Apply the deployment CSP in the serving layer. The app needs same-origin script and connection access, and Angular/Material dynamic styles need the deployment nonce policy supported by Angular. No production CSP headers were introduced or certified in this stage.

## Design and testing

Reusable SCSS tokens define PointPal navy, blue accent, teal success, pale background, white surface and dark text. The provisional split layout collapses the introductory panel on smaller widths. Use semantic headings, labeled fields, inline descriptive errors, visible focus, keyboard-operable password controls, and reduced-motion styles. Browser tests exercise 360, 768, 1024 and 1440 pixels. These checks do not replace a full WCAG or assistive-technology audit.

Build the backend with `npm run build` in `backend`, start loopback MongoDB replica set and Mailpit, then use `npm run test:unit` and `npm run test:browser` from `frontend`. Install Chromium with `npx playwright install chromium` when needed. The browser runner starts the real NestJS server and test-only static proxy on ports 3319 and 4319. It restricts MongoDB to `pointpal_test_frontend` and runs migrations there. The distinct browser-test bundle includes a credential-free concurrent-read probe. Production has no probe. The test worker uses local Mailpit and synthetic recipients only.

Use `CHROME_BIN` for the unit runner when needed and `POINTPAL_BROWSER_CHANNEL=chrome` for installed Chrome in Playwright. Screenshots, video and traces are off by default. `POINTPAL_CAPTURE_UI=1` captures only empty login and signup screens into the ignored test-results directory. Never use real credentials or upload browser reports containing request payloads.

The Angular 20 baseline tar advisory concerns Angular CLI tooling. For local verification use the reviewed lockfile and registry artifacts, a least-privilege isolated workspace, and the approved npm scripts. Avoid remote schematics, `ng add`, `ng update`, and untrusted package archives until the coordinated CLI/build remediation is reviewed. Production browser code excludes the CLI dependency.

### Business onboarding

A verified owner retrieves current status and scoped prefill at /onboarding. An onboarding notification carries only a random marker. Other tabs query the server under their current session. Confirmed results update the session signal without rewriting JWTs or rotating the cookie. Pending form values stay in memory. See the [business onboarding guide](BUSINESS-ONBOARDING-GUIDE.md).

Authenticated password change uses the existing cookie Web Lock and logout notification. Confirmed and ambiguous outcomes require sign-in again. Profile notifications contain only an opaque event marker. See the [account settings guide](ACCOUNT-SETTINGS-GUIDE.md).

Cross-engine runs and the limitations of local browser checks are recorded in [browser compatibility](BROWSER-COMPATIBILITY.md). The Web Locks and storage requirements are unchanged.

During restoration, the lock holder can briefly wait for a pending marker to settle across documents. It rechecks generation and storage before using a cookie. A marker that stays pending still fails closed and never triggers a refresh retry.

## Prompt 012A isolated upgrade (2026-12-12)

The approved migration used the official Angular update schematics in a detached worktree. Angular 22 retains Zone.js, reactive forms and the same-origin cookie lock. The coordinator awaits the lock callback through completion. For framework reviews, preserve the assertions covering the Firefox pending marker and the account-specific reset cookie on WebKit. The [upgrade report](ANGULAR-UPGRADE-REPORT.md) records the compiler and browser verification.
