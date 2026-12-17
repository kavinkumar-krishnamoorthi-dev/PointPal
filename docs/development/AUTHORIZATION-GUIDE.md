# Authorization and tenant isolation

Follow this guide for every PointPal business module. The FRD defines behavior, the DDD defines ownership and storage, and OpenAPI defines the public contract.

## Request lifecycle

1. Middleware assigns a correlation ID and parses cookies. The access guard classifies the route. A protected route requires exactly one bounded Authorization Bearer header.
2. Access JWT validation checks HS256, signature, issuer, audience, expiry and the required claim formats. The service resolves the stable family root and verifies current expiry, revocation, authVersion, verified active user, active tenant, current owner membership and the single active outlet.
3. The guard attaches an immutable request-local context. The permission guard checks the declared policy and the current role. For a business policy it also checks current onboarding status.
4. The controller obtains context with `@CurrentAuth()`. Repositories use the trusted tenant and outlet keys from that context. Sensitive writes perform fresh authorization in their own transaction.

`AuthenticatedContext` carries user, tenant, membership, role, permissions, outlet, family, authVersion, onboarding status and correlation ID. The guard constructs it after validation. Do not reconstruct it from client data, copy its fields into an unverified object, or cache it across requests.

## Route policy

| Policy | Purpose |
|---|---|
| `@Public()` | Explicit unauthenticated routes such as signup, login, recovery request, resend and health. Rate limits, validation and applicable Origin and CSRF rules still run. |
| `@EmailTokenAuthenticated()` | Verification and reset. The handler validates and consumes the purpose-bound email credential. |
| `@CookieAuthenticated()` | Refresh and logout. The handler validates the refresh cookie. The trusted-Origin guard requires the CSRF header. |
| `@AccountPermissions(...)` | Bearer route with named grants, available while onboarding is incomplete. |
| `@BusinessPermissions(...)` | Bearer route with named grants and completed onboarding. |
| `@AuthenticatedOnly(scope)` | Deliberate identity-only policy with explicit account or business scope. |

Login is public and also uses `@CookieCsrf()` because it sets a credential cookie. The docs UI is separate middleware outside the versioned application API. A route without alternative credential metadata requires Bearer authentication. Missing protected-policy metadata then denies the request. Avoid mixing public or alternative credentials with protected policy declarations.

Use centralized `Permission` constants. Names follow `module:operation` or `module:resource:operation` for auth. The current Owner mapping explicitly includes approved dashboard, customers, suppliers, products, sales, purchases, inventory, expenses, reports, settings and account/onboarding operations. Add future grants to the registry and update tests. Multiple listed grants mean all are required. Owner must pass tenant isolation and the business onboarding gate.

## Repository patterns

Construct `TenantRepository` in server-side module code with the intended model, scope, and explicit readable, filterable and writable field lists. Use `tenant` for tenant-wide collections and `outlet` only for collections with a documented outlet key. Pass the guard-supplied context and the same MongoDB session to related operations.

| Secure implementation | Insecure implementation |
|---|---|
| `products.require(actor, id, session)` | Looking up by ID globally and checking ownership after returning content. |
| `invoices.create(actor, validatedFields, session)` with an outlet repository | Accepting tenant or outlet from the body or merging request fields into trusted scope. |
| Declare an allowlisted `customerId` relationship to a tenant-scoped customers repository | Storing a caller-supplied related ID without a scoped lookup in the same transaction. |
| `invoices.listWithRelated(actor, 'customerId', customers, 'customer')` with server-selected fields and projected related output | Raw client aggregation, or a join matching only the related ID. |

The helper rejects scope keys and query operators in filters. It accepts allowlisted scalar equality filters, projects approved fields, and uses plain `$set` updates. Use the module's validated archive or void fields for logical removal. The helper exposes no hard-delete operation. Bulk updates are bounded, use the same scoped updates and require a transaction. Let any rejected entry abort that transaction.

Declare writable scalar relationships with the repository's `references` option. It validates provided IDs through the related repository and requires a shared transaction. Use explicit reviewed queries for arrays, cross-scope resources, state prerequisites or model relationships the helper cannot express. For related resources, return 404 through the scoped lookup. A false or empty join result must carry no foreign fields.

The aggregation helpers build their stages on the server. They prepend a tenant or outlet match and enforce the related scope inside each lookup pipeline before projection. Use the same constraints for reports, exports and file ownership. Prefer explicit scoped lookups over populate. When a reviewed populate is necessary, set a server-owned scope match and safe projection on the populated model and treat a missing relation as unavailable. Authorize attachment metadata before generating a private object URL. Never authorize by a client-supplied object key.

Preserve BSON Int64/BigInt and Decimal128 through persistence. Serialize money and quantities according to the module's approved API contract. Keep raw model data and sensitive fields out of responses.

## Transactional authorization

For onboarding completion, the service revalidates current family, user, tenant, membership and outlet using the operation's MongoDB session. It checks identity consistency against the guarded request and writes fences on user, membership, tenant and family root before its scoped, versioned outlet/settings/tenant mutations and audit. Conflicting security writes force a retry against current state. A committed revocation that wins before the fence rejects the retried write. A write serialized first can commit. Request authorization does not cancel an operation already committed.

For sensitive business writes and future financial posting, use `SessionService.authorizeWrite(actor, session)` and reload current permissions and onboarding from the returned principal inside the transaction. Check scoped resource state and optimistic versions in the write predicates. If outlet eligibility can change independently of the business write, include an outlet write fence or equivalent reviewed conditional operation. Ordinary repository filtering is an ownership boundary and does not itself authorize a business action or provide a revocation fence. Keep external calls outside transactions.

## Errors and tests

- Use 401 for missing or unusable credentials, expired or revoked sessions, or failed live identity relationships. Use 403 for a valid identity with an inapplicable policy or permission. The business gate returns 403 with `ONBOARDING_REQUIRED`.
- Return 404 for an absent resource or one outside the trusted scope. Malformed IDs or disallowed fields use 400 and stale versions use 409. Keep correlation IDs and omit private resource details and credentials.
- Cover two tenants and their distinct outlets using real JWTs. Test logout and reset against the actual guard, stale versions, disabled memberships, wrong-outlet records, related lookups, and cross-tenant read/write/list/report paths. Keep fixture controllers in test modules only. Use synthetic data and a guarded test database.

## Future module checklist

- [ ] Declare credential and authorization policy for every route and update OpenAPI.
- [ ] Resolve identity with the global guard and derive scope from `@CurrentAuth()`.
- [ ] Define grants, readable fields, filters, writable fields and trusted related resources.
- [ ] Apply business onboarding and transaction-time authorization where required.
- [ ] Scope list, count, writes, bulk, joins, reports, exports and attachments.
- [ ] Test tenant substitution, outlet ownership, stale versions and revocation.
- [ ] Verify exact BSON values, safe response projection and sanitized logging.

Personal account activity uses account read permission plus tenant, actor, and approved relationship filters. Account writes reuse the existing session and membership fences. See the [account settings guide](ACCOUNT-SETTINGS-GUIDE.md).
