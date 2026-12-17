require('reflect-metadata');
const { Connection, Error: MongooseError, mongo } = require('mongoose');
const { Logger } = require('@nestjs/common');
const { DatabaseLifecycle, retryDelay } = require('../dist/database/connection-lifecycle');
const { Transactions } = require('../dist/database/database.module');
const { failureDiagnostics, WarningWindow, requestDiagnostics } = require('../dist/common/failure-diagnostics');
const { ApiErrorFilter } = require('../dist/common/http');
const { testConfig } = require('./config-fixture.cjs');

afterEach(() => { jest.useRealTimers(); jest.restoreAllMocks(); });

test('exponential retry bounds, signed jitter and permanent cap', () => {
  expect([1,2,3,4,5,6,70].map(i => retryDelay(i, 0.5))).toEqual([1000,2000,4000,8000,16000,30000,30000]);
  expect([0,1].map(r => retryDelay(1,r))).toEqual([800,1200]);
  expect([0,1].map(r => retryDelay(70,r))).toEqual([24000,30000]);
});

test('one pending initial attempt, one timer, cancellation and no retry after shutdown', async () => {
  jest.useFakeTimers({ doNotFake: ['setImmediate'] });
  jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
  let reject;
  const open = jest.spyOn(Connection.prototype, 'openUri').mockImplementation(() => new Promise((_, fail) => { reject = fail; }));
  const db = new DatabaseLifecycle(testConfig());
  await jest.advanceTimersByTimeAsync(60000);
  expect(open).toHaveBeenCalledTimes(1);
  expect(open.mock.calls[0][1]).toMatchObject({ serverSelectionTimeoutMS: 10000, connectTimeoutMS: 10000,
    autoIndex: false, autoCreate: false, bufferCommands: false });
  reject(new Error());
  await jest.advanceTimersByTimeAsync(1201);
  expect(open).toHaveBeenCalledTimes(2);
  expect(db.connection.listenerCount('disconnected')).toBe(1);
  reject(new Error());
  await jest.advanceTimersByTimeAsync(0);
  await db.onModuleDestroy();
  await jest.advanceTimersByTimeAsync(60000);
  expect(open).toHaveBeenCalledTimes(2);
  await db.onApplicationShutdown();
  expect(db.connection.listenerCount('disconnected')).toBe(0);
});

test('shutdown drains the in-flight attempt without scheduling another open', async () => {
  jest.useFakeTimers({ doNotFake: ['setImmediate'] });
  let reject;
  const open = jest.spyOn(Connection.prototype, 'openUri').mockImplementation(() => new Promise((_, fail) => { reject = fail; }));
  const db = new DatabaseLifecycle(testConfig());
  const closing = db.onModuleDestroy();
  reject(new Error('sensitive'));
  await closing;
  await jest.advanceTimersByTimeAsync(60000);
  expect(open).toHaveBeenCalledTimes(1);
  await db.onApplicationShutdown();
});

test.each([['ENOTFOUND','dns'],['ECONNRESET','tcp'],['ERR_SSL_TLSV1_ALERT_INTERNAL_ERROR','tls']])(
  'selection cause chain with %s, cycle, safe labels and sensitive payload', (code,category) => {
    const leaf = Object.assign(new Error('private'), { code });
    const network = new mongo.MongoNetworkError('private', { cause: leaf });
    network.addErrorLabel('RetryableWriteError');
    network.addErrorLabel('private');
    const outer = new MongooseError.MongooseServerSelectionError('private');
    outer.reason = { servers: new Map([['private', { error: network }]]) };
    leaf.cause = outer;
    const result = failureDiagnostics(outer);
    expect(result).toMatchObject({ category, unavailable: true, labels: ['RetryableWriteError'] });
    expect(JSON.stringify(result)).not.toContain('private');
  });

test('authentication, pool, server selection, disconnected buffer guard and unknown errors', () => {
  expect(failureDiagnostics(new mongo.MongoServerError({ code: 18 }))).toMatchObject({
    category: 'authentication', mongoCode: 18, unavailable: false });
  class Pool extends mongo.MongoNetworkError { get name() { return 'MongoPoolClearedError'; } }
  expect(failureDiagnostics(new Pool('detail')).category).toBe('pool');
  expect(failureDiagnostics(new mongo.MongoServerSelectionError('private', {})).category).toBe('server-selection');
  const guard = new MongooseError('Cannot call `test.find()` before initial connection is complete if `bufferCommands = false`.');
  expect(failureDiagnostics(guard)).toMatchObject({ category: 'disconnected', unavailable: true });
  expect(failureDiagnostics(new MongooseError('unknown')).category).toBe('unclassified');
  expect(failureDiagnostics(new Error('not database', { cause: Object.assign(new Error(), { code: 'ECONNRESET' }) })).unavailable).toBe(false);
  expect(failureDiagnostics(null).category).toBe('unclassified');
});

test('repeated outage warnings aggregate and transitions remain visible', () => {
  const window = new WarningWindow();
  expect(window.record('network', 0)).toEqual({ suppressed: 0 });
  expect(window.record('network', 999)).toBeUndefined();
  expect(window.record('network', 60000)).toEqual({ suppressed: 1 });
  expect(window.record('tls', 60001)).toEqual({ suppressed: 0 });
});

test('request-local transaction outcome follows coordinator completion, callback abort or ambiguous commit', async () => {
  const state = { transaction: 'not-applicable' };
  const failure = new mongo.MongoNetworkError('private');
  failure.addErrorLabel('UnknownTransactionCommitResult');
  const conn = { readyState: 1, transaction: async fn => fn({}) };
  const tx = new Transactions(conn);
  await requestDiagnostics.run(state, async () => {
    await tx.run(async () => 1);
    expect(state.transaction).toBe('committed');
    await expect(tx.run(async () => { throw new Error('rollback'); })).rejects.toThrow('rollback');
    expect(state.transaction).toBe('aborted');
    conn.transaction = async fn => { await fn({}); throw failure; };
    const work = jest.fn().mockResolvedValue(null);
    await expect(tx.run(work)).rejects.toBe(failure);
    expect(work).toHaveBeenCalledTimes(1);
    expect(state.transaction).toBe('unknown');
  });
  expect(requestDiagnostics.getStore()).toBeUndefined();
});

test('ambiguous commits keep the generic 500 envelope and only allowlisted diagnostic fields', () => {
  const error = new mongo.MongoNetworkError('private');
  error.addErrorLabel('UnknownTransactionCommitResult');
  error.addErrorLabel('private');
  const request = { method: 'PATCH', route: { path: '/api/v1/auth/profile' },
    url: 'private', headers: { cookie: 'private' }, params: { id: 'private' },
    body: { password: 'private', gstin: 'private', deliverySecret: 'private' },
    pointpal: { correlationId: 'ref', startedAt: performance.now() } };
  const json = jest.fn(), status = jest.fn(() => ({ json }));
  const log = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
  new ApiErrorFilter({ available: true }).catch(error, {
    switchToHttp: () => ({ getRequest: () => request, getResponse: () => ({ status }) }),
  });
  expect(status).toHaveBeenCalledWith(500);
  expect(json).toHaveBeenCalledWith({ code: 'INTERNAL_ERROR', message: 'Internal server error', correlationId: 'ref' });
  expect(JSON.parse(log.mock.calls[0][0])).toMatchObject({ method: 'PATCH', route: request.route.path,
    transaction: 'unknown', labels: ['UnknownTransactionCommitResult'], category: 'network' });
  expect(log.mock.calls[0][0]).not.toContain('private');
});
