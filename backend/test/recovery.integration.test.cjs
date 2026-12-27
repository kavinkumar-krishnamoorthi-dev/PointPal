require('reflect-metadata');
const { randomUUID } = require('node:crypto');
const { Test } = require('@nestjs/testing');
const { getConnectionToken, getModelToken } = require('@nestjs/mongoose');
const { Types } = require('mongoose');
const request = require('supertest');
const { testEnv, testConfig } = require('./config-fixture.cjs');
const { databaseReady } = require('./ready.cjs');
const { signupInput } = require('./registration-fixture.cjs');
const name = 'pointpal_test_recovery';
const env = testEnv();
Object.assign(process.env, env, { EMAIL_WORKER_BATCH_SIZE: '1', MONGODB_URI: env.MONGODB_URI.replace('/pointpal_test?', '/' + name + '?') });
const { AppModule } = require('../dist/app.module');
const { configureApp } = require('../dist/main');
const { pointpalConfig } = require('../dist/config/provider');
const { approvedMigrationUri, localMigration } = require('../dist/database/migrations/migrate');
const { SignupService, normalizeEmail } = require('../dist/modules/auth/signup.service');
const { VerificationService } = require('../dist/modules/auth/verification.service');
const { AuthEmailWorker } = require('../dist/modules/auth/auth-email-worker');
const { RecoveryService, FORGOT_ACK, RESET_ACK } = require('../dist/modules/auth/recovery.service');
const { SessionService } = require('../dist/modules/auth/session.service');
const { SessionIdentity } = require('../dist/modules/auth/session-identity');
const { AccessTokenService, DeliveryEncryption, PasswordService, opaqueToken, tokenHash } = require('../dist/modules/auth/security');
const { MailTransport } = require('../dist/modules/auth/mail');
let app, db, worker, recovery, sessions;
const uri = approvedMigrationUri(process.env.MONGODB_URI, name);
const c = collection => db.collection(collection);
const authHeaders = { Origin: env.TRUSTED_BROWSER_ORIGIN, 'X-PointPal-CSRF': '1' };
const changedPassword = '  new synthetic password preserved  ';

async function start(config) {
  const builder = Test.createTestingModule({ imports: [AppModule] });
  if (config) builder.overrideProvider(pointpalConfig.KEY).useValue(config);
  const instance = (await builder.compile()).createNestApplication({ logger: false });
  configureApp(instance);
  await instance.init();
  await databaseReady(instance);
  return instance;
}
beforeAll(async () => {
  const dry = await localMigration('dry-run', uri, name);
  expect(dry.blockers).toEqual([]);
  const applied = await localMigration('apply', uri, name);
  expect(applied.recovery.applied).toBe(true);
  expect(applied.blockers).toEqual([]);
  app = await start();
  db = app.get(getConnectionToken()).db;
  if (db.databaseName !== name) throw new Error('Expected guarded recovery database');
  recovery = app.get(RecoveryService);
  sessions = app.get(SessionService);
  worker = app.get(AuthEmailWorker);
});
afterEach(() => jest.restoreAllMocks());
afterAll(async () => { await app?.close(); });

const http = (path, instance = app) => request(instance.getHttpServer()).post('/api/v1/auth/' + path);
const authed = (path, instance = app) => http(path, instance).set(authHeaders);
const login = (account, password = account.input.password) => authed('login').send({ email: account.input.email, password });
function cookie(response) {
  const value = response.headers['set-cookie']?.[0];
  if (!value) throw new Error('Expected refresh cookie');
  return value.split(';')[0];
}
const tokenFor = raw => c('authTokens').findOne({ tokenHash: tokenHash(raw) });
const userFor = account => c('users').findOne({ _id: account.user._id });
const tenantFor = account => c('tenants').findOne({ _id: account.tenant._id });
const jobs = (account, eventType) => c('outbox').find({ aggregateId: account.user._id, eventType }).toArray();
const emit = (account, action) => c('auditLogs').countDocuments({ targetId: account.user._id, action });
const rawFor = job => app.get(DeliveryEncryption).decrypt(job.deliverySecret, String(job._id));
const requestReset = account => recovery.requestReset(account.input.email, randomUUID());
const reset = async (raw, password = changedPassword) => (await recovery.reset(raw, password, randomUUID())).body;
const makeDue = job => c('outbox').updateOne({ _id: job._id }, { $set: { nextAttemptAt: new Date(0) } });

