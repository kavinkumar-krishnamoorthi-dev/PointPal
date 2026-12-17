require('reflect-metadata');
const { plainToInstance } = require('class-transformer');
const { validateSync } = require('class-validator');
const { AuthEmailDto } = require('../dist/modules/auth/verification.controller');
const { ResetPasswordDto } = require('../dist/modules/auth/recovery.controller');
const { passwordResetEmail, passwordChangedEmail, passwordResetUrl } = require('../dist/modules/auth/recovery-email');
const { opaqueToken, matchesToken } = require('../dist/modules/auth/security');
const { nextDelivery } = require('../dist/modules/auth/auth-email-worker');
const { testConfig } = require('./config-fixture.cjs');

test('recovery trims and validates email and rejects additional properties', () => {
  const validate = input => validateSync(plainToInstance(AuthEmailDto, input), { whitelist: true, forbidNonWhitelisted: true });
  expect(validate({ email: ' Synthetic@Example.test ' })).toHaveLength(0);
  expect(validate({ email: 'missing-domain' }).length).toBeGreaterThan(0);
  expect(validate({ email: 'synthetic@example.test', tenantId: 'forged' }).length).toBeGreaterThan(0);
});
test.each([12, 128])('reset accepts %i Unicode code points and preserves password', count => {
  const password = ' ' + '🧪'.repeat(count - 2) + ' ';
  const input = plainToInstance(ResetPasswordDto, { token: opaqueToken(900).token, newPassword: password });
  expect(validateSync(input)).toHaveLength(0);
  expect(input.newPassword === password).toBe(true);
});
test.each([{ token: 'malformed' }, { token: 'x'.repeat(44) }, { newPassword: 'a'.repeat(11) },
  { newPassword: '🧪'.repeat(129) }, { confirmation: 'unexpected' }])('reset rejects invalid or additional fields', override => {
  const reset = plainToInstance(ResetPasswordDto, { token: opaqueToken(900).token, newPassword: 'synthetic valid value', ...override });
  expect(validateSync(reset, { whitelist: true, forbidNonWhitelisted: true }).length).toBeGreaterThan(0);
});
test('reset links use 256-bit secrets with a 15-minute lifetime and trusted URL fragments', () => {
  const result = opaqueToken(testConfig().lifetimes.reset, 0);
  expect(result.expiresAt.getTime()).toBe(900000);
  expect(Buffer.from(result.token, 'base64url')).toHaveLength(32);
  expect(matchesToken(result.token, result.hash)).toBe(true);
  const url = new URL(passwordResetUrl('https://trusted.example.test', result.token));
  expect({ origin: url.origin, pathname: url.pathname, search: url.search }).toEqual({ origin: 'https://trusted.example.test', pathname: '/reset-password', search: '' });
  expect(new URLSearchParams(url.hash.slice(1)).get('token') === result.token).toBe(true);
});
test('recovery templates escape user HTML, describe expiry and have a secret-free confirmation', () => {
  const reset = passwordResetEmail({ recipient: 'synthetic@example.test', ownerName: '<script>"', url: 'https://trusted.example.test',
    expiresAt: new Date(0), jobId: 'synthetic' });
  expect(reset.subject).toBe('Reset your PointPal password');
  expect(reset.html).toContain('&lt;script&gt;&quot;');
  expect(reset.html).not.toContain('<script>');
  expect(reset.text).toContain('single-use');
  expect(reset.text).toContain('15 minutes');
  const changed = passwordChangedEmail('synthetic@example.test', 'synthetic');
  expect(changed.subject).toBe('Your PointPal password has been changed');
  for (const body of [changed.html, changed.text]) {
    expect(body).toContain('sessions have been revoked');
    expect(body).not.toMatch(/https?:|href=|token=/);
  }
});
test('reset retries respect short expiry and notifications cap attempts without a token deadline', () => {
  const options = testConfig().emailWorker;
  expect(nextDelivery(options, { attempts: 2, deliverySecretExpiresAt: new Date(299999) }, new Date(0))).toBeNull();
  expect(nextDelivery(options, { attempts: 2 }, new Date(0))).toEqual(new Date(300000));
  expect(nextDelivery(options, { attempts: 5 }, new Date(0))).toBeNull();
});
