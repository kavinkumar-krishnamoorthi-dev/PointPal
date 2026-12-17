require('reflect-metadata');
const { JwtService } = require('@nestjs/jwt');
const { HttpException, HttpStatus } = require('@nestjs/common');
const { Reflector } = require('@nestjs/core');
const { readConfig } = require('../dist/config/config');
const { testConfig, testEnv } = require('./config-fixture.cjs');
const { PasswordService, AccessTokenService, DeliveryEncryption, opaqueToken, matchesToken } = require('../dist/modules/auth/security');
const { allowsCookieAction, redact, formatApiError, DtoValidationError, TrustedOriginGuard } = require('../dist/common/http');
const { RequestThrottling } = require('../dist/common/throttling');
const { ThrottlerStorageService } = require('@nestjs/throttler');
const { approvedMigrationUri, validateCompletedOnboarding } = require('../dist/database/migrations/migrate');

test('configuration has approved cookie, lifetimes, and rate defaults', () => {
  const config = testConfig();
  expect(config.jwt.seconds).toBe(600);
  expect(config.lifetimes).toEqual({ refresh: 1209600, verification: 86400, reset: 900 });
  expect(config.cookie).toMatchObject({ path: '/api/v1/auth', httpOnly: true, sameSite: 'lax', secure: false });
  expect(config.rates.loginAccount).toEqual({ limit: 5, ttl: 900000 });
});
test.each(['JWT_SIGNING_KEY', 'OUTBOX_ENCRYPTION_KEY'])('requires %s and rejects a trivial value', key => {
  const env = testEnv();
  expect(() => readConfig({ ...env, [key]: '' })).toThrow(key);
  expect(() => readConfig({ ...env, [key]: '0'.repeat(64) })).toThrow(key);
});
test('rejects shared secrets and insecure remote settings', () => {
  const env = testEnv();
  expect(() => readConfig({ ...env, OUTBOX_ENCRYPTION_KEY: env.JWT_SIGNING_KEY })).toThrow('independent');
  expect(() => readConfig({ ...env, SMTP_HOST: 'example.test' })).toThrow('loopback');
  expect(() => readConfig({ ...env, NODE_ENV: 'production' })).toThrow('origin');
});
test('production requires authenticated SMTP and secure cookie', () => {
  const env = { ...testEnv(), NODE_ENV: 'production', TRUSTED_BROWSER_ORIGIN: 'https://example.test', PUBLIC_FRONTEND_URL: 'https://example.test' };
  expect(() => readConfig(env)).toThrow('SMTP_USER');
  const config = readConfig({ ...env, SMTP_USER: 'test', SMTP_PASSWORD: 'test-smtp-password' });
  expect(config.cookie.secure).toBe(true);
  expect(config.smtp.secure).toBe(true);
});
test('Argon2id hashes and verifies without truncation and detects rehash need', async () => {
  const config = testConfig();
  const service = new PasswordService(config);
  const password = '🧪'.repeat(127) + 'A';
  const hash = await service.hash(password);
  expect(hash).toMatch(/^\$argon2id\$/);
  await expect(service.verify(hash, password)).resolves.toBe(true);
  await expect(service.verify(hash, password.slice(0, -1) + 'B')).resolves.toBe(false);
  await expect(service.verify(hash, password + 'B')).resolves.toBe(false);
  await expect(service.hash('a'.repeat(11))).rejects.toThrow('length');
  await expect(service.hash('a'.repeat(129))).rejects.toThrow('length');
  expect(service.needsRehash(hash)).toBe(false);
  expect(new PasswordService({ ...config, argon: { ...config.argon, timeCost: 3 } }).needsRehash(hash)).toBe(true);
});
const claims = { sub: 'a'.repeat(24), tenant: 'b'.repeat(24), session: 'c'.repeat(24), authVersion: 1 };
test('JWT signs only access claims with the configured 600-second expiry', () => {
  const service = new AccessTokenService(new JwtService(), testConfig());
  const token = service.sign({ ...claims, password: 'extra' });
  const decoded = new JwtService().decode(token);
  expect(service.verify(token)).toEqual(claims);
  expect(decoded.exp - decoded.iat).toBe(600);
  expect(decoded.password).toBeUndefined();
});
test('JWT rejects expired and missing expiry tokens, bad issuer, audience, claims, algorithm, and signature', () => {
  const config = testConfig();
  const jwt = new JwtService();
  const service = new AccessTokenService(jwt, config);
  const opts = { secret: config.jwt.key, issuer: config.jwt.issuer, audience: config.jwt.audience, expiresIn: 600 };
  const noExpiry = { ...opts };
  delete noExpiry.expiresIn;
  for (const token of [
    jwt.sign(claims, { ...opts, expiresIn: -1 }), jwt.sign(claims, noExpiry),
    jwt.sign(claims, { ...opts, issuer: 'other' }), jwt.sign(claims, { ...opts, audience: 'other' }),
    jwt.sign({ ...claims, authVersion: -1 }, opts), jwt.sign(claims, { ...opts, algorithm: 'HS384' }),
    jwt.sign(claims, { ...opts, secret: 'different' }),
  ]) expect(() => service.verify(token)).toThrow();
});
test('opaque token has 256 bits, a SHA-256 digest and an explicit expiry', () => {
  const value = opaqueToken(900, 0);
  expect(Buffer.from(value.token, 'base64url')).toHaveLength(32);
  expect(value.hash).toMatch(/^[a-f0-9]{64}$/);
  expect(matchesToken(value.token, value.hash)).toBe(true);
  expect(matchesToken(value.token + 'a', value.hash)).toBe(false);
  expect(matchesToken(value.token, 'bad')).toBe(false);
  expect(value.expiresAt.getTime()).toBe(900000);
  expect(opaqueToken(900).token).not.toBe(value.token);
});
test('AES-GCM uses independent nonces and authenticates binding, tag and ciphertext', () => {
  const service = new DeliveryEncryption(testConfig());
  const encrypted = service.encrypt('synthetic-secret', 'a');
  expect(encrypted.nonce).not.toEqual(service.encrypt('synthetic-secret', 'a').nonce);
  expect(service.decrypt(encrypted, 'a')).toBe('synthetic-secret');
  expect(() => service.decrypt(encrypted, 'b')).toThrow();
  for (const field of ['tag', 'ciphertext']) {
    const modified = Buffer.from(encrypted[field], 'base64url');
    modified[0] ^= 1;
    expect(() => service.decrypt({ ...encrypted, [field]: modified.toString('base64url') }, 'a')).toThrow();
  }
});
test('trusted origin requires the explicit CSRF header', () => {
  const config = testConfig();
  expect(allowsCookieAction(config.trustedOrigin, '1', config.trustedOrigin)).toBe(true);
  const reflector = { getAllAndOverride: () => true };
  const guard = new TrustedOriginGuard(reflector, config);
  const context = headers => ({ getHandler() {}, getClass() {}, switchToHttp: () => ({ getRequest: () => ({ headers }) }) });
  expect(() => guard.canActivate(context({ origin: 'https://outside.test', 'x-pointpal-csrf': '1' }))).toThrow('Forbidden');
  expect(() => guard.canActivate(context({ origin: config.trustedOrigin }))).toThrow('Forbidden');
});
test('access JWT guard rejects credentials missing from unannotated routes', async () => {
  const { AccessJwtGuard } = require('../dist/common/authorization.guard');
  const request = { rawHeaders: [], headers: {} };
  await expect(new AccessJwtGuard(new Reflector(), {}).canActivate({ getHandler: () => function () {}, getClass: () => class {},
    switchToHttp: () => ({ getRequest: () => request }) })).rejects.toMatchObject({ status: 401 });
});
test('API error format omits internal errors and preserves safe field errors', () => {
  expect(formatApiError(new Error('secret'), 'id')).toEqual({ status: 500, body: { code: 'INTERNAL_ERROR', message: 'Internal server error', correlationId: 'id' } });
  expect(formatApiError(new DtoValidationError([{ field: 'email', message: 'invalid' }]), 'id').body.fieldErrors).toEqual([{ field: 'email', message: 'invalid' }]);
  expect(formatApiError(new HttpException('private', HttpStatus.FORBIDDEN), 'id').body.message).toBe('Access denied');
});
test('redaction traverses nested data and scrubs credential-bearing links', () => {
  expect(redact({ passwordHash: 'test', nested: [{ token: 'raw', ok: true }], link: 'http://localhost/#token=raw' })).toEqual({
    passwordHash: '[redacted]', nested: [{ token: '[redacted]', ok: true }], link: '[redacted]',
  });
});
test('development accepts only the sandbox application identity over verified SRV or local development', () => {
  const env = { ...testEnv(), NODE_ENV: 'development' };
  const local = env.MONGODB_URI.replace('/pointpal_test?', '/pointpal_dev?');
  const sandbox = 'mongodb+srv://' + 'pointpal_sandbox_user:' + opaqueToken(60).token
    + '@sandbox.fixture.mongodb.net/pointpal_sandbox?appName=Sandbox';
  for (const uri of [local, sandbox]) {
    expect(readConfig({ ...env, MONGODB_URI: uri }).mongoUri === uri).toBe(true);
  }
  for (const uri of [
    sandbox.replace('/pointpal_sandbox?', '/?'), sandbox.replace('/pointpal_sandbox?', '/test?'),
    sandbox.replace('pointpal_sandbox_user', 'other'), sandbox.replace('sandbox.fixture', 'other.fixture'),
    sandbox + '&tls=false', sandbox + '&tlsInsecure=true', sandbox + '&tlsAllowInvalidHostnames=true',
    sandbox + '&authSource=other', local.replace('127.0.0.1', 'remote.invalid'),
  ]) {
    expect(() => readConfig({ ...env, MONGODB_URI: uri })).toThrow('Invalid MONGODB_URI');
  }
  expect(() => approvedMigrationUri(sandbox, 'pointpal_sandbox')).toThrow();
  expect(() => readConfig({ ...testEnv(), MONGODB_URI: sandbox })).toThrow('Invalid MONGODB_URI');
});
test('test boot requires an allowlisted disposable database on direct loopback rs0', () => {
  const env = testEnv();
  for (const uri of [
    env.MONGODB_URI.replace('127.0.0.1', 'remote.invalid'), env.MONGODB_URI.replace('rs0', 'rs1'),
    ...['pointpal_dev', 'pointpal_sandbox', 'pointpal_test_unknown'].map(db => env.MONGODB_URI.replace('pointpal_test', db)),
  ]) {
    expect(() => readConfig({ ...env, MONGODB_URI: uri })).toThrow('Invalid MONGODB_URI');
  }
  const redirected = env.MONGODB_URI.replace('directConnection=true', 'directConnection=false');
  expect(readConfig({ ...env, MONGODB_URI: redirected }).mongoUri === env.MONGODB_URI).toBe(true);
});
test('migration URI is pinned to approved local database and replica set', () => {
  expect(approvedMigrationUri(testEnv().MONGODB_URI, 'pointpal_test')).toContain('directConnection=true');
  expect(() => approvedMigrationUri(testEnv().MONGODB_URI, 'pointpal_dev')).toThrow();
  expect(() => approvedMigrationUri('mongodb://example.test/pointpal_dev?replicaSet=rs0', 'pointpal_dev')).toThrow();
});
test('completion predicate rejects missing addresses, state mismatch and missing applicable GSTIN', () => {
  const address = { line1: 'Synthetic', city: 'Synthetic', country: 'IN', stateCode: '33' };
  const fields = { legalName: 'Test', address, stateCode: '33', registrationType: 'unregistered', invoiceSeries: 'INV', creditSeries: 'CN', template: {}, defaultPriceTier: 'retail' };
  expect(validateCompletedOnboarding(fields, { address })).toBe(true);
  expect(validateCompletedOnboarding(fields, {})).toBe(false);
  expect(validateCompletedOnboarding({ ...fields, stateCode: '07' }, { address })).toBe(false);
  expect(validateCompletedOnboarding({ ...fields, registrationType: 'regular' }, { address })).toBe(false);
});
test('throttle counters separate policies and context keys', async () => {
  const storage = new ThrottlerStorageService();
  try {
    const throttle = new RequestThrottling(storage, testConfig());
    await throttle.consume('resendCooldown', 'SYNTHETIC@example.test');
    await expect(throttle.consume('resendCooldown', 'synthetic@example.test')).rejects.toThrow();
    await expect(throttle.consume('resendAccount', 'synthetic@example.test')).resolves.toBeUndefined();
    await expect(throttle.consume('resendCooldown', 'another@example.test')).resolves.toBeUndefined();
  } finally { storage.onApplicationShutdown(); }
});