async function register(edge = false) {
  const input = signupInput();
  if (edge) await http('signup').send(input).expect(200);
  else await app.get(SignupService).signup(input, randomUUID());
  const user = await c('users').findOne({ emailNormalized: normalizeEmail(input.email) });
  const tenant = await c('tenants').findOne({ ownerId: user._id });
  const original = await c('outbox').findOne({ aggregateId: user._id, eventType: 'auth.verify' });
  return { input, user, tenant, original };
}
async function verified() {
  const account = await register();
  await app.get(VerificationService).verify(rawFor(account.original), randomUUID());
  return account;
}
async function issue(account) {
  await requestReset(account);
  const job = await c('outbox').findOne({ aggregateId: account.user._id, eventType: 'auth.reset', status: 'pending' });
  if (!job) throw new Error('Expected reset job');
  return { job, raw: rawFor(job) };
}
async function messageFor(account, subject) {
  const inbox = await fetch('http://127.0.0.1:8025/api/v1/messages', { signal: AbortSignal.timeout(3000) });
  const data = await inbox.json();
  const summary = data.messages.find(item => item.Subject === subject && item.To.some(to => to.Address.toLowerCase() === normalizeEmail(account.input.email)));
  if (!summary) throw new Error('Expected synthetic Mailpit message');
  const response = await fetch('http://127.0.0.1:8025/api/v1/message/' + encodeURIComponent(summary.ID), { signal: AbortSignal.timeout(3000) });
  if (!response.ok) throw new Error('Mailpit message unavailable');
  return response.json();
}
function extract(message, path) {
  const urlText = message.Text.match(/https?:\/\/[^\s]+#[^\s]+/);
  if (!urlText) throw new Error('Expected fragment-based link');
  const url = new URL(urlText[0]);
  expect(url.origin === env.PUBLIC_FRONTEND_URL && url.pathname === path && url.search === '' && !!message.HTML).toBe(true);
  return new URLSearchParams(url.hash.slice(1)).get('token');
}

test('migration 004 stays idempotent and preserves token uniqueness and TTL indexes', async () => {
  const state = await localMigration('apply', uri, name);
  expect(state.applied && state.verification.applied && state.sessions.applied && state.recovery.applied).toBe(true);
  expect(state.blockers).toEqual([]);
  const indexes = await c('authTokens').indexes();
  expect(indexes.some(i => i.unique && i.key.tokenHash === 1)).toBe(true);
  expect(indexes.some(i => i.expireAfterSeconds === 0 && i.key.expiresAt === 1)).toBe(true);
});

test('native Mailpit performs verification, recovery, two-family revocation and confirmation end to end', async () => {
  const account = await register(true);
  await makeDue(account.original);
  await worker.runOnce();
  const verify = extract(await messageFor(account, 'Verify your PointPal email address'), '/verify-email');
  await http('verify-email').send({ token: verify }).expect(200);

  const [first, second] = [await login(account).expect(200), await login(account).expect(200)];
  const read = app.get(AccessTokenService);
  expect(read.verify(first.body.accessToken).session === read.verify(second.body.accessToken).session).toBe(false);
  const started = Date.now();
  await http('forgot-password').send({ email: account.input.email }).expect(200, FORGOT_ACK).expect('Cache-Control', 'no-store');
  const job = (await jobs(account, 'auth.reset'))[0];
  const raw = rawFor(job);
  const record = await tokenFor(raw);
  expect(record).toMatchObject({ purpose: 'reset', authVersion: 1, userId: account.user._id });
  expect(record.expiresAt.getTime() - started).toBeGreaterThanOrEqual(900000);
  expect(record.expiresAt.getTime() - started).toBeLessThan(910000);
  expect(JSON.stringify({ record, job }).includes(raw)).toBe(false);
  await makeDue(job);
  await worker.runOnce();
  const delivered = extract(await messageFor(account, 'Reset your PointPal password'), '/reset-password');
  expect(tokenHash(delivered) === record.tokenHash).toBe(true);
  await http('reset-password').send({ token: delivered, newPassword: 'short' }).expect(400);
  expect((await tokenFor(raw)).consumedAt).toBeUndefined();

  const resetResponse = await http('reset-password').set('Cookie', cookie(first))
    .send({ token: delivered, newPassword: changedPassword }).expect(200, RESET_ACK).expect('Cache-Control', 'no-store');
  const clear = resetResponse.headers['set-cookie']?.[0];
  expect(clear?.startsWith('pointpal_refresh=;') && clear.includes('Path=/api/v1/auth') && clear.includes('HttpOnly')).toBe(true);
  expect(resetResponse.body.accessToken).toBeUndefined();
  await login(account).expect(401);
  await login(account, changedPassword).expect(200);
  for (const previous of [first, second]) {
    await authed('refresh').set('Cookie', cookie(previous)).expect(401);
    await expect(sessions.validateAccess(previous.body.accessToken)).rejects.toMatchObject({ status: 401 });
  }
  await http('reset-password').send({ token: delivered, newPassword: changedPassword }).expect(400);
  const user = await userFor(account);
  expect(user.authVersion).toBe(2);
  expect(user.passwordChangedAt).toBeInstanceOf(Date);
  expect((await tokenFor(raw)).consumedAt).toBeInstanceOf(Date);
  expect(await tenantFor(account)).toMatchObject({ ownerId: account.user._id, status: 'active', onboardingStatus: 'incomplete' });
  const [confirmation] = await jobs(account, 'auth.reset.confirmed');
  expect(confirmation.deliverySecret).toBeUndefined();
  await makeDue(confirmation);
  await worker.runOnce();
  const notice = await messageFor(account, 'Your PointPal password has been changed');
  expect(notice.Text.includes('sessions have been revoked') && !notice.Text.includes('https://') && !!notice.HTML).toBe(true);
  expect(await emit(account, 'auth.password.reset')).toBe(1);
});

test('unknown, pending, disabled and suspended accounts receive the same acknowledgement', async () => {
  const pending = await register();
  const disabled = await verified();
  const suspended = await verified();
  const inactive = await verified();
  await c('users').updateOne({ _id: disabled.user._id }, { $set: { status: 'disabled' } });
  await c('tenants').updateOne({ _id: suspended.tenant._id }, { $set: { status: 'suspended' } });
  await c('memberships').updateOne({ tenantId: inactive.tenant._id }, { $set: { status: 'disabled' } });
  const before = await c('authTokens').countDocuments({ purpose: 'reset' });
  for (const email of [pending.input.email, disabled.input.email, suspended.input.email, inactive.input.email, `missing-${randomUUID()}@example.test`]) {
    await http('forgot-password').send({ email }).expect(200, FORGOT_ACK).expect('Cache-Control', 'no-store');
  }
  expect(await c('authTokens').countDocuments({ purpose: 'reset' })).toBe(before);
});

test('concurrent requests create one replacement and remove obsolete secrets without affecting verification records', async () => {
  const account = await verified();
  const initial = await issue(account);
  const originalVerify = await c('authTokens').findOne({ userId: account.user._id, purpose: 'verify' });
  await c('users').updateOne({ _id: account.user._id }, { $set: { passwordRecoveryRequestedAt: new Date(0) } });
  await Promise.all([requestReset(account), requestReset(account), requestReset(account)]);
  expect(await emit(account, 'auth.password.recovery.request')).toBe(2);
  expect(await c('authTokens').countDocuments({ userId: account.user._id, purpose: 'reset', invalidatedAt: { $exists: false } })).toBe(1);
  expect((await tokenFor(initial.raw)).invalidatedAt).toBeInstanceOf(Date);
  const obsolete = await c('outbox').findOne({ _id: initial.job._id });
  expect(obsolete.status).toBe('failed');
  expect(obsolete.deliverySecret).toBeUndefined();
  expect(await c('authTokens').findOne({ _id: originalVerify._id })).toEqual(originalVerify);
  await expect(reset(initial.raw)).rejects.toMatchObject({ status: 400 });
  const job = await c('outbox').findOne({ eventType: 'auth.reset', aggregateId: account.user._id, status: 'pending' });
  await makeDue(job);
  await worker.runOnce();
  const replacement = extract(await messageFor(account, 'Reset your PointPal password'), '/reset-password');
  expect(tokenHash(replacement) === tokenHash(rawFor(job))).toBe(true);
  await expect(reset(replacement)).resolves.toEqual(RESET_ACK);
});

test('reset lookup outage logs only safe diagnostics and leaves the issued link usable', async () => {
  const account = await verified();
  const { raw } = await issue(account);
  const { mongo } = require('mongoose');
  const failure = new mongo.MongoNetworkError('private driver detail');
  failure.addErrorLabel('private label');
  failure.addErrorLabel('TransientTransactionError');
  const log = jest.spyOn(require('@nestjs/common').Logger.prototype, 'error').mockImplementation(() => {});
  jest.spyOn(app.get(getModelToken('authTokens')), 'findOne').mockImplementationOnce(() => { throw failure; });
  const response = await http('reset-password?ignored=private').send({ token: raw, newPassword: changedPassword })
    .expect(503).expect('Cache-Control', 'no-store');
  const correlationId = response.headers['x-correlation-id'];
  expect(correlationId).toBeTruthy();
  expect(response.body).toEqual({ code: 'DATABASE_NOT_READY', message: 'Database unavailable', correlationId });
  expect(log).toHaveBeenCalledTimes(1);
  const [line] = log.mock.calls[0];
  expect(JSON.parse(line)).toEqual({
    ...response.body, status: 503, method: 'POST', route: '/api/v1/auth/reset-password',
    exceptionType: 'MongoNetworkError', transaction: 'not-applicable', unavailable: true, databaseAvailable: true,
    category: 'network', labels: ['TransientTransactionError'], durationMs: expect.any(Number),
  });
  expect(await jobs(account, 'auth.reset.confirmed')).toHaveLength(0);
  await http('reset-password').send({ token: raw, newPassword: changedPassword }).expect(200, RESET_ACK);
  await login(account, changedPassword).expect(200);
});

test('replacement rollback preserves the prior eligible token and outbox envelope', async () => {
  const account = await verified();
  const first = await issue(account);
  await c('users').updateOne({ _id: account.user._id }, { $set: { passwordRecoveryRequestedAt: new Date(0) } });
  const audit = app.get(getModelToken('auditLogs'));
  jest.spyOn(audit.prototype, 'save').mockRejectedValue(new Error('synthetic audit failure'));
  await expect(requestReset(account)).rejects.toThrow('synthetic audit failure');
  expect((await tokenFor(first.raw)).invalidatedAt).toBeUndefined();
  expect((await jobs(account, 'auth.reset')).length).toBe(1);
  expect(!!(await c('outbox').findOne({ _id: first.job._id })).deliverySecret).toBe(true);
});

test('expired, incorrect-purpose, consumed and stale binding tokens fail before password hashing', async () => {
  const account = await verified();
  const hash = jest.spyOn(app.get(PasswordService), 'hash');
  for (const fields of [
    { purpose: 'verify' }, { expiresAt: new Date(Date.now() - 1) }, { consumedAt: new Date() }, { authVersion: 0 },
  ]) {
    const candidate = opaqueToken(900);
    await c('authTokens').insertOne({
      userId: account.user._id, purpose: 'reset', tokenHash: candidate.hash, expiresAt: candidate.expiresAt,
      authVersion: 1, version: 1, createdAt: new Date(), updatedAt: new Date(), ...fields,
    });
    await expect(reset(candidate.token)).rejects.toMatchObject({ status: 400 });
  }
  expect(hash).not.toHaveBeenCalled();
});

test('late reset failure rolls back the password, token, families, notification and audit', async () => {
  const account = await verified();
  const token = await issue(account);
  const loginResponse = await login(account).expect(200);
  const audit = app.get(getModelToken('auditLogs'));
  const previous = await userFor(account);
  const previousAudit = await emit(account, 'auth.password.reset');
  jest.spyOn(audit.prototype, 'save').mockRejectedValueOnce(new Error('synthetic final write failure'));
  await expect(reset(token.raw)).rejects.toThrow('synthetic final write failure');
  expect((await userFor(account)).passwordHash === previous.passwordHash).toBe(true);
  expect((await userFor(account)).authVersion).toBe(1);
  expect((await tokenFor(token.raw)).consumedAt).toBeUndefined();
  expect(await jobs(account, 'auth.reset.confirmed')).toHaveLength(0);
  expect(await emit(account, 'auth.password.reset')).toBe(previousAudit);
  await expect(sessions.validateAccess(loginResponse.body.accessToken)).resolves.toBeTruthy();
});

test('concurrent reset changes credentials once and leaves another user session untouched', async () => {
  const account = await verified();
  const unrelated = await login(await verified()).expect(200);
  const { raw } = await issue(account);
  const results = await Promise.allSettled([reset(raw), reset(raw)]);
  expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1);
  expect(results.find(result => result.status === 'rejected').reason).toMatchObject({ status: 400 });
  expect((await userFor(account)).authVersion).toBe(2);
  expect(await emit(account, 'auth.password.reset')).toBe(1);
  expect(await jobs(account, 'auth.reset.confirmed')).toHaveLength(1);
  await authed('refresh').set('Cookie', cookie(unrelated)).expect(200);
});

