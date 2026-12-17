require('reflect-metadata');
const net = require('node:net');
const { once } = require('node:events');
const { setTimeout: delay } = require('node:timers/promises');
const request = require('supertest');
const { Test } = require('@nestjs/testing');
const { Logger } = require('@nestjs/common');
const { testEnv } = require('./config-fixture.cjs');
const { signupInput } = require('./registration-fixture.cjs');
const name = 'pointpal_test_release';
const env = testEnv();
const direct = env.MONGODB_URI.replace('/pointpal_test?', '/' + name + '?');
Object.assign(process.env, env, { MONGODB_URI: direct });
const { approvedMigrationUri, localMigration } = require('../dist/database/migrations/migrate');
const { AppModule } = require('../dist/app.module');
const { configureApp } = require('../dist/main');
const { pointpalConfig } = require('../dist/config/provider');
const { readConfig } = require('../dist/config/config');
const { DatabaseLifecycle } = require('../dist/database/connection-lifecycle');
const { AuthEmailQueue, AuthEmailWorker } = require('../dist/modules/auth/auth-email-worker');
const { MailTransport } = require('../dist/modules/auth/mail');

async function until(check, label, timeout = 20000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (await check()) return;
    await delay(100);
  }
  throw new Error('Timeout waiting for ' + label);
}

// Only the test client's loopback path is interrupted. Never stop or reconfigure MongoDB.
async function gate() {
  let online = false;
  const sockets = new Set();
  const server = net.createServer(client => {
    client.on('error', () => client.destroy());
    if (!online) return client.destroy();
    const upstream = net.connect(27017, '127.0.0.1');
    upstream.on('error', () => upstream.destroy());
    for (const socket of [client, upstream]) {
      sockets.add(socket);
      socket.once('close', () => { sockets.delete(socket); client.destroy(); upstream.destroy(); });
    }
    client.pipe(upstream).pipe(client);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  function disconnect() { online = false; for (const socket of sockets) socket.destroy(); }
  return {
    uri: approvedMigrationUri(direct.replace(':27017/', ':' + server.address().port + '/'), name),
    connect: () => { online = true; }, disconnect,
    close: async () => { disconnect(); server.close(); await once(server, 'close'); },
  };
}

test('cold start, failed mutation, two primary interruptions and lease recovery on a single app', async () => {
  expect((await localMigration('dry-run', approvedMigrationUri(direct, name), name)).blockers).toEqual([]);
  expect((await localMigration('apply', direct, name)).blockers).toEqual([]);
  const proxy = await gate();
  const transport = { send: jest.fn().mockResolvedValue(undefined) };
  const config = readConfig({ ...env, MONGODB_URI: proxy.uri, EMAIL_WORKER_ENABLED: 'true',
    EMAIL_WORKER_POLL_SECONDS: '1', EMAIL_WORKER_LEASE_SECONDS: '4', EMAIL_WORKER_SMTP_TIMEOUT_SECONDS: '1' });
  let app;
  try {
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(pointpalConfig.KEY).useValue(config)
      .overrideProvider(MailTransport).useValue(transport).compile();
    app = module.createNestApplication({ logger: false });
    configureApp(app);
    const db = app.get(DatabaseLifecycle), conn = db.connection;
    const worker = app.get(AuthEmailWorker), queue = app.get(AuthEmailQueue);
    const original = queue.claim.bind(queue);
    const sweep = jest.spyOn(queue, 'sweep'), claim = jest.spyOn(queue, 'claim');
    const failedClient = conn.getClient(), model = conn.model('outbox');
    const open = jest.spyOn(conn, 'openUri');
    const log = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
    await app.init();
    const http = request(app.getHttpServer());
    const ready = () => http.get('/api/v1/health/ready');
    const live = () => http.get('/api/v1/health').expect(200);
    const failed = signupInput();
    await live();
    await ready().expect(503);
    await http.get('/api/v1/auth/profile').expect(401);
    const rejection = await http.post('/api/v1/auth/signup?ignored=private').send(failed).expect(503);
    expect(rejection.body).toEqual({ code: 'DATABASE_NOT_READY', message: 'Database unavailable',
      correlationId: rejection.headers['x-correlation-id'] });
    const line = log.mock.calls.find(([s]) => s.includes(rejection.body.correlationId))[0];
    expect(JSON.parse(line)).toMatchObject({ route: '/api/v1/auth/signup', category: 'disconnected',
      method: 'POST', databaseAvailable: false, transaction: 'not-applicable', durationMs: expect.any(Number) });
    expect(line).not.toMatch(/private|example\.test|synthetic/i);
    await until(() => conn.readyState === 0, 'rejected first open');
    expect(sweep).not.toHaveBeenCalled();
    expect(claim).not.toHaveBeenCalled();
    proxy.connect();
    await until(() => db.available, 'initial recovery');
    await ready().expect(200);
    const client = conn.getClient();
    expect(client).not.toBe(failedClient);
    const listeners = client.listenerCount('serverDescriptionChanged');
    const pools = jest.fn();
    client.on('connectionPoolCreated', pools);
    const attempts = open.mock.calls.length;
    expect(attempts).toBeGreaterThan(0);
    const findFailed = () => conn.db.collection('users').countDocuments({ emailNormalized: failed.email.trim().toLowerCase() });
    expect(await findFailed()).toBe(0);
    await until(() => sweep.mock.calls.length, 'resumed poll');
    const leases = [];
    claim.mockImplementation(async () => {
      const job = await original();
      if (job && job.payload.recipient.toLowerCase() === recipient) {
        leases.push(job);
        if (leases.length === 1) {
          proxy.disconnect();
          await until(() => !db.available, 'lost connection after claim');
        }
      }
      return job;
    });
    const accepted = signupInput(), recipient = accepted.email.trim().toLowerCase();
    await http.post('/api/v1/auth/signup').send(accepted).expect(200);
    await until(() => leases.length === 1 && !db.available, 'interruption after first lease');
    await live();
    await ready().expect(503);
    const polls = sweep.mock.calls.length;
    await delay(1200);
    expect(sweep.mock.calls.length).toBe(polls);
    expect(transport.send).not.toHaveBeenCalled();
    proxy.connect();
    await until(() => db.available, 'driver recovery');
    await ready().expect(200);
    const job = () => conn.db.collection('outbox').findOne({ _id: leases[0]._id });
    await until(async () => (await job()).status === 'done', 'expired lease reclaimed');
    expect(leases).toHaveLength(2);
    expect(leases[0].leaseId).not.toBe(leases[1].leaseId);
    expect(await queue.settle(leases[0], 'obsolete')).toBe(false);
    expect((await job()).deliverySecret).toBeUndefined();
    expect(transport.send).toHaveBeenCalledTimes(1);
    proxy.disconnect();
    await until(() => !db.available, 'second interruption');
    await live();
    await ready().expect(503);
    proxy.connect();
    await until(() => db.available, 'second recovery');
    await ready().expect(200);
    await Promise.all([worker.runOnce(), worker.runOnce()]);
    expect(await findFailed()).toBe(0);
    expect(transport.send).toHaveBeenCalledTimes(1);
    expect(conn.model('outbox')).toBe(model);
    expect(conn.getClient()).toBe(client);
    expect(client.listenerCount('serverDescriptionChanged')).toBe(listeners);
    expect(open).toHaveBeenCalledTimes(attempts);
    expect(pools).not.toHaveBeenCalled();
  } finally {
    jest.restoreAllMocks();
    try { await app?.close(); } finally { await proxy.close(); }
  }
}, 100000);
