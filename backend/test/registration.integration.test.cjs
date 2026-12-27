const { syntheticGstin } = require('../../test-support/gstin.cjs');
﻿require('reflect-metadata');
const { randomUUID } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { Test } = require('@nestjs/testing');
const { getConnectionToken, getModelToken } = require('@nestjs/mongoose');
const { Types, mongo } = require('mongoose');
const request = require('supertest');
const { parse } = require('yaml');
const { testEnv } = require('./config-fixture.cjs');
const { databaseReady } = require('./ready.cjs');
const { signupInput, completionInput } = require('./registration-fixture.cjs');
Object.assign(process.env, testEnv());
const { AppModule } = require('../dist/app.module');
const { configureApp } = require('../dist/main');
const { localMigration, approvedMigrationUri } = require('../dist/database/migrations/migrate');
const { SignupService, SIGNUP_ACK, normalizeEmail } = require('../dist/modules/auth/signup.service');
const { OnboardingService } = require('../dist/modules/auth/onboarding.service');
const { PasswordService, DeliveryEncryption, tokenHash } = require('../dist/modules/auth/security');
const { EmailOutbox, MailTransport } = require('../dist/modules/auth/mail');

const uri = approvedMigrationUri(process.env.MONGODB_URI, 'pointpal_test');
let app, db, signup, onboarding;
async function start() {
  const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const instance = module.createNestApplication({ logger: false });
  configureApp(instance);
  await instance.init();
  await databaseReady(instance);
  return instance;
}
beforeAll(async () => {
  const result = await localMigration('apply', uri, 'pointpal_test');
  expect(result.blockers).toEqual([]);
  app = await start();
  db = app.get(getConnectionToken()).db;
  signup = app.get(SignupService);
  onboarding = app.get(OnboardingService);
});
afterEach(() => jest.restoreAllMocks());
afterAll(async () => { await app?.close(); });

const collection = name => db.collection(name);
const userFor = input => collection('users').findOne({ emailNormalized: normalizeEmail(input.email) });
async function records(input) {
  const user = await userFor(input);
  const tenant = await collection('tenants').findOne({ ownerId: user._id });
  const scope = { tenantId: tenant._id };
  return {
    user, tenant,
    membership: await collection('memberships').findOne(scope),
    outlet: await collection('outlets').findOne(scope),
    settings: await collection('settings').findOne(scope),
    token: await collection('authTokens').findOne({ userId: user._id }),
    job: await collection('outbox').findOne(scope),
    audit: await collection('auditLogs').findOne({ ...scope, action: 'auth.signup' }),
  };
}
const { SessionService } = require('../dist/modules/auth/session.service');
const { authenticatedContext } = require('../dist/common/authorization-policy');
async function verifiedOwner() {
  const input = signupInput();
  await signup.signup(input, randomUUID());
  const data = await records(input);
  await collection('users').updateOne({ _id: data.user._id }, { $set: { status: 'active', verifiedAt: new Date() } });
  await collection('tenants').updateOne({ _id: data.tenant._id }, { $set: { status: 'active' } });
  const sessions = app.get(SessionService);
  const login = await sessions.login(input.email, input.password, randomUUID());
  return { input, actor: authenticatedContext(await sessions.validateAccess(login.body.accessToken), randomUUID()) };
}
async function assertAbsent(staged) {
  expect(await userFor(staged.input)).toBeNull();
  expect(await collection('tenants').countDocuments({ _id: staged.tenantId })).toBe(0);
  for (const name of ['memberships', 'outlets', 'settings', 'outbox', 'auditLogs']) {
    expect(await collection(name).countDocuments({ tenantId: staged.tenantId })).toBe(0);
  }
  expect(await collection('authTokens').countDocuments({ userId: staged.userId })).toBe(0);
}

