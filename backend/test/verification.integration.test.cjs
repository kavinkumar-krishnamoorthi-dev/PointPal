require('reflect-metadata');
const { randomUUID } = require('node:crypto');
const { Test } = require('@nestjs/testing');
const { getConnectionToken, getModelToken } = require('@nestjs/mongoose');
const { Types } = require('mongoose');
const request = require('supertest');
const { testEnv } = require('./config-fixture.cjs');
const { databaseReady } = require('./ready.cjs');
const { signupInput } = require('./registration-fixture.cjs');
const dbName = 'pointpal_test_email';
Object.assign(process.env, testEnv(), {
  EMAIL_WORKER_BATCH_SIZE: '1', MONGODB_URI: testEnv().MONGODB_URI.replace('/pointpal_test?', '/' + dbName + '?'),
});
const { AppModule } = require('../dist/app.module');
const { configureApp } = require('../dist/main');
const { approvedMigrationUri, localMigration } = require('../dist/database/migrations/migrate');
const { SignupService, normalizeEmail } = require('../dist/modules/auth/signup.service');
const { VerificationService, VERIFY_ACK, RESEND_ACK } = require('../dist/modules/auth/verification.service');
const { AuthEmailQueue, AuthEmailWorker } = require('../dist/modules/auth/auth-email-worker');
const { DeliveryEncryption, opaqueToken, tokenHash } = require('../dist/modules/auth/security');
const { MailTransport } = require('../dist/modules/auth/mail');

const uri = approvedMigrationUri(process.env.MONGODB_URI, dbName);
let app, db, queue, worker, service, smtp;
const collection = name => db.collection(name);
async function start() {
  const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const instance = module.createNestApplication({ logger: false });
  configureApp(instance);
  await instance.init();
  await databaseReady(instance);
  return instance;
}
beforeAll(async () => {
  const dry = await localMigration('dry-run', uri, dbName);
  expect(dry.blockers).toEqual([]);
  const migration = await localMigration('apply', uri, dbName);
  expect(migration.blockers).toEqual([]);
  expect(migration.verification.applied).toBe(true);
  app = await start();
  db = app.get(getConnectionToken()).db;
  if (db.databaseName !== dbName) throw new Error('Expected guarded email integration database');
  queue = app.get(AuthEmailQueue);
  worker = app.get(AuthEmailWorker);
  service = app.get(VerificationService);
  smtp = app.get(MailTransport);
});
afterEach(() => jest.restoreAllMocks());
afterAll(async () => { await app?.close(); });

async function register(overHttp) {
  const input = signupInput();
  if (overHttp) await request(app.getHttpServer()).post('/api/v1/auth/signup').send(input).expect(200);
  else await app.get(SignupService).signup(input, randomUUID());
  const user = await collection('users').findOne({ emailNormalized: normalizeEmail(input.email) });
  const tenant = await collection('tenants').findOne({ ownerId: user._id });
  const initial = await collection('outbox').findOne({ tenantId: tenant._id, eventType: 'auth.verify' });
  return { user, tenant, initial, email: input.email.trim() };
}
const jobFor = id => collection('outbox').findOne({ _id: id });
const userFor = record => collection('users').findOne({ _id: record.user._id });
const tenantFor = record => collection('tenants').findOne({ _id: record.tenant._id });
const auditCount = (record, action) => collection('auditLogs').countDocuments({ tenantId: record.tenant._id, action });
const rawToken = job => app.get(DeliveryEncryption).decrypt(job.deliverySecret, String(job._id));
const storedToken = raw => collection('authTokens').findOne({ tokenHash: tokenHash(raw) });
const activate = raw => service.verify(raw, randomUUID());
const resend = email => service.resend(email, randomUUID());
const makeDue = job => collection('outbox').updateOne({ _id: job._id }, { $set: { nextAttemptAt: new Date(0) } });

