const { syntheticGstin } = require('../../test-support/gstin.cjs');
require('reflect-metadata');
const { plainToInstance } = require('class-transformer');
const { validateSync } = require('class-validator');
const { mongo } = require('mongoose');
const { SignupDto } = require('../dist/modules/auth/registration.dto');
const { normalizeEmail, isDuplicateEmail } = require('../dist/modules/auth/signup.service');
const { onboardingFields } = require('../dist/modules/auth/onboarding.service');
const { signupInput, completionInput } = require('./registration-fixture.cjs');

const validate = input => validateSync(plainToInstance(SignupDto, input), { whitelist: true, forbidNonWhitelisted: true });
test('signup trims names and original email but preserves the exact password', () => {
  const input = signupInput();
  const dto = plainToInstance(SignupDto, input);
  expect(validate(input)).toEqual([]);
  expect(dto.businessName).toBe(input.businessName.trim());
  expect(dto.ownerName).toBe(input.ownerName.trim());
  expect(dto.email).toBe(input.email.trim());
  expect(dto.password).toBe(input.password);
  expect(normalizeEmail(input.email)).toBe(input.email.trim().toLowerCase());
});
test.each([
  ['invalid email', { email: 'invalid' }], ['missing name', { ownerName: undefined }],
  ['short password', { password: '🧪'.repeat(11) }], ['long password', { password: '🧪'.repeat(129) }],
  ['missing terms', { termsAccepted: undefined }], ['false terms', { termsAccepted: false }],
  ['confirmation', { passwordConfirmation: 'rejected' }], ['status', { status: 'active' }],
  ['tenant scope', { tenantId: '0'.repeat(24) }], ['blank name', { businessName: '  ' }],
])('signup rejects %s', (_name, overrides) => expect(validate({ ...signupInput(), ...overrides })).not.toEqual([]));
test.each([12, 128])('signup accepts %i Unicode code points', length => {
  expect(validate({ ...signupInput(), password: '🧪'.repeat(length) })).toEqual([]);
});
test('only the unique normalized-email duplicate is classified as a duplicate registration', () => {
  const duplicate = keyPattern => new mongo.MongoServerError({ code: 11000, keyPattern });
  expect(isDuplicateEmail(duplicate({ emailNormalized: 1 }))).toBe(true);
  expect(isDuplicateEmail(duplicate({ tokenHash: 1 }))).toBe(false);
  expect(isDuplicateEmail(duplicate({ emailNormalized: 1, name: 1 }))).toBe(false);
});
test('onboarding accepts valid non-GST and regular GST formats', () => {
  expect(onboardingFields(completionInput()).settings).not.toHaveProperty('gstin');
  expect(onboardingFields({ ...completionInput(), registrationType: 'regular', gstin: syntheticGstin('33') }).settings.gstin === syntheticGstin('33')).toBe(true);
});
test.each([
  ['missing GSTIN', { registrationType: 'regular' }],
  ['bad GSTIN', { registrationType: 'regular', gstin: '33INVALID' }],
  ['GST state mismatch', { registrationType: 'regular', gstin: syntheticGstin('07') }],
  ['unexpected GSTIN', { gstin: syntheticGstin('33') }],
  ['unsupported composition', { registrationType: 'composition' }],
  ['address mismatch', { stateCode: '07' }],
  ['missing business PIN', { address: { ...completionInput().address, postalCode: undefined } }],
  ['missing outlet PIN', { outletAddress: { ...completionInput().outletAddress, postalCode: undefined } }],
  ['numeric PIN', { address: { ...completionInput().address, postalCode: 600001 } }],
  ['non-domestic outlet state', { outletAddress: { ...completionInput().outletAddress, stateCode: '97' } }],
  ['blank credit prefix', { creditSeries: '  ' }],
  ['invalid PIN', { address: { ...completionInput().address, postalCode: '01234' } }],
  ['missing address', { outletAddress: undefined }],
  ['unsupported template', { template: { templateId: 'custom', version: '1', paper: 'A4' } }],
  ['client tenant scope', { tenantId: '0'.repeat(24) }],
])('onboarding rejects %s', (_name, overrides) => {
  expect(() => onboardingFields({ ...completionInput(), ...overrides })).toThrow('Unprocessable Entity');
});