test('HTTP signup matches Ack contract and provisions eight records with no email delivery', async () => {
  const spec = parse(readFileSync(resolve(__dirname, '../../docs/openapi.yaml'), 'utf8'), { maxAliasCount: -1 });
  const schema = spec.components.schemas.Ack;
  const http = request(app.getHttpServer());
  const input = signupInput();
  const hash = jest.spyOn(app.get(PasswordService), 'hash');
  const mail = jest.spyOn(app.get(MailTransport), 'send');
  const now = Date.now();
  const response = await http.post('/api/v1/auth/signup').set('Origin', process.env.TRUSTED_BROWSER_ORIGIN)
    .send(input).expect(200).expect('Cache-Control', 'no-store');
  expect(response.body).toEqual(SIGNUP_ACK);
  expect(Object.keys(response.body)).toEqual(schema.required);
  expect(typeof response.body.message).toBe(schema.properties.message.type);
  expect(response.headers['set-cookie']).toBeUndefined();
  expect(hash).toHaveBeenCalledWith(input.password);
  expect(mail).not.toHaveBeenCalled();

  const data = await records(input);
  expect(Object.values(data).every(Boolean)).toBe(true);
  expect(data.user).toMatchObject({ email: input.email.trim(), emailNormalized: normalizeEmail(input.email),
    name: input.ownerName.trim(), status: 'pending', authVersion: 1, version: 1 });
  expect(data.user.passwordHash).toMatch(/^\$argon2id\$/);
  await expect(app.get(PasswordService).verify(data.user.passwordHash, input.password)).resolves.toBe(true);
  expect(data.user.verifiedAt).toBeUndefined();
  expect(data.tenant).toMatchObject({ ownerId: data.user._id, status: 'pending', onboardingStatus: 'incomplete' });
  expect(data.membership).toMatchObject({ userId: data.user._id, role: 'owner', status: 'active' });
  expect(data.outlet).toMatchObject({ name: 'Main Outlet', timezone: 'Asia/Kolkata', active: true });
  expect(data.outlet.address).toBeUndefined();
  expect(data.settings).toMatchObject({ legalName: input.businessName.trim(), invoiceSeries: 'INV', creditSeries: 'CN',
    currency: 'INR', timezone: 'Asia/Kolkata', template: { templateId: 'standard-a4', version: '1', paper: 'A4' } });
  for (const key of ['address', 'stateCode', 'gstin', 'registrationType']) expect(data.settings[key]).toBeUndefined();
  for (const record of [data.membership, data.outlet, data.settings, data.job, data.audit]) expect(record.tenantId).toEqual(data.tenant._id);

  expect(data.token).toMatchObject({ userId: data.user._id, purpose: 'verify' });
  expect(data.token.expiresAt.getTime() - now).toBeGreaterThanOrEqual(86400000);
  expect(data.token.expiresAt.getTime() - now).toBeLessThan(86410000);
  const raw = app.get(DeliveryEncryption).decrypt(data.job.deliverySecret, String(data.job._id));
  expect(Buffer.from(raw, 'base64url')).toHaveLength(32);
  expect(data.token.tokenHash).toBe(tokenHash(raw));
  expect(data.job).toMatchObject({ status: 'pending', eventType: 'auth.verify', aggregateId: data.user._id,
    deliverySecretExpiresAt: data.token.expiresAt, payload: { recipient: input.email.trim() } });
  expect(JSON.stringify(data)).not.toContain(raw);
  expect(data.audit).toMatchObject({ actorId: data.user._id, correlationId: response.headers['x-correlation-id'], after: { termsAccepted: true } });
  expect(Object.keys(data.audit.after)).toEqual(['termsAccepted']);
  for (const name of ['stockBalances', 'invoices', 'customers', 'purchases']) {
    expect(await collection(name).countDocuments({ tenantId: data.tenant._id })).toBe(0);
  }
});

test('concurrent duplicate HTTP signup gives the same acknowledgement and persists one registration', async () => {
  const input = signupInput();
  const http = request(app.getHttpServer());
  const responses = await Promise.all([
    http.post('/api/v1/auth/signup').send(input),
    http.post('/api/v1/auth/signup').send({ ...input, email: input.email.trim().toUpperCase(), password: 'another synthetic password' }),
  ]);
  for (const response of responses) {
    expect(response.status).toBe(200);
    expect(response.body).toEqual(SIGNUP_ACK);
  }
  const { user, tenant } = await records(input);
  expect(await collection('users').countDocuments({ emailNormalized: normalizeEmail(input.email) })).toBe(1);
  expect(await collection('tenants').countDocuments({ ownerId: user._id })).toBe(1);
  expect(await collection('outbox').countDocuments({ tenantId: tenant._id })).toBe(1);
  expect(await collection('authTokens').countDocuments({ userId: user._id })).toBe(1);
  const initial = await records(input);
  await expect(signup.signup({ ...input, password: 'must not replace prior password' }, randomUUID())).resolves.toEqual(SIGNUP_ACK);
  expect(await records(input)).toEqual(initial);
});