test.each(['login', 'refresh', 'rehash'])('reset defeats a concurrent old-credential %s at the issuance fence', async kind => {
  const account = await verified();
  const token = await issue(account);
  const existing = await login(account).expect(200);
  if (kind === 'rehash') {
    const argon = require('argon2');
    const outdated = await argon.hash(account.input.password, { type: argon.argon2id, memoryCost: 19456, timeCost: 3, parallelism: 1 });
    await c('users').updateOne({ _id: account.user._id }, { $set: { passwordHash: outdated } });
  }
  const identity = app.get(SessionIdentity);
  const original = identity.lockForIssuance;
  let enter, release;
  const entered = new Promise(resolve => { enter = resolve; });
  const resumed = new Promise(resolve => { release = resolve; });
  jest.spyOn(identity, 'lockForIssuance').mockImplementationOnce(async function (...args) {
    enter();
    await resumed;
    return original.apply(this, args);
  });
  const pending = (kind === 'refresh' ? authed('refresh').set('Cookie', cookie(existing)) : login(account)).then(value => value);
  try {
    await Promise.race([entered, pending.then(() => { throw new Error('Expected paused issuance'); })]);
    await reset(token.raw);
  } finally { release(); }
  expect((await pending).status).toBe(401);
  expect((await userFor(account)).authVersion).toBe(2);
  expect(await c('refreshSessions').countDocuments({ userId: account.user._id, revokedAt: { $exists: false } })).toBe(0);
  await login(account, changedPassword).expect(200);
});