async function fetchMailToken(email) {
  const inbox = await fetch('http://127.0.0.1:8025/api/v1/messages', { signal: AbortSignal.timeout(3000) });
  if (!inbox.ok) throw new Error('Mailpit inbox unavailable');
  const item = (await inbox.json()).messages.find(message => message.Subject === 'Verify your PointPal email address'
    && message.To.some(address => address.Address.toLowerCase() === email.toLowerCase()));
  if (!item) throw new Error('Expected synthetic verification email');
  const result = await fetch('http://127.0.0.1:8025/api/v1/message/' + encodeURIComponent(item.ID), { signal: AbortSignal.timeout(3000) });
  if (!result.ok) throw new Error('Mailpit message unavailable');
  const message = await result.json();
  const link = message.Text.match(/https?:\/\/[^\s]+\/verify-email#[^\s]+/);
  if (!link) throw new Error('Expected fragment-based verification link');
  const url = new URL(link[0]);
  expect(url.origin === process.env.PUBLIC_FRONTEND_URL && url.search === '' && !!message.HTML).toBe(true);
  return new URLSearchParams(url.hash.slice(1)).get('token');
}

test('migration 002 preserves 001, applies idempotently and creates supporting indexes', async () => {
  const result = await localMigration('apply', uri, dbName);
  expect(result.applied && result.verification.applied).toBe(true);
  expect(result.blockers).toEqual([]);
  expect(result.verification.indexesToCreate).toEqual([]);
  expect(await collection('authTokens').indexes()).toEqual(expect.arrayContaining([expect.objectContaining({ name: 'userId_1_purpose_1' })]));
  expect(await collection('outbox').indexes()).toEqual(expect.arrayContaining([
    expect.objectContaining({ name: 'eventType_1_status_1_nextAttemptAt_1' }),
    expect.objectContaining({ name: 'eventType_1_status_1_leaseUntil_1' }),
    expect.objectContaining({ name: 'eventType_1_deliverySecretExpiresAt_1' }),
  ]));
});

test('signup through Mailpit activates once, consumes the token and leaves onboarding incomplete', async () => {
  const account = await register(true);
  expect(account.initial.status).toBe('pending');
  const issued = await storedToken(rawToken(account.initial));
  expect(account.initial.payload.tokenId.equals(issued._id)).toBe(true);
  // Prove a queued signup from before migration 002 remains deliverable.
  await collection('outbox').updateOne({ _id: account.initial._id }, { $unset: { 'payload.tokenId': '' } });
  await makeDue(account.initial);
  await worker.runOnce();
  const token = await fetchMailToken(account.email);
  const delivered = await jobFor(account.initial._id);
  expect(delivered).toMatchObject({ status: 'done', attempts: 1 });
  expect(delivered.deliverySecret).toBeUndefined();
  const response = await request(app.getHttpServer()).post('/api/v1/auth/verify-email')
    .send({ token }).expect(200).expect('Cache-Control', 'no-store');
  expect(response.body).toEqual(VERIFY_ACK);
  expect(response.headers['set-cookie']).toBeUndefined();
  expect((await userFor(account)).verifiedAt).toBeInstanceOf(Date);
  expect((await userFor(account)).status).toBe('active');
  expect(await tenantFor(account)).toMatchObject({ status: 'active', onboardingStatus: 'incomplete' });
  expect((await storedToken(token)).consumedAt).toBeInstanceOf(Date);
  expect(await auditCount(account, 'auth.verify')).toBe(1);
});

test('resend sends new Mailpit mail and the superseded token fails', async () => {
  const account = await register(true);
  const old = rawToken(account.initial);
  await request(app.getHttpServer()).post('/api/v1/auth/resend-verification').send({ email: account.email })
    .expect(200, RESEND_ACK).expect('Cache-Control', 'no-store');
  expect((await storedToken(old)).invalidatedAt).toBeInstanceOf(Date);
  const obsolete = await jobFor(account.initial._id);
  expect(obsolete).toMatchObject({ status: 'failed', failureCode: 'obsolete' });
  expect(obsolete.deliverySecret).toBeUndefined();
  const replacement = await collection('outbox').findOne({ tenantId: account.tenant._id, status: 'pending' });
  await makeDue(replacement);
  await worker.runOnce();
  const token = await fetchMailToken(account.email);
  expect(token !== old && tokenHash(token) === tokenHash(rawToken(replacement))).toBe(true);
  const http = request(app.getHttpServer());
  await http.post('/api/v1/auth/verify-email').send({ token: old }).expect(400);
  await http.post('/api/v1/auth/verify-email').send({ token }).expect(200, VERIFY_ACK);
  expect((await jobFor(replacement._id)).deliverySecret).toBeUndefined();
  expect(await auditCount(account, 'auth.verify.resend')).toBe(1);
});

test('atomic claims prevent double ownership and expired leases use new fencing identifiers', async () => {
  const account = await register();
  await makeDue(account.initial);
  const now = new Date();
  const leases = await Promise.all([queue.claim(now), queue.claim(now)]);
  const target = leases.filter(job => job?._id.equals(account.initial._id));
  expect(target).toHaveLength(1);
  const [first] = target;
  const reclaimAt = new Date(first.leaseUntil.getTime() + 1);
  const second = await queue.claim(reclaimAt);
  expect(second._id.equals(first._id)).toBe(true);
  expect(second.leaseId).not.toBe(first.leaseId);
  expect(second.attempts).toBe(2);
  expect(await queue.settle(first, 'done', reclaimAt)).toBe(false);
  expect(await queue.settle(second, 'done', reclaimAt)).toBe(true);
  expect((await jobFor(first._id)).deliverySecret).toBeUndefined();
});

test('transient SMTP failure retries and permanent failure scrubs the envelope', async () => {
  const account = await register();
  await makeDue(account.initial);
  const mail = jest.spyOn(smtp, 'send').mockRejectedValueOnce({ responseCode: 450 }).mockRejectedValueOnce({ responseCode: 550 });
  const before = Date.now();
  await worker.runOnce();
  const scheduled = await jobFor(account.initial._id);
  expect(scheduled).toMatchObject({ status: 'pending', attempts: 1, failureCode: 'smtp_transient' });
  expect(scheduled.nextAttemptAt.getTime()).toBeGreaterThanOrEqual(before + 60000);
  expect(!!scheduled.deliverySecret).toBe(true);
  expect(scheduled.leaseId).toBeUndefined();
  await makeDue(account.initial);
  await worker.runOnce();
  const failed = await jobFor(account.initial._id);
  expect(failed).toMatchObject({ status: 'failed', attempts: 2, failureCode: 'smtp_permanent' });
  expect(failed.deliverySecret).toBeUndefined();
  expect(mail.mock.calls[0][0].messageId === mail.mock.calls[1][0].messageId).toBe(true);
});

test('expiry and maximum attempts prevent further delivery and remove secrets', async () => {
  const expired = await register();
  const exhausted = await register();
  const mail = jest.spyOn(smtp, 'send').mockResolvedValue(undefined);
  await collection('outbox').updateOne({ _id: expired.initial._id }, { $set: { deliverySecretExpiresAt: new Date(0), nextAttemptAt: new Date(0) } });
  await collection('outbox').updateOne({ _id: exhausted.initial._id }, { $set: { attempts: 5, nextAttemptAt: new Date(0) } });
  await worker.runOnce();
  expect((await jobFor(expired.initial._id)).failureCode).toBe('expired');
  expect((await jobFor(exhausted.initial._id)).failureCode).toBe('delivery_exhausted');
  expect((await jobFor(expired.initial._id)).deliverySecret).toBeUndefined();
  expect((await jobFor(exhausted.initial._id)).deliverySecret).toBeUndefined();
  expect(mail.mock.calls.some(([message]) => [expired.email, exhausted.email].includes(message.to))).toBe(false);
});

test('verification rejects incorrect purpose, explicit expiry, invalidation and disabled users', async () => {
  const account = await register();
  const raw = rawToken(account.initial);
  const first = await storedToken(raw);
  const tokens = collection('authTokens');
  for (const attributes of [
    { purpose: 'reset' }, { expiresAt: new Date(Date.now() - 1000) }, { invalidatedAt: new Date() }, { consumedAt: new Date() },
  ]) {
    const candidate = opaqueToken(86400);
    await tokens.insertOne({
      userId: account.user._id, purpose: 'verify', tokenHash: candidate.hash, expiresAt: candidate.expiresAt,
      version: 1, createdAt: new Date(), updatedAt: new Date(), ...attributes,
    });
    await expect(activate(candidate.token)).rejects.toMatchObject({ status: 400 });
  }
  await collection('users').updateOne({ _id: account.user._id }, { $set: { status: 'disabled' } });
  await expect(activate(raw)).rejects.toMatchObject({ status: 400 });
  expect((await tokens.findOne({ _id: first._id })).consumedAt).toBeUndefined();
  expect(await auditCount(account, 'auth.verify')).toBe(0);
});

test('concurrent verification writes exactly one audit and consumes the token once', async () => {
  const account = await register();
  const raw = rawToken(account.initial);
  const results = await Promise.allSettled([activate(raw), activate(raw)]);
  expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1);
  expect(results.find(result => result.status === 'rejected').reason).toMatchObject({ status: 400 });
  expect(await auditCount(account, 'auth.verify')).toBe(1);
  expect((await jobFor(account.initial._id)).deliverySecret).toBeUndefined();
  expect((await tenantFor(account)).onboardingStatus).toBe('incomplete');
});

