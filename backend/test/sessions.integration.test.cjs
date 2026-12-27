require('reflect-metadata');
const { randomUUID } = require('node:crypto');
const { Test } = require('@nestjs/testing');
const { getConnectionToken, getModelToken } = require('@nestjs/mongoose');
const { Types } = require('mongoose');
const request = require('supertest');
const { testEnv, testConfig } = require('./config-fixture.cjs');
const { databaseReady } = require('./ready.cjs');
const { signupInput } = require('./registration-fixture.cjs');
const dbName = 'pointpal_test_sessions';
const env = testEnv();
Object.assign(process.env, env, { EMAIL_WORKER_BATCH_SIZE: '1', MONGODB_URI: env.MONGODB_URI.replace('/pointpal_test?', '/' + dbName + '?') });
const { AppModule } = require('../dist/app.module');
const { configureApp } = require('../dist/main');
const { pointpalConfig } = require('../dist/config/provider');
const { approvedMigrationUri, localMigration } = require('../dist/database/migrations/migrate');
const { SignupService, normalizeEmail } = require('../dist/modules/auth/signup.service');
const { VerificationService } = require('../dist/modules/auth/verification.service');
const { AuthEmailWorker } = require('../dist/modules/auth/auth-email-worker');
const { SessionService } = require('../dist/modules/auth/session.service');
const { SessionIdentity } = require('../dist/modules/auth/session-identity');
const { AccessTokenService, DeliveryEncryption, opaqueToken, PasswordService, tokenHash } = require('../dist/modules/auth/security');

const uri = approvedMigrationUri(process.env.MONGODB_URI, dbName);
let app, db, sessions, jwt;
const collection = name => db.collection(name);
const headers = { Origin: env.TRUSTED_BROWSER_ORIGIN, 'X-PointPal-CSRF': '1' };
async function start(config) {
  const builder = Test.createTestingModule({ imports: [AppModule] });
  if (config) builder.overrideProvider(pointpalConfig.KEY).useValue(config);
  const instance = (await builder.compile()).createNestApplication({ logger: false });
  configureApp(instance);
  await instance.init();
  await databaseReady(instance);
  return instance;
}
function cookieRequest(path, cookie, instance = app) {
  const req = request(instance.getHttpServer()).post('/api/v1/auth/' + path).set(headers);
  return cookie ? req.set('Cookie', cookie) : req;
}
function cookieHeader(response) {
  const value = response.headers['set-cookie']?.[0];
  if (typeof value !== 'string') throw new Error('Expected refresh cookie');
  return value;
}
const pair = response => cookieHeader(response).split(';')[0];
const raw = response => pair(response).split('=')[1];
const claims = response => jwt.verify(response.body.accessToken);
const row = response => collection('refreshSessions').findOne({ tokenHash: tokenHash(raw(response)) });
const family = (id, filter = {}) => collection('refreshSessions').find({ familyId: new Types.ObjectId(id), ...filter }).toArray();
const auditCount = (id, action) => collection('auditLogs').countDocuments({ targetId: new Types.ObjectId(id), action });

beforeAll(async () => {
  const applied = await localMigration('apply', uri, dbName);
  expect(applied.blockers).toEqual([]);
  expect(applied.sessions.applied).toBe(true);
  app = await start();
  db = app.get(getConnectionToken()).db;
  if (db.databaseName !== dbName) throw new Error('Expected isolated sessions database');
  sessions = app.get(SessionService);
  jwt = app.get(AccessTokenService);
});
afterEach(() => jest.restoreAllMocks());
afterAll(async () => { await app?.close(); });