test('concurrent account disablement prevents reset after the password was hashed', async () => {
  const account = await verified();
  const token = await issue(account);
  const passwords = app.get(PasswordService);
  const actual = passwords.hash;
  let enter, release;
  const entered = new Promise(resolve => { enter = resolve; });
  const resumed = new Promise(resolve => { release = resolve; });
  jest.spyOn(passwords, 'hash').mockImplementationOnce(async function (password) {
    const result = await actual.call(this, password);
    enter();
    await resumed;
    return result;
  });
  const pending = reset(token.raw);
  const rejected = expect(pending).rejects.toMatchObject({ status: 400 });
  try {
    await Promise.race([entered, pending.then(() => { throw new Error('Expected paused reset'); })]);
    await c('users').updateOne({ _id: account.user._id }, { $set: { status: 'disabled' } });
  } finally { release(); }
  await rejected;
  expect((await tokenFor(token.raw)).consumedAt).toBeUndefined();
  expect(await jobs(account, 'auth.reset.confirmed')).toHaveLength(0);
});

test('worker suppresses stale reset mail and confirmation transport failure leaves the reset committed', async () => {
  const account = await verified();
  const initial = await issue(account);
  await c('users').updateOne({ _id: account.user._id }, { $inc: { authVersion: 1 } });
  const smtp = app.get(MailTransport);
  const send = jest.spyOn(smtp, 'send').mockRejectedValue({ responseCode: 550 });
  await makeDue(initial.job);
  await worker.runOnce();
  expect(send).not.toHaveBeenCalled();
  expect((await c('outbox').findOne({ _id: initial.job._id })).deliverySecret).toBeUndefined();
  await c('users').updateOne({ _id: account.user._id }, { $set: { passwordRecoveryRequestedAt: new Date(0) } });
  const latest = await issue(account);
  await reset(latest.raw);
  const [notice] = await jobs(account, 'auth.reset.confirmed');
  await makeDue(notice);
  await worker.runOnce();
  expect((await c('outbox').findOne({ _id: notice._id })).status).toBe('failed');
  expect((await userFor(account)).authVersion).toBe(3);
});

