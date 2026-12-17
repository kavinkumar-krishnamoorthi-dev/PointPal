const { plainToInstance } = require('class-transformer');
const { validateSync } = require('class-validator');
const { Types } = require('mongoose');
const { ActivityQueryDto, ChangePasswordDto, ProfilePatchDto } = require('../dist/modules/auth/account.controller');
const { accountActivity, AccountService } = require('../dist/modules/auth/account.service');
const { LoginFailures } = require('../dist/modules/auth/login-failures');
const { UnauthorizedException } = require('@nestjs/common');
const { passwordChangedEmail } = require('../dist/modules/auth/recovery-email');

const validate = (dto, body) => validateSync(plainToInstance(dto, body), { whitelist: true, forbidNonWhitelisted: true });

test('profile accepts trimmed Unicode and rejects protected fields and invalid versions', () => {
  const name = '\u0b85\u0bb0\u0bc1\u0ba3\u0bcd';
  expect(plainToInstance(ProfilePatchDto, { name: '  ' + name + ' ', version: 1 }).name).toBe(name);
  expect(validate(ProfilePatchDto, { name, version: 1 })).toHaveLength(0);
  for (const body of [{ name, version: 0 }, { name, version: 1.5 }, { name, version: 1, role: 'owner' }, { name: ' '.repeat(5), version: 1 }]) {
    expect(validate(ProfilePatchDto, body).length).toBeGreaterThan(0);
  }
});

test('password change preserves spacing, validates length and rejects confirmation in the wire payload', () => {
  const input = { currentPassword: '  current  ', newPassword: '  synthetic replacement  ' };
  expect(plainToInstance(ChangePasswordDto, input)).toMatchObject(input);
  expect(validate(ChangePasswordDto, input)).toHaveLength(0);
  expect(validate(ChangePasswordDto, { ...input, newPassword: 'short' })).toHaveLength(1);
  expect(validate(ChangePasswordDto, { ...input, confirmation: input.newPassword })).toHaveLength(1);
});

test('activity has a strict cursor and an explicit safe projection', async () => {
  const id = new Types.ObjectId();
  expect(validate(ActivityQueryDto, { cursor: id.toHexString(), limit: '100' })).toHaveLength(0);
  expect(validate(ActivityQueryDto, { cursor: 'invalid', limit: '101' })).toHaveLength(2);
  expect(validate(ActivityQueryDto, { cursor: id.toHexString() + '\n', limit: '1\n' })).toHaveLength(2);
  expect(accountActivity(id, 'auth.password.change', new Date(0))).toEqual({
    id: id.toHexString(), action: 'auth.password.change', description: 'Password changed', occurredAt: new Date(0).toISOString(),
  });
  const account = new AccountService();
  await expect(account.activity({ userId: id.toHexString() }, 25)).rejects.toMatchObject({ status: 403 });
});

test('current-password failures use a separate account window from login', async () => {
  const failures = new LoginFailures({ rates: { changePasswordAccount: { limit: 1, ttl: 60000 }, loginAccount: { limit: 1, ttl: 60000 } } });
  const wrong = async () => { throw new UnauthorizedException(); };
  await expect(failures.check('owner', wrong, 'changePasswordAccount')).rejects.toMatchObject({ status: 401 });
  await expect(failures.check('owner', wrong, 'changePasswordAccount')).rejects.toMatchObject({ status: 429 });
  await expect(failures.check('owner', async () => true)).resolves.toBe(true);
});

test('password change reuses the link-free security notification', () => {
  const notice = passwordChangedEmail('owner@example.test', 'synthetic');
  expect(notice.text).toContain('existing sessions have been revoked');
  expect(notice.text).not.toMatch(/https?:\/\//);
  expect(notice.html).not.toContain('<a ');
});