test.each(['auth.verify', 'auth.verify.resend'])('a late audit failure rolls back %s', async action => {
  const account = await register();
  const raw = rawToken(account.initial);
  const audit = app.get(getModelToken('auditLogs'));
  const save = audit.prototype.save;
  jest.spyOn(audit.prototype, 'save').mockImplementation(function (options) {
    if (this.action === action) throw new Error('synthetic audit failure');
    return save.call(this, options);
  });
  const operation = action === 'auth.verify' ? activate(raw) : resend(account.email);
  await expect(operation).rejects.toThrow('synthetic audit failure');
  expect((await userFor(account)).status).toBe('pending');
  expect((await tenantFor(account)).status).toBe('pending');
  expect((await userFor(account)).verificationResentAt).toBeUndefined();
  const old = await storedToken(raw);
  expect(old.consumedAt).toBeUndefined();
  expect(old.invalidatedAt).toBeUndefined();
  expect(!!(await jobFor(account.initial._id)).deliverySecret).toBe(true);
  expect(await collection('outbox').countDocuments({ tenantId: account.tenant._id })).toBe(1);
  expect(await auditCount(account, action)).toBe(0);
});

test('concurrent resend creates one eligible replacement and races safely with verification', async () => {
  const account = await register();
  const old = rawToken(account.initial);
  await Promise.all([resend(account.email), resend(account.email), resend(account.email)]);
  expect(await auditCount(account, 'auth.verify.resend')).toBe(1);
  expect(await collection('authTokens').countDocuments({ userId: account.user._id, invalidatedAt: { $exists: false } })).toBe(1);
  await expect(activate(old)).rejects.toMatchObject({ status: 400 });

  const racing = await register();
  const original = rawToken(racing.initial);
  const [verification] = await Promise.allSettled([activate(original), resend(racing.email)]);
  const verified = verification.status === 'fulfilled';
  const remaining = await collection('authTokens').countDocuments({
    userId: racing.user._id, consumedAt: { $exists: false }, invalidatedAt: { $exists: false },
  });
  expect(remaining).toBe(verified ? 0 : 1);
  expect((await userFor(racing)).status).toBe(verified ? 'active' : 'pending');
  expect(await auditCount(racing, 'auth.verify')).toBe(verified ? 1 : 0);
});

