require('reflect-metadata');
const { JwtService } = require('@nestjs/jwt');
const { testConfig } = require('./config-fixture.cjs');
const { bearerToken, AccessJwtGuard } = require('../dist/common/authorization.guard');
const { formatApiError } = require('../dist/common/http');
const { Permission, authenticatedContext, isAuthenticatedContext, permissionsFor, requirePermissions, requireBusinessOnboarding } = require('../dist/common/authorization-policy');
const { AccessTokenService } = require('../dist/modules/auth/security');
const { TenantRepository } = require('../dist/database/tenant-repository');

const principal = (overrides = {}) => ({
  userId: '1'.repeat(24), tenantId: '2'.repeat(24), membershipId: '3'.repeat(24),
  outletId: '4'.repeat(24), sessionId: '5'.repeat(24), authVersion: 1, role: 'owner',
  onboardingStatus: 'incomplete', ...overrides,
});
const ctx = () => authenticatedContext(principal(), 'test-correlation');

test.each([undefined, ['Bearer a.b.c'], 'Basic a.b.c', 'Bearer a.b', 'Bearer a..c',
  'Bearer a.b.c, Bearer a.b.c', 'Bearer  a.b.c', 'Bearer a.b.c\n', 'Bearer ' + 'a'.repeat(4097) + '.b.c'])(
  'Bearer parser rejects missing, malformed or oversized credentials', value => {
    expect(() => bearerToken([], value)).toThrow('Unauthorized');
  },
);
test('Bearer parser rejects duplicate header lines and accepts the scheme case-insensitively', () => {
  expect(() => bearerToken(['Authorization', 'Bearer a.b.c', 'authorization', 'Bearer a.b.c'], 'Bearer a.b.c')).toThrow('Unauthorized');
  expect(bearerToken(['authorization', 'bearer a.b.c'], 'bearer a.b.c')).toBe('a.b.c');
});

test('JWT validation rejects malformed signed claims and unsupported algorithms', () => {
  const jwt = new JwtService(), config = testConfig(), access = new AccessTokenService(jwt, config);
  const claims = { sub: '1'.repeat(24), tenant: '2'.repeat(24), session: '5'.repeat(24), authVersion: 1 };
  const options = { secret: config.jwt.key, issuer: config.jwt.issuer, audience: config.jwt.audience, expiresIn: 600 };
  const candidates = [
    jwt.sign(claims, { ...options, secret: 'wrong' }),
    jwt.sign(claims, { ...options, issuer: 'wrong' }),
    jwt.sign(claims, { ...options, audience: 'wrong' }),
    jwt.sign(claims, { ...options, expiresIn: -1 }),
    jwt.sign(claims, { ...options, algorithm: 'HS512' }),
    jwt.sign({ ...claims, session: undefined }, options),
    jwt.sign({ ...claims, authVersion: '1' }, options),
    jwt.sign({ ...claims, tenant: 'invalid' }, options),
  ];
  for (const candidate of candidates) expect(() => access.verify(candidate)).toThrow();
});

test('remaining guard policies never leak an actor between simultaneous requests', async () => {
  const guard = new AccessJwtGuard({ getAllAndOverride: () => undefined }, {
    validateAccess: async token => principal({ tenantId: token.startsWith('aa') ? 'a'.repeat(24) : 'b'.repeat(24) }),
  });
  const build = (bearer, correlationId) => {
    const req = { rawHeaders: [], headers: { authorization: 'Bearer ' + bearer }, pointpal: { correlationId } };
    return { req, execution: { getHandler() {}, getClass() {}, switchToHttp: () => ({ getRequest: () => req }) } };
  };
  const a = build('aa.b.c', 'a'), b = build('bb.b.c', 'b');
  await Promise.all([guard.canActivate(a.execution), guard.canActivate(b.execution)]);
  expect(a.req.pointpal.actor).toMatchObject({ tenantId: 'a'.repeat(24), correlationId: 'a' });
  expect(b.req.pointpal.actor).toMatchObject({ tenantId: 'b'.repeat(24), correlationId: 'b' });
  expect(Object.isFrozen(a.req.pointpal.actor)).toBe(true);
  expect(Object.isFrozen(a.req.pointpal.actor.permissions)).toBe(true);
  expect(isAuthenticatedContext({ ...a.req.pointpal.actor })).toBe(false);
  for (const credential of ['public', 'email-token', 'refresh-cookie']) {
    const { ROUTE_CREDENTIAL } = require('../dist/common/http');
    const noAccess = new AccessJwtGuard({ getAllAndOverride: key => key === ROUTE_CREDENTIAL ? credential : undefined }, { validateAccess: jest.fn() });
    await expect(noAccess.canActivate({ getHandler() {}, getClass() {} })).resolves.toBe(true);
  }
});