test('HTTP rejects noncontract properties and hostile browser origins', async () => {
  const input = signupInput();
  const http = request(app.getHttpServer());
  await http.post('/api/v1/auth/signup').send({ ...input, tenantId: String(new Types.ObjectId()) }).expect(400).expect('Cache-Control', 'no-store');
  await http.post('/api/v1/auth/signup').set('Origin', 'https://foreign.example.test').send(input).expect(403);
  expect(await userFor(input)).toBeNull();
});

test('signup limits the socket IP even when forwarding headers vary', async () => {
  const alternate = await start();
  try {
    const http = request(alternate.getHttpServer());
    const input = signupInput();
    for (let i = 0; i < 5; i++) {
      await http.post('/api/v1/auth/signup').set('X-Forwarded-For', `203.0.113.${i + 1}`).send({ ...input, termsAccepted: false }).expect(400);
    }
    await http.post('/api/v1/auth/signup').set('X-Forwarded-For', '203.0.113.254').send(input).expect(429).expect('Cache-Control', 'no-store');
    expect(await userFor(input)).toBeNull();
  } finally { await alternate.close(); }
});

test.each(['settings', 'auditLogs'])('failure writing %s rolls back all signup records', async name => {
  const input = signupInput();
  const model = app.get(getModelToken(name));
  let staged;
  const original = model.prototype.save;
  jest.spyOn(model.prototype, 'save').mockImplementation(async function (options) {
    if (!this.tenantId) return original.call(this, options);
    const tenant = await collection('tenants').findOne({ _id: this.tenantId }, { session: options.session });
    staged = { tenantId: this.tenantId, userId: tenant.ownerId, input };
    throw new Error('forced signup rollback');
  });
  await expect(signup.signup(input, randomUUID())).rejects.toThrow('forced signup rollback');
  await assertAbsent(staged);
});

test('driver retry aborts the first attempt and creates a single logical registration', async () => {
  const input = signupInput();
  const audit = app.get(getModelToken('auditLogs'));
  const original = audit.prototype.save;
  const attempts = [];
  jest.spyOn(audit.prototype, 'save').mockImplementation(function (options) {
    attempts.push(String(this.tenantId));
    if (attempts.length === 1) {
      const error = new mongo.MongoServerError({ message: 'synthetic transient failure', code: 112 });
      error.addErrorLabel('TransientTransactionError');
      throw error;
    }
    return original.call(this, options);
  });
  await expect(signup.signup(input, randomUUID())).resolves.toEqual(SIGNUP_ACK);
  expect(attempts).toHaveLength(2);
  expect(new Set(attempts).size).toBe(1);
  const { tenant, user } = await records(input);
  for (const name of ['memberships', 'outlets', 'settings', 'outbox', 'auditLogs']) {
    expect(await collection(name).countDocuments({ tenantId: tenant._id })).toBe(1);
  }
  expect(await collection('authTokens').countDocuments({ userId: user._id })).toBe(1);
});

test('invalid or stale completion leaves settings, outlet and tenant unchanged', async () => {
  const { actor, input } = await verifiedOwner();
  const before = await records(input);
  await expect(onboarding.complete(actor, { ...completionInput(), registrationType: 'regular' }, randomUUID())).rejects.toMatchObject({ status: 422 });
  await expect(onboarding.complete(actor, completionInput(0), randomUUID())).rejects.toMatchObject({ status: 409 });
  expect(await records(input)).toEqual(before);
});

test('completion atomically writes valid records and increments scoped versions once under concurrency', async () => {
  const { actor } = await verifiedOwner();
  await expect(onboarding.status(actor)).resolves.toMatchObject({ onboardingStatus: 'incomplete', version: 1 });
  const results = await Promise.allSettled([onboarding.complete(actor, completionInput(), randomUUID()), onboarding.complete(actor, completionInput(), randomUUID())]);
  expect(results.filter(result => result.status === 'fulfilled').map(result => result.value)).toEqual([{ onboardingStatus: 'complete', version: 2 }]);
  expect(results.find(result => result.status === 'rejected').reason).toMatchObject({ status: 409 });
  const tenantId = new Types.ObjectId(actor.tenantId);
  expect(await collection('settings').findOne({ tenantId })).toMatchObject({ version: 2, registrationType: 'unregistered', phone: completionInput().phone });
  expect(await collection('outlets').findOne({ tenantId })).toMatchObject({ version: 2, address: completionInput().outletAddress });
  expect(await collection('auditLogs').countDocuments({ tenantId, action: 'auth.onboarding.complete' })).toBe(1);
});