test('in-flight SMTP cannot resurrect a superseded token or overwrite cancellation', async () => {
  const account = await register();
  const old = rawToken(account.initial);
  await makeDue(account.initial);
  let enter, release;
  const started = new Promise(resolve => { enter = resolve; });
  const deliver = new Promise(resolve => { release = resolve; });
  jest.spyOn(smtp, 'send').mockImplementation(async () => { enter(); await deliver; });
  const polling = worker.runOnce();
  try {
    await Promise.race([started, polling.then(() => { throw new Error('Expected active SMTP attempt'); })]);
    await resend(account.email);
  } finally { release(); await polling; }
  const cancelled = await jobFor(account.initial._id);
  expect(cancelled).toMatchObject({ status: 'failed', failureCode: 'obsolete' });
  expect(cancelled.deliverySecret).toBeUndefined();
  await expect(activate(old)).rejects.toMatchObject({ status: 400 });
});

test('resend applies the same acknowledgement and account limit to known and unknown addresses', async () => {
  const pending = await register();
  const verified = await register();
  const disabled = await register();
  await activate(rawToken(verified.initial));
  await collection('users').updateOne({ _id: disabled.user._id }, { $set: { status: 'disabled' } });

  const acknowledgementApp = await start();
  try {
    const http = request(acknowledgementApp.getHttpServer());
    for (const email of [pending.email, verified.email, disabled.email, `missing-${randomUUID()}@example.test`]) {
      await http.post('/api/v1/auth/resend-verification').send({ email }).expect(200, RESEND_ACK);
    }
    await http.post('/api/v1/auth/resend-verification').set('Origin', 'https://foreign.example.test').send({ email: pending.email }).expect(403);
  } finally { await acknowledgementApp.close(); }

  const limitsApp = await start();
  try {
    const http = request(limitsApp.getHttpServer());
    for (const email of [pending.email, `throttle-${randomUUID()}@example.test`]) {
      for (let index = 0; index < 3; index++) {
        await http.post('/api/v1/auth/resend-verification').send({ email: email.toUpperCase() }).expect(200, RESEND_ACK);
      }
      await http.post('/api/v1/auth/resend-verification').send({ email }).expect(429);
    }
    for (let index = 0; index < 2; index++) {
      await http.post('/api/v1/auth/resend-verification').send({ email: `ip-${randomUUID()}@example.test` }).expect(200, RESEND_ACK);
    }
    await http.post('/api/v1/auth/resend-verification').set('X-Forwarded-For', '203.0.113.99')
      .send({ email: `ip-${randomUUID()}@example.test` }).expect(429);
    expect(await auditCount(pending, 'auth.verify.resend')).toBe(1);
    expect(await auditCount(verified, 'auth.verify.resend')).toBe(0);
  } finally { await limitsApp.close(); }
});