test('permission registry fails closed for unknown roles, unknown permissions and undeclared policy', () => {
  expect(permissionsFor('future-staff')).toBeUndefined();
  expect(() => authenticatedContext(principal({ role: 'unknown' }), 'q')).toThrow('Forbidden');
  const actor = ctx();
  expect(() => requirePermissions(actor, undefined)).toThrow('Forbidden');
  expect(() => requirePermissions(actor, { scope: 'account', required: [] })).toThrow('Forbidden');
  expect(() => requirePermissions(actor, { scope: 'business', required: [Permission.ProductsRead, 'unknown:grant'] })).toThrow('Forbidden');
  expect(() => requirePermissions(actor, { scope: 'account', required: [Permission.AuthOnboardingRead, Permission.AuthOnboardingComplete] })).not.toThrow();
});

test('business gate uses trusted current onboarding with a stable error envelope', () => {
  let error;
  try { requireBusinessOnboarding(ctx()); } catch (caught) { error = caught; }
  expect(formatApiError(error, 'correlation')).toMatchObject({ status: 403, body: { code: 'ONBOARDING_REQUIRED', correlationId: 'correlation' } });
  expect(() => requireBusinessOnboarding(authenticatedContext(principal({ onboardingStatus: 'complete' }), 'q'))).not.toThrow();
});

test('repository constructs scoped filters, rejects operators, ownership writes and fabricated context', async () => {
  const projection = { session: jest.fn().mockReturnThis(), select: jest.fn().mockReturnThis(),
    setOptions: jest.fn().mockReturnThis(), lean: jest.fn().mockResolvedValue({ _id: 'fixture' }) };
  const model = { findOne: jest.fn().mockReturnValue(projection),
    findOneAndUpdate: jest.fn().mockReturnValue(projection) };
  const tenant = new TenantRepository(model, { scope: 'tenant', filter: ['name'], write: ['name'], read: ['name'] });
  const outlet = new TenantRepository(model, { scope: 'outlet', filter: ['name'], write: ['name'], read: ['name'] });
  const id = '0'.repeat(24), actor = ctx();
  await tenant.require(actor, id);
  expect(model.findOne.mock.calls[0][0].tenantId.toHexString()).toBe(actor.tenantId);
  expect(model.findOne.mock.calls[0][0].outletId).toBeUndefined();
  await outlet.update(actor, id, { name: 'synthetic' });
  expect(model.findOneAndUpdate.mock.calls[0][0].outletId.toHexString()).toBe(actor.outletId);
  expect(model.findOneAndUpdate.mock.calls[0][1]).toEqual({ $set: { name: 'synthetic' } });
  expect(() => tenant.count(actor, { tenantId: actor.tenantId })).toThrow('Bad Request');
  expect(() => tenant.count(actor, { name: { $ne: 'synthetic' } })).toThrow('Bad Request');
  await expect(tenant.update(actor, id, { tenantId: 'f'.repeat(24) })).rejects.toMatchObject({ status: 400 });
  await expect(tenant.update(actor, id, { $unset: { tenantId: 1 } })).rejects.toMatchObject({ status: 400 });
  await expect(tenant.require({ ...actor }, id)).rejects.toMatchObject({ status: 403 });
});