test('recovery rate limits use normalized addresses and real connection IP and reject foreign Origin', async () => {
  const options = testConfig();
  options.mongoUri = uri;
  options.rates.forgotIp.limit = 4;
  options.rates.resetIp.limit = 2;
  const instance = await start(options);
  try {
    const email = `unknown-${randomUUID()}@example.test`;
    for (let index = 0; index < 3; index++) {
      await http('forgot-password', instance).send({ email: email.toUpperCase() }).expect(200, FORGOT_ACK);
    }
    await http('forgot-password', instance).send({ email }).expect(429);
    await http('forgot-password', instance).set('X-Forwarded-For', '203.0.113.10').send({ email: 'other@example.test' }).expect(429);
    for (let index = 0; index < 2; index++) await http('reset-password', instance).send({ token: 'bad' }).expect(400);
    await http('reset-password', instance).set('X-Forwarded-For', '203.0.113.11').send({ token: 'bad' }).expect(429);
    await http('forgot-password', instance).set('Origin', 'https://foreign.example.test').send({ email }).expect(403);
    await request(instance.getHttpServer()).get('/api/v1/auth/reset-password').expect(404);
  } finally { await instance.close(); }
});

test('a committed token replacement defeats a concurrent reset that passed preliminary validation', async () => {
  const account = await verified();
  const original = await issue(account);
  const passwords = app.get(PasswordService);
  const hash = passwords.hash;
  let enter, release;
  const entered = new Promise(resolve => { enter = resolve; });
  const resumed = new Promise(resolve => { release = resolve; });
  jest.spyOn(passwords, 'hash').mockImplementationOnce(async function (password) {
    const result = await hash.call(this, password);
    enter();
    await resumed;
    return result;
  });
  const running = reset(original.raw);
  const rejected = expect(running).rejects.toMatchObject({ status: 400 });
  try {
    await Promise.race([entered, running.then(() => { throw new Error('Expected reset to wait after hashing'); })]);
    await c('users').updateOne({ _id: account.user._id }, { $set: { passwordRecoveryRequestedAt: new Date(0) } });
    await requestReset(account);
  } finally { release(); }
  await rejected;
  expect((await tokenFor(original.raw)).invalidatedAt).toBeInstanceOf(Date);
  expect((await userFor(account)).authVersion).toBe(1);
  expect(await jobs(account, 'auth.reset.confirmed')).toHaveLength(0);
});

test('logout racing with reset leaves all device families revoked', async () => {
  const account = await verified();
  const [first, second] = [await login(account).expect(200), await login(account).expect(200)];
  const { raw } = await issue(account);
  const results = await Promise.all([reset(raw), authed('logout').set('Cookie', cookie(first)).expect(200)]);
  expect(results[0]).toEqual(RESET_ACK);
  for (const previous of [first, second]) await authed('refresh').set('Cookie', cookie(previous)).expect(401);
  expect((await userFor(account)).authVersion).toBe(2);
});

test('reset leaves a received refresh cookie for another account usable', async () => {
  const owner = await verified();
  const unrelated = await verified();
  const previous = await login(unrelated).expect(200);
  const { raw } = await issue(owner);
  const response = await http('reset-password').set('Cookie', cookie(previous))
    .send({ token: raw, newPassword: changedPassword }).expect(200, RESET_ACK);
  expect(response.headers['set-cookie']).toBeUndefined();
  await authed('refresh').set('Cookie', cookie(previous)).expect(200);
});