test('late audit failure rolls back onboarding writes', async () => {
  const { actor, input } = await verifiedOwner();
  const before = await records(input);
  const audit = app.get(getModelToken('auditLogs'));
  jest.spyOn(audit.prototype, 'save').mockRejectedValue(new Error('forced completion failure'));
  await expect(onboarding.complete(actor, completionInput(), randomUUID())).rejects.toThrow('forced completion failure');
  expect(await records(input)).toEqual(before);
});

test('tenant substitution and ordinary HTTP onboarding calls are denied', async () => {
  const { actor } = await verifiedOwner();
  const other = await verifiedOwner();
  const pending = signupInput();
  await signup.signup(pending, randomUUID());
  const pendingRecords = await records(pending);
  await expect(onboarding.status({ userId: String(pendingRecords.user._id), tenantId: String(pendingRecords.tenant._id) })).rejects.toMatchObject({ status: 403 });
  await expect(onboarding.status({ ...actor, tenantId: other.actor.tenantId })).rejects.toMatchObject({ status: 403 });
  await expect(onboarding.complete({ ...actor, outletId: other.actor.outletId }, completionInput(), randomUUID())).rejects.toMatchObject({ status: 403 });
  const http = request(app.getHttpServer());
  await http.get('/api/v1/auth/onboarding').expect(401);
  await http.post('/api/v1/auth/onboarding/complete').send(completionInput()).expect(401);
  for (const name of ['change-password']) {
    await http.post('/api/v1/auth/' + name).expect(401);
  }
});

test('migration 005 retries safely and checks supplied PINs without requiring incomplete addresses', async () => {
  const { input } = await verifiedOwner();
  const data = await records(input);
  const scope = { _id: data.outlet._id, tenantId: data.tenant._id };
  const address = { ...completionInput().outletAddress };
  delete address.postalCode;
  await collection('outlets').updateOne(scope, { $set: { address } });
  await expect(collection('outlets').updateOne(scope, { $set: { 'address.postalCode': '012345' } })).rejects.toMatchObject({ code: 121 });
  const dryRun = await localMigration('dry-run', uri, 'pointpal_test');
  expect(dryRun.onboardingPin).toMatchObject({ applied: true, blockers: [] });
  await collection('tenants').updateOne({ _id: data.tenant._id }, { $set: { onboardingStatus: 'complete' } });
  try {
    const legacy = await localMigration('dry-run', uri, 'pointpal_test');
    expect(legacy.onboardingPin).toMatchObject({ completedMissingBusinessPin: 1, completedMissingOutletPin: 1 });
    expect(legacy.onboardingPin.blockers).toHaveLength(1);
  } finally {
    await collection('tenants').updateOne({ _id: data.tenant._id }, { $set: { onboardingStatus: 'incomplete' } });
  }
  const retry = await localMigration('apply', uri, 'pointpal_test');
  expect(retry.onboardingPin).toMatchObject({ applied: true, blockers: [] });
}, 30000);

test('GST completion persists both PINs and the selected settings without changing the other tenant', async () => {
  const { actor, input } = await verifiedOwner();
  const other = await verifiedOwner();
  const untouched = await records(other.input);
  const draft = { ...completionInput(), registrationType: 'regular', gstin: syntheticGstin('33'), invoiceSeries: 'SALE', creditSeries: 'CR' };
  await expect(onboarding.complete(actor, draft)).resolves.toEqual({ onboardingStatus: 'complete', version: 2 });
  await expect(onboarding.status(actor)).resolves.toEqual({ onboardingStatus: 'complete', version: 2 });
  const saved = await records(input);
  const { gstin, ...settings } = saved.settings;
  expect(gstin === draft.gstin).toBe(true);
  expect(settings).toMatchObject({
    registrationType: 'regular', invoiceSeries: 'SALE', creditSeries: 'CR', address: draft.address,
  });
  expect(saved.outlet).toMatchObject({ address: draft.outletAddress, name: 'Main Outlet' });
  expect(await records(other.input)).toEqual(untouched);
});