test('verification counts invalid submissions by socket IP, rejects GET and preserves liveness', async () => {
  const isolated = await start();
  try {
    const http = request(isolated.getHttpServer());
    await http.get('/api/v1/auth/verify-email').expect(404);
    await http.get('/api/v1/health').expect(200);
    await http.get('/api/v1/health/ready').expect(200);
    for (let index = 0; index < 10; index++) {
      await http.post('/api/v1/auth/verify-email').set('X-Forwarded-For', '203.0.113.' + (index + 1)).send({ token: 'bad' }).expect(400);
    }
    await http.post('/api/v1/auth/verify-email').send({ token: 'bad' }).expect(429).expect('Cache-Control', 'no-store');
  } finally { await isolated.close(); }
});

test('SMTP transport honors abort while waiting for a server greeting', async () => {
  const { createServer } = require('node:net');
  const { once } = require('node:events');
  const { SmtpTransport } = require('../dist/modules/auth/mail');
  const server = createServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const connected = once(server, 'connection');
  const abort = new AbortController();
  const transport = new SmtpTransport({ host: '127.0.0.1', port: server.address().port, sender: 'sender@example.test', secure: false });
  try {
    const send = transport.send({ to: 'synthetic@example.test', subject: 'Synthetic abort', text: 'Synthetic' }, abort.signal);
    const result = expect(send).rejects.toMatchObject({ code: 'EABORT' });
    const [socket] = await connected;
    const closed = once(socket, 'close');
    abort.abort();
    await result;
    await closed;
  } finally {
    transport.onModuleDestroy();
    server.close();
  }
});
