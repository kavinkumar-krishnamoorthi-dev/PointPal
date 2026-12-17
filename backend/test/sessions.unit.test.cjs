require('reflect-metadata');
const { plainToInstance } = require('class-transformer');
const { validateSync } = require('class-validator');
const { UnauthorizedException } = require('@nestjs/common');
const { LoginDto, RefreshCookie } = require('../dist/modules/auth/session.controller');
const { LoginFailures } = require('../dist/modules/auth/login-failures');
const { opaqueToken, tokenHash, matchesToken } = require('../dist/modules/auth/security');
const { testConfig } = require('./config-fixture.cjs');

test('login DTO trims only email and preserves password bytes', () => {
  const password = '  🧪 extended password  ';
  const input = plainToInstance(LoginDto, { email: ' Owner@example.test ', password });
  expect(input.email).toBe('Owner@example.test');
  expect(input.password === password).toBe(true);
  expect(validateSync(input)).toHaveLength(0);
});
test.each([{ role: 'owner' }, { tenantId: '0'.repeat(24) }, { password: '' }, { password: '🧪'.repeat(129) }, { email: 'invalid' }])(
  'login DTO rejects unexpected or invalid fields', extra => {
    const input = plainToInstance(LoginDto, { email: 'owner@example.test', password: 'synthetic example', ...extra });
    expect(validateSync(input, { whitelist: true, forbidNonWhitelisted: true }).length).toBeGreaterThan(0);
  },
);
test('login counters count only authentication failures and reset on success', async () => {
  const config = testConfig();
  config.rates.loginAccount.limit = 2;
  const throttle = new LoginFailures(config);
  const reject = () => Promise.reject(new UnauthorizedException());
  for (let i = 0; i < 2; i++) {
    await expect(throttle.check(' Owner@example.test ', reject)).rejects.toMatchObject({ status: 401 });
    await expect(throttle.check('owner@example.test', async () => true)).resolves.toBe(true);
  }
  await expect(throttle.check('owner@example.test', async () => { throw new Error('synthetic internal error'); })).rejects.toThrow();
  for (let i = 0; i < 2; i++) await expect(throttle.check('OWNER@example.test', reject)).rejects.toMatchObject({ status: 401 });
  await expect(throttle.check('owner@example.test', async () => true)).rejects.toMatchObject({ status: 429 });
});
test('parallel account attempts reserve bounded slots and expire without permanent lockout', async () => {
  jest.useFakeTimers();
  try {
    const config = testConfig();
    config.rates.loginAccount.limit = 1;
    const throttle = new LoginFailures(config);
    let complete;
    const pending = throttle.check('synthetic@example.test', () => new Promise(resolve => { complete = resolve; }));
    await expect(throttle.check('synthetic@example.test', async () => true)).rejects.toMatchObject({ status: 429 });
    complete(true);
    await pending;
    await expect(throttle.check('synthetic@example.test', async () => { throw new UnauthorizedException(); })).rejects.toMatchObject({ status: 401 });
    jest.advanceTimersByTime(config.rates.loginAccount.ttl);
    await expect(throttle.check('synthetic@example.test', async () => true)).resolves.toBe(true);
  } finally { jest.useRealTimers(); }
});
test('refresh cookie writes and clears with shared security attributes', () => {
  const config = testConfig();
  config.cookie.secure = true;
  const cookie = new RefreshCookie(config);
  const response = { cookie: jest.fn(), clearCookie: jest.fn() };
  const expires = new Date();
  cookie.write(response, 'synthetic', expires);
  cookie.clear(response);
  const attrs = { path: '/api/v1/auth', httpOnly: true, secure: true, sameSite: 'lax' };
  expect(response.cookie).toHaveBeenCalledWith('pointpal_refresh', 'synthetic', { ...attrs, expires });
  expect(response.clearCookie).toHaveBeenCalledWith('pointpal_refresh', attrs);
});
test('opaque credentials retain 256 bits and a 14-day absolute lifetime', () => {
  const token = opaqueToken(testConfig().lifetimes.refresh, 0);
  expect(Buffer.from(token.token, 'base64url')).toHaveLength(32);
  expect(matchesToken(token.token, tokenHash(token.token))).toBe(true);
  expect(token.expiresAt.getTime()).toBe(14 * 86400000);
});