async function register() {
  const input = signupInput();
  await app.get(SignupService).signup(input, randomUUID());
  const user = await collection('users').findOne({ emailNormalized: normalizeEmail(input.email) });
  const tenant = await collection('tenants').findOne({ ownerId: user._id });
  const job = await collection('outbox').findOne({ tenantId: tenant._id, eventType: 'auth.verify' });
  return { input, user, tenant, job };
}
async function verified() {
  const account = await register();
  const token = app.get(DeliveryEncryption).decrypt(account.job.deliverySecret, String(account.job._id));
  await app.get(VerificationService).verify(token, randomUUID());
  return account;
}
function login(account, instance = app, overrides = {}) {
  return cookieRequest('login', undefined, instance).send({
    email: account.input.email, password: account.input.password, ...overrides,
  });
}
async function fromMailpit(email) {
  const result = await fetch('http://127.0.0.1:8025/api/v1/messages', { signal: AbortSignal.timeout(3000) });
  const inbox = await result.json();
  const mail = inbox.messages.find(m => m.Subject === 'Verify your PointPal email address'
    && m.To.some(to => to.Address.toLowerCase() === email.toLowerCase()));
  if (!mail) throw new Error('Expected synthetic verification mail');
  const message = await fetch('http://127.0.0.1:8025/api/v1/message/' + encodeURIComponent(mail.ID), { signal: AbortSignal.timeout(3000) });
  const contents = await message.json();
  const link = contents.Text.match(/https?:\/\/[^\s]+\/verify-email#[^\s]+/);
  if (!link) throw new Error('Expected verification link');
  return new URLSearchParams(new URL(link[0]).hash.slice(1)).get('token');
}

test('migration 003 is idempotent and keeps hash uniqueness and TTL indexes', async () => {
  const applied = await localMigration('apply', uri, dbName);
  expect(applied.applied && applied.verification.applied && applied.sessions.applied).toBe(true);
  expect(applied.blockers).toEqual([]);
  const indexes = await collection('refreshSessions').indexes();
  expect(indexes.some(index => index.unique && index.key.tokenHash === 1)).toBe(true);
  expect(indexes.some(index => index.expireAfterSeconds === 0 && index.key.expiresAt === 1)).toBe(true);
});

test('signup through Mailpit, verification, login, rotation and logout work end to end', async () => {
  const input = signupInput();
  await request(app.getHttpServer()).post('/api/v1/auth/signup').send(input).expect(200);
  const user = await collection('users').findOne({ emailNormalized: normalizeEmail(input.email) });
  await collection('outbox').updateOne({ aggregateId: user._id, eventType: 'auth.verify' }, { $set: { nextAttemptAt: new Date(0) } });
  await app.get(AuthEmailWorker).runOnce();
  const verification = await fromMailpit(input.email.trim());
  await request(app.getHttpServer()).post('/api/v1/auth/verify-email').send({ token: verification }).expect(200);

  const started = Date.now();
  const signedIn = await login({ input }).expect(200).expect('Cache-Control', 'no-store');
  const issued = claims(signedIn);
  const stored = await row(signedIn);
  expect(Object.keys(signedIn.body).sort()).toEqual(['accessToken', 'expiresIn', 'onboardingStatus'].sort());
  expect(signedIn.body).toMatchObject({ expiresIn: 600, onboardingStatus: 'incomplete' });
  expect(issued).toMatchObject({ sub: String(user._id), session: String(stored._id), authVersion: 1 });
  const payload = JSON.parse(Buffer.from(signedIn.body.accessToken.split('.')[1], 'base64url').toString());
  expect(payload.exp - payload.iat).toBe(600);
  expect(Buffer.from(raw(signedIn), 'base64url').length).toBe(32);
  expect(stored.expiresAt.getTime() - started).toBeGreaterThanOrEqual(14 * 86400000);
  expect(cookieHeader(signedIn).includes('Path=/api/v1/auth') && cookieHeader(signedIn).includes('HttpOnly')
    && cookieHeader(signedIn).includes('SameSite=Lax') && !cookieHeader(signedIn).includes('Domain=')).toBe(true);
  expect(JSON.stringify(stored).includes(raw(signedIn)) || JSON.stringify(signedIn.body).includes(raw(signedIn))).toBe(false);
  const rotated = await cookieRequest('refresh', pair(signedIn)).expect(200).expect('Cache-Control', 'no-store');
  expect(claims(rotated)).toEqual(issued);
  const successor = await row(rotated);
  expect(successor.expiresAt).toEqual(stored.expiresAt);
  const expiryHeader = cookieHeader(rotated).match(/(?:^|; )Expires=([^;]+)/);
  expect(new Date(expiryHeader?.[1]).getTime()).toBe(Math.floor(stored.expiresAt.getTime() / 1000) * 1000);
  expect((await row(signedIn)).replacedBy).toEqual(successor._id);
  await expect(sessions.validateAccess(signedIn.body.accessToken)).resolves.toMatchObject({ onboardingStatus: 'incomplete', sessionId: issued.session });
  const signedOut = await cookieRequest('logout', pair(rotated)).expect(200, { message: 'Logged out.' });
  expect(cookieHeader(signedOut).startsWith('pointpal_refresh=;') && cookieHeader(signedOut).includes('HttpOnly')).toBe(true);
  await cookieRequest('refresh', pair(rotated)).expect(401);
  await expect(sessions.validateAccess(rotated.body.accessToken)).rejects.toMatchObject({ status: 401 });
  await cookieRequest('logout', pair(rotated)).expect(200);
  await cookieRequest('logout').expect(401);
  expect(await auditCount(issued.session, 'auth.logout')).toBe(1);
});

test('unknown and incorrect credentials do comparable password verification and return the same error', async () => {
  const account = await verified();
  const verify = jest.spyOn(app.get(PasswordService), 'verify');
  const bad = await login(account, app, { password: 'synthetic incorrect password' }).expect(401);
  const unknown = await login(account, app, { email: 'unknown-' + randomUUID() + '@example.test', password: 'synthetic incorrect password' }).expect(401);
  expect(verify).toHaveBeenCalledTimes(2);
  expect(verify.mock.calls.every(([hash]) => hash.startsWith('$argon2id$'))).toBe(true);
  expect({ ...bad.body, correlationId: undefined }).toEqual({ ...unknown.body, correlationId: undefined });
  expect(bad.headers['set-cookie']).toBeUndefined();
});

test('unverified, disabled, suspended and inactive membership cannot log in', async () => {
  const instance = await start();
  try {
    const pending = await register();
    await login(pending, instance).expect(401);
    const account = await verified();
    await collection('users').updateOne({ _id: account.user._id }, { $set: { status: 'disabled' } });
    await login(account, instance).expect(401);
    await collection('users').updateOne({ _id: account.user._id }, { $set: { status: 'active' } });
    await collection('tenants').updateOne({ _id: account.tenant._id }, { $set: { status: 'suspended' } });
    await login(account, instance).expect(401);
    await collection('tenants').updateOne({ _id: account.tenant._id }, { $set: { status: 'active' } });
    await collection('memberships').updateOne({ tenantId: account.tenant._id }, { $set: { status: 'disabled' } });
    await login(account, instance).expect(401);
    expect(await collection('refreshSessions').countDocuments({ userId: account.user._id })).toBe(0);
  } finally { await instance.close(); }
});

test('late login audit failure rolls back the session and issues no credentials', async () => {
  const account = await verified();
  const model = app.get(getModelToken('auditLogs'));
  const original = model.prototype.save;
  jest.spyOn(model.prototype, 'save').mockImplementation(function (options) {
    if (this.action === 'auth.login') throw new Error('synthetic rollback');
    return original.call(this, options);
  });
  const response = await login(account).expect(500);
  expect(response.headers['set-cookie']).toBeUndefined();
  expect(response.body.accessToken).toBeUndefined();
  expect(await collection('refreshSessions').countDocuments({ userId: account.user._id })).toBe(0);
});

test('lost response and replay after later rotations revoke only the affected device family', async () => {
  const account = await verified();
  const first = await login(account).expect(200);
  const second = await login(account).expect(200);
  const familyId = claims(first).session;
  expect(familyId).not.toBe(claims(second).session);
  const successor = await cookieRequest('refresh', pair(first)).expect(200);
  const latest = await cookieRequest('refresh', pair(successor)).expect(200);
  const replay = await cookieRequest('refresh', pair(first)).expect(401);
  expect(cookieHeader(replay).startsWith('pointpal_refresh=;')).toBe(true);
  expect((await family(familyId)).every(item => item.revokedAt instanceof Date)).toBe(true);
  expect(await auditCount(familyId, 'auth.refresh.replay')).toBe(1);
  await cookieRequest('refresh', pair(latest)).expect(401);
  await cookieRequest('refresh', pair(second)).expect(200);
});

test('simultaneous refresh has at most one successor and the competing replay revokes it', async () => {
  const issued = await login(await verified()).expect(200);
  const cookie = pair(issued);
  const results = await Promise.all([cookieRequest('refresh', cookie), cookieRequest('refresh', cookie)]);
  expect(results.map(result => result.status).sort()).toEqual([200, 401]);
  const rows = await family(claims(issued).session);
  expect(rows).toHaveLength(2);
  expect(rows.every(item => !!item.revokedAt)).toBe(true);
});

test('concurrent logout and refresh leave the family revoked', async () => {
  const issued = await login(await verified()).expect(200);
  const results = await Promise.all([cookieRequest('refresh', pair(issued)), cookieRequest('logout', pair(issued))]);
  expect([200, 401]).toContain(results[0].status);
  expect(results[1].status).toBe(200);
  const rows = await family(claims(issued).session);
  expect(rows.length).toBeLessThanOrEqual(2);
  expect(rows.every(item => !!item.revokedAt)).toBe(true);
});

test.each(['users', 'memberships'])('refresh rejects concurrent disablement of %s', async table => {
  const account = await verified();
  const issued = await login(account).expect(200);
  const identity = app.get(SessionIdentity);
  const original = identity.lockForIssuance;
  let signalStart, resume;
  const started = new Promise(resolve => { signalStart = resolve; });
  const allow = new Promise(resolve => { resume = resolve; });
  jest.spyOn(identity, 'lockForIssuance').mockImplementationOnce(async function (...args) {
    signalStart();
    await allow;
    return original.apply(this, args);
  });
  const rotating = cookieRequest('refresh', pair(issued)).then(result => result);
  try {
    await Promise.race([started, rotating.then(() => { throw new Error('Expected issuance fence'); })]);
    const filter = table === 'users' ? { _id: account.user._id } : { tenantId: account.tenant._id };
    await collection(table).updateOne(filter, { $set: { status: 'disabled' } });
  } finally { resume(); }
  expect((await rotating).status).toBe(401);
  expect(await family(claims(issued).session)).toHaveLength(1);
  await expect(sessions.validateAccess(issued.body.accessToken)).rejects.toMatchObject({ status: 401 });
});

test('authVersion changes and tenant substitution fail access validation and refresh', async () => {
  const account = await verified();
  const issued = await login(account).expect(200);
  const access = claims(issued);
  const substituted = jwt.sign({ ...access, tenant: new Types.ObjectId().toHexString() });
  await expect(sessions.validateAccess(substituted)).rejects.toMatchObject({ status: 401 });
  await collection('users').updateOne({ _id: account.user._id }, { $inc: { authVersion: 1 } });
  await expect(sessions.validateAccess(issued.body.accessToken)).rejects.toMatchObject({ status: 401 });
  await cookieRequest('refresh', pair(issued)).expect(401);
});

test('explicit expiry rejects cookie and JWT family just after expiry despite TTL retention', async () => {
  const issued = await login(await verified()).expect(200);
  const stored = await row(issued);
  await collection('refreshSessions').updateOne({ _id: stored._id }, { $set: { expiresAt: new Date(Date.now() - 1) } });
  await cookieRequest('refresh', pair(issued)).expect(401);
  await expect(sessions.validateAccess(issued.body.accessToken)).rejects.toMatchObject({ status: 401 });
});
test('every public session operation rejects missing CSRF and untrusted Origin', async () => {
  const input = signupInput();
  const http = request(app.getHttpServer());
  for (const route of ['login', 'refresh', 'logout']) {
    const path = '/api/v1/auth/' + route;
    await http.post(path).set('Origin', env.TRUSTED_BROWSER_ORIGIN).send(route === 'login' ? input : {}).expect(403);
    await http.post(path).set({ ...headers, Origin: 'https://foreign.example.test' }).expect(403);
  }
  await cookieRequest('refresh').send({ refreshToken: 'body-is-not-accepted' }).expect(400);
  await cookieRequest('logout').query({ token: 'query-is-not-accepted' }).expect(400);
  await request(app.getHttpServer()).get('/api/v1/auth/onboarding').expect(401);
});

test('secure settings produce a host-only Secure refresh and clearing header', async () => {
  const config = testConfig();
  config.mongoUri = uri;
  config.cookie.secure = true;
  const instance = await start(config);
  try {
    const signedIn = await login(await verified(), instance).expect(200);
    expect(cookieHeader(signedIn).includes('; Secure') && !cookieHeader(signedIn).includes('Domain=')).toBe(true);
    const out = await cookieRequest('logout', pair(signedIn), instance).expect(200);
    expect(cookieHeader(out).includes('; Secure') && cookieHeader(out).includes('Path=/api/v1/auth')).toBe(true);
  } finally { await instance.close(); }
});

test('login rate limits equivalent normalized keys and honors direct-IP abuse protection', async () => {
  const config = testConfig();
  config.mongoUri = uri;
  config.rates.loginIp.limit = 14;
  config.rates.refreshIp.limit = 2;
  const instance = await start(config);
  try {
    const account = await verified();
    const absent = 'missing-' + randomUUID() + '@example.test';
    for (const email of [account.input.email, absent]) {
      for (let index = 0; index < 5; index++) await login(account, instance, { email: email.toUpperCase(), password: 'synthetic incorrect password' }).expect(401);
      await login(account, instance, { email, password: 'synthetic incorrect password' }).expect(429);
    }
    const second = await verified();
    await login(second, instance).expect(200);
    await login(second, instance).expect(200);
    await login(second, instance).set('X-Forwarded-For', '203.0.113.19').expect(429);
    await cookieRequest('refresh', 'pointpal_refresh=malformed', instance).expect(401);
    await cookieRequest('refresh', 'pointpal_refresh=malformed', instance).expect(401);
    await cookieRequest('refresh', 'pointpal_refresh=malformed', instance).set('X-Forwarded-For', '203.0.113.20').expect(429);
  } finally { await instance.close(); }
});

test('per-family refresh throttling follows rotation and leaves the other device usable', async () => {
  const config = testConfig();
  config.mongoUri = uri;
  config.rates.refreshSession.limit = 1;
  const instance = await start(config);
  try {
    const account = await verified();
    const first = await login(account, instance).expect(200);
    const second = await login(account, instance).expect(200);
    const rotated = await cookieRequest('refresh', pair(first), instance).expect(200);
    await cookieRequest('refresh', pair(rotated), instance).expect(429);
    await cookieRequest('refresh', pair(second), instance).expect(200);
  } finally { await instance.close(); }
});

test('opportunistic rehash upgrades the matching hash and preserves a concurrent password change', async () => {
  const argon = require('argon2');
  const account = await verified();
  const older = await argon.hash(account.input.password, { type: argon.argon2id, memoryCost: 19456, timeCost: 3, parallelism: 1 });
  await collection('users').updateOne({ _id: account.user._id }, { $set: { passwordHash: older } });
  await login(account).expect(200);
  const upgraded = await collection('users').findOne({ _id: account.user._id });
  expect(upgraded.passwordHash !== older && !app.get(PasswordService).needsRehash(upgraded.passwordHash)).toBe(true);
  await collection('users').updateOne({ _id: account.user._id }, { $set: { passwordHash: older } });

  const identity = app.get(SessionIdentity);
  const original = identity.lockForIssuance;
  let signalStart, resume;
  const started = new Promise(resolve => { signalStart = resolve; });
  const allow = new Promise(resolve => { resume = resolve; });
  jest.spyOn(identity, 'lockForIssuance').mockImplementationOnce(async function (...args) {
    signalStart();
    await allow;
    return original.apply(this, args);
  });
  const concurrentHash = await app.get(PasswordService).hash('synthetic concurrent password');
  const attempting = login(account).then(result => result);
  try {
    await Promise.race([started, attempting.then(() => { throw new Error('Expected pending rehash'); })]);
    await collection('users').updateOne({ _id: account.user._id }, { $set: { passwordHash: concurrentHash } });
  } finally { resume(); }
  expect((await attempting).status).toBe(401);
  expect((await collection('users').findOne({ _id: account.user._id })).passwordHash === concurrentHash).toBe(true);
  expect(await collection('refreshSessions').countDocuments({ userId: account.user._id })).toBe(1);
});
