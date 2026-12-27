require('reflect-metadata');
const { Test } = require('@nestjs/testing');
const { getConnectionToken } = require('@nestjs/mongoose');
const request = require('supertest');
const { randomUUID } = require('node:crypto');
const { createConnection, Types } = require('mongoose');
const { testEnv } = require('./config-fixture.cjs');
Object.assign(process.env, testEnv());
const { AppModule } = require('../dist/app.module');
const { configureApp } = require('../dist/main');
const { Transactions } = require('../dist/database/database.module');
const { approvedMigrationUri, localMigration } = require('../dist/database/migrations/migrate');
const { MailTransport } = require('../dist/modules/auth/mail');
const { databaseReady } = require('./ready.cjs');

const uri = approvedMigrationUri(process.env.MONGODB_URI, 'pointpal_test');
let conn, app;
beforeAll(async () => {
  conn = await createConnection(uri, { autoIndex: false, autoCreate: false, serverSelectionTimeoutMS: 3000 }).asPromise();
  const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = module.createNestApplication({ logger: false });
  configureApp(app);
  await app.init();
  await databaseReady(app);
});
afterAll(async () => {
  await app?.close();
  await conn?.close();
});

test('migration applies idempotently and installs unique and TTL indexes', async () => {
  const dry = await localMigration('dry-run', uri, 'pointpal_test');
  expect(dry.blockers).toEqual([]);
  const first = await localMigration('apply', uri, 'pointpal_test');
  const second = await localMigration('apply', uri, 'pointpal_test');
  expect(first.applied && second.applied).toBe(true);
  expect(second.blockers).toEqual([]);
  expect(second.indexesToCreate).toEqual([]);
  expect(await conn.db.collection('users').indexes()).toEqual(expect.arrayContaining([expect.objectContaining({ key: { emailNormalized: 1 }, unique: true })]));
  for (const name of ['authTokens', 'refreshSessions']) {
    expect(await conn.db.collection(name).indexes()).toEqual(expect.arrayContaining([expect.objectContaining({ key: { expiresAt: 1 }, expireAfterSeconds: 0 })]));
  }
}, 30000);
test('database accepts incomplete onboarding and rejects invalid state and partial address', async () => {
  const tx = new Transactions(conn);
  const abort = new Error('synthetic rollback');
  await expect(tx.run(async session => {
    const dates = { createdAt: new Date(), updatedAt: new Date(), version: 1 };
    const ownerId = new Types.ObjectId();
    await conn.db.collection('tenants').insertOne({ name: 'Synthetic', ownerId, onboardingStatus: 'incomplete', status: 'pending', ...dates }, { session });
    throw abort;
  })).rejects.toBe(abort);
  const dates = { createdAt: new Date(), updatedAt: new Date(), version: 1 };
  await expect(conn.db.collection('tenants').insertOne({ name: 'Synthetic', ownerId: new Types.ObjectId(), onboardingStatus: 'invalid', status: 'pending', ...dates })).rejects.toMatchObject({ code: 121 });
  await expect(conn.db.collection('outlets').insertOne({ tenantId: new Types.ObjectId(), name: 'Synthetic', address: { line1: 'Synthetic' }, timezone: 'Asia/Kolkata', active: true, ...dates })).rejects.toMatchObject({ code: 121 });
});
test('transaction coordinator commits writes and rolls back on thrown failure', async () => {
  const tx = new Transactions(conn);
  const collection = conn.db.collection('_pointpalIntegration');
  await conn.db.createCollection('_pointpalIntegration').catch(error => { if (error.code !== 48) throw error; });
  const committed = randomUUID(), rolledBack = randomUUID();
  await tx.run(async session => {
    await collection.insertOne({ fixture: committed }, { session });
    expect(await collection.findOne({ fixture: committed }, { session })).toBeTruthy();
  });
  await expect(tx.run(async session => {
    await collection.insertOne({ fixture: rolledBack }, { session });
    throw new Error('rollback');
  })).rejects.toThrow('rollback');
  expect(await collection.findOne({ fixture: committed })).toBeTruthy();
  expect(await collection.findOne({ fixture: rolledBack })).toBeNull();
});
test('HTTP liveness and primary readiness pass, unimplemented auth is unavailable', async () => {
  const http = request(app.getHttpServer());
  await http.get('/api/v1/health').expect(200).expect({ message: 'PointPal API foundation alive' });
  await http.get('/api/v1/health/ready').expect(200);
  await http.post('/api/v1/auth/change-password').expect(401);
});
test('readiness fails closed after database disconnect and liveness survives', async () => {
  const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const isolated = module.createNestApplication({ logger: false });
  configureApp(isolated);
  try {
    await isolated.init();
    const connection = isolated.get(getConnectionToken());
    await connection.asPromise();
    await connection.close();
    const http = request(isolated.getHttpServer());
    await http.get('/api/v1/health').expect(200);
    const response = await http.get('/api/v1/health/ready').expect(503);
    expect(response.body.code).toBe('DATABASE_NOT_READY');
    expect(response.body.correlationId).toEqual(response.headers['x-correlation-id']);
  } finally { await isolated.close(); }
});
test('Mailpit receives a synthetic SMTP message', async () => {
  const subject = `PointPal integration ${randomUUID()}`;
  await app.get(MailTransport).send({ to: 'smoke@example.test', subject, text: 'Synthetic PointPal integration email.' });
  for (let attempt = 0; attempt < 10; attempt++) {
    const response = await fetch('http://127.0.0.1:8025/api/v1/messages', { signal: AbortSignal.timeout(2000) });
    expect(response.ok).toBe(true);
    if ((await response.json()).messages.some(message => message.Subject === subject)) return;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error('Synthetic email did not appear in Mailpit');
});

test('outbox saves only the encrypted link secret and rolls back with its caller', async () => {
  const { EmailOutbox } = require('../dist/modules/auth/mail');
  const { getModelToken } = require('@nestjs/mongoose');
  const outbox = app.get(EmailOutbox);
  const model = app.get(getModelToken('outbox'));
  const tx = app.get(Transactions);
  const tenantId = new Types.ObjectId();
  const dedupeKey = randomUUID();
  const token = 'synthetic link secret';
  const abort = new Error('rollback outbox');
  await expect(tx.run(async session => {
    await outbox.enqueue({
      tenantId, userId: new Types.ObjectId(), purpose: 'verify', recipient: 'owner@example.test',
      token, expiresAt: new Date(Date.now() + 60000), dedupeKey,
    }, session);
    const job = await model.findOne({ tenantId, dedupeKey }).select('+deliverySecret').session(session).lean();
    expect(job.deliverySecret.version).toBe(1);
    expect(JSON.stringify(job)).not.toContain(token);
    throw abort;
  })).rejects.toBe(abort);
  expect(await model.findOne({ tenantId, dedupeKey })).toBeNull();
});

test('account denial responses carry privacy headers and cross-origin preflight grants no credentials', async () => {
  const http = request(app.getHttpServer());
  for (const route of ['auth/profile', 'audit']) {
    const denied = await http.get('/api/v1/' + route).expect(401)
      .expect('Cache-Control', 'no-store').expect('X-Content-Type-Options', 'nosniff')
      .expect('Referrer-Policy', 'no-referrer').expect('X-Frame-Options', 'DENY');
    expect(denied.headers['x-powered-by']).toBeUndefined();
    expect(Object.keys(denied.body).sort()).toEqual(['code', 'correlationId', 'message']);
  }
  const preflight = await http.options('/api/v1/auth/refresh')
    .set('Origin', 'https://other.example.test').set('Access-Control-Request-Method', 'POST');
  expect(preflight.headers['access-control-allow-origin']).toBeUndefined();
  expect(preflight.headers['access-control-allow-credentials']).toBeUndefined();
});

test('invalid and oversized signup input receives a bounded, redacted response', async () => {
  const http = request(app.getHttpServer());
  for (const body of [{}, { businessName: null }, { businessName: { value: 'synthetic' } }]) {
    const result = await http.post('/api/v1/auth/signup').send(body).expect(400).expect('Cache-Control', 'no-store');
    expect(result.body.code).toBe('VALIDATION_ERROR');
    expect(result.body).not.toHaveProperty('stack');
  }
  await http.post('/api/v1/auth/signup').set('Content-Type', 'application/json').send('{').expect(400);
  const tooLarge = await http.post('/api/v1/auth/signup').send({ businessName: 'x'.repeat(101 * 1024) }).expect(413);
  expect(tooLarge.body.code).toBe('PAYLOAD_TOO_LARGE');
  expect(JSON.stringify(tooLarge.body).length).toBeLessThan(1024);
});
