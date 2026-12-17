# Security test report

Prompt 012 uses local PointPal, MongoDB replica-set fixtures, and synthetic Mailpit accounts. The API and browser harness use loopback addresses. The authorization probe exists only in the Nest test module. No third-party systems are security test targets.

## Findings register

| ID | Severity | Component and condition | Expected / observed | Resolution and regression | Remaining risk |
| --- | --- | --- | --- | --- | --- |
| PP-012-01 | High | Angular CLI package tooling processes archives | Patched archive parser / tar 7.5.24 through pacote and node-gyp | Angular 20 patch line has no supported tar 8 resolution. Separate Prompt 012A proposal. | Blocks local release until fixed or explicitly accepted. Keep build inputs and lockfiles trusted. |
| PP-012-02 | Medium | API error responses, especially denied activity requests | Consistent privacy headers / activity HTTP headers were attached only on success | Apply no-store middleware to activity and auth, add nosniff, no-referrer, frame denial and remove Express identification. Test on authorization rejection and check CORS response headers. | Deployment must independently verify edge headers. |
| PP-012-03 | Moderate | Backend Jest and frontend CLI/Karma development tooling | Supported patched glob/minimatch graph / advisory-affected copies remain | Investigated supported package ranges and compatible upgrades. See dependency security guide. | Review developer and CI exposure to untrusted file and pattern inputs. |
| PP-012-04 | Medium | Express rejects an authentication request above the existing parser limit | Public 413 error / generic exception filter treated the parser error as an internal error | Translate the specific request-size error to a redacted 413 and document it in OpenAPI. The integration test covers the existing limit. | Production ingress limits and response behavior still need verification. |
| PP-012-05 | Quality | Twenty concurrent local profile reads | Provisional p95 at most 300 ms / observed p95 352 ms | Recorded a reproducible baseline. Further profiling is needed before changing query or authorization behavior. | Results are local and the profile-read target remains unmet in this run. |
| PP-012-06 | Medium | Concurrent session restoration in Firefox | Both tabs restore in sequence / the waiting tab failed closed in one full run | Hold the shared lock while briefly waiting for a pending storage marker to settle. Recheck generation and the marker before proceeding. A still-pending or uncertain marker continues to prohibit rotation. | Covered by a focused cross-tab regression and the persistent-pending unit check. |
| PP-012-07 | Medium | Email-token reset on WebKit | An unrelated browser session remains intact / the isolated proxy saw an ambient cookie despite Fetch's omit setting, and the old reset controller cleared any received refresh cookie | Clear a recognized cookie only when its account matches the reset token's account. The browser test verifies wire receipt through a boolean-only test proxy header. The API regression verifies an unrelated refresh session survives. | WebKit on Windows is engine evidence only. The client continues to request credential omission. |
| PP-012-08 | Low | Route navigation focus in WebKit | An active form field keeps keyboard focus / deferred route-heading focus could take focus during rapid sign-in after recovery | Preserve focus when an editable control is already active. The browser sign-in helper checks that the email remains present before submission. | Screen-reader behavior remains unverified. |

## Coverage and limits

Existing unit and real replica-set suites cover token validation, session rotation and replay, account and outlet authorization, rollback, concurrent mutations, link and outbox lifecycle, and BSON precision. Existing browser flows cover same-origin credential routing, in-memory access tokens, token fragment cleanup, independent device revocation, recovery and cross-tab rotation. Prompt 012 adds HTTP header, defensive input-boundary and viewport checks. See the final validation record for executed counts.

Readiness uses a two-second abort signal and remains separate from liveness. Replica-set tests close their application connection to exercise dependency failure. Mail delivery is at least once. Current process-local throttling and direct-IP handling are appropriate for the loopback topology. Deployment needs shared rate limiting, an explicit trusted proxy topology and separate validation.

CSP and HSTS for the SPA and production ingress remain deployment work. Angular Material and runtime styles need an evaluated nonce or compatible style policy. Documented hosting controls require verification against the actual deployed response. The local API issues the headers listed in the register. Existing same-origin proxying does not require credentialed CORS.

The scope does not establish timing indistinguishability across account classes, full WCAG conformance or public production security. Use local synthetic regression results as evidence only for the exercised setup.

## Evidence by area

| Area | Covered by the regression suites or source review | Limits |
| --- | --- | --- |
| Credentials and authorization | Argon2id checks, JWT signature and claims validation, current session and membership policies, account and tenant-scoped reads and writes, protected audit projection | The review uses existing guarded fixture permissions. No public security probe is installed. |
| Session and email lifecycle | Refresh rotation and replay, logout, expiry, recovery and password-change revocation, verification binding, encrypted outbox cleanup, Mailpit delivery and retry/lease fixtures | No claim of exactly-once SMTP delivery or equivalent behavior under production provider load. |
| HTTP boundaries | Invalid, absent, oversized and nested non-string fields, correlation-based error envelope, account no-store headers and cross-origin preflight without credential grants | Coverage is a regression sample. It does not exhaust encodings, unsupported media types, intermediary behavior or the entire input space. |
| Frontend | In-memory access credentials, metadata-only storage markers, trusted relative API paths, token fragment cleanup, mutation non-replay, Angular text binding and visible form-focus checks | Browser tests are limited to the pinned engines and their Windows runtimes. No screen reader or physical device run. |
| Secrets | Final custom pattern scan over 152 tracked and unignored working-tree files and applicable historical diffs found no candidates | Targeted patterns cover private-key blocks, AWS and GitHub token forms and selected configured secrets. This does not certify all possible secret formats. |
