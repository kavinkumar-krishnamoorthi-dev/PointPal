# Account settings guide

A verified owner reaches My profile, Security and Activity history from the business shell at /settings/account. The shell continues to require completed onboarding. The four account APIs use current Bearer authorization and the existing account permissions. They derive identity from the live session and return no-store responses. API permissions do not grant access to the business shell.

| Operation | Contract |
| --- | --- |
| GET /api/v1/auth/profile | Current owner's ID, name, verified email, verification state, role, business name, account status, version, and creation time when present. The business name comes from the saved legal name when available. |
| PATCH /api/v1/auth/profile | Accepts only name and expected version. The name is trimmed, preserves Unicode and has a 200-character limit consistent with signup. Matching-version no-ops return the current profile. A stale version returns 409 even for a no-op. A meaningful edit increments the version and inserts an account audit event atomically. |
| POST /api/v1/auth/change-password | Requires Bearer, trusted Origin, X-PointPal-CSRF and current and new passwords. The new password uses the existing 12 to 128 character policy. Angular checks confirmation; the request omits it. The cookie is cleared on confirmed success. |
| GET /api/v1/audit | Personal activity using cursor and limit. Defaults to 25, capped at 100. Stable descending occurredAt and ObjectId ordering. The cursor names a source event which must belong to the same authorized activity scope. Unknown and foreign cursors return 400. |

## Password change and session safety

Preserve password characters and spacing. Verify current credentials using Argon2id and reject reuse. Separate process-local limits allow five failed current-password attempts per account and thirty attempts per connection IP over 15 minutes. Production multi-instance deployments need distributed counters. The application uses direct connection addresses.

The mutation transaction revalidates current session-family, membership and tenant fences. It conditionally replaces the verified credential hash at the expected authVersion. The transaction increments authVersion, revokes all families, invalidates outstanding reset tokens, removes queued recovery secrets, queues the link-free confirmation at the verified address, and records the event. The existing link-free confirmation outbox type and lease protocol are shared with password reset. SMTP happens after commit. No schema or index migration is required. A late failure rolls changes back.

The browser holds the existing cookie Web Lock through password-change completion and cookie clearing. Any confirmed or ambiguous outcome clears local credentials and publishes the existing sign-out signal. An ambiguous response explains that the change may have completed and directs the owner to sign in or recover access. The browser never replays the password request or persists password fields. Profile hints carry a random marker. Other tabs reread the profile, and old auth generations and profile versions cannot overwrite a newer identity or profile.

## Activity mapping

Existing action codes map registration, verification, login, logout, password reset, onboarding and refresh replay to fixed text. New codes auth.profile.update and auth.password.change record committed mutations. Routine refresh and unknown, pending or unrelated events are omitted. The endpoint scopes by both tenant and actor and validates tenant and user target relationships for known actions. It returns only id, action, description and timestamp. Activity is rendered as text in Asia/Kolkata time. The existing tenant/time index is reused. General business audit, search and exports remain outside this personal activity contract.

Pages use a strict timestamp and ObjectId boundary. A new event that sorts ahead of the previous page appears when the owner reloads the first page. An event inserted behind the boundary can appear on a later page. Traversal does not hold a database snapshot across HTTP requests.

## Verification

Use the existing backend unit and isolated replica-set integration commands, Angular unit tests and Chrome browser tests described in the README. The integration runner uses the existing VM module option. Mailpit receives only synthetic test email for browser tests. Use POINTPAL_CAPTURE_UI=1 for synthetic screenshots. Record production audit results and pending dependency or environment checks in the dependency security guide.
