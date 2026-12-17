const { randomUUID } = require('node:crypto');
const { testEnv } = require('./config-fixture.cjs');
const guards = require('../dist/database/atlas/guards');
const { operations, ids, ledger } = require('../dist/database/atlas/plan');
const { failure, run } = require('../dist/database/atlas/cli');
const mode = '--atlas-sandbox';
const approval = '--confirm=pointpal_sandbox';
const env = { ...testEnv(), NODE_ENV: 'development' };
env.MONGODB_URI = env.MONGODB_URI.replace('pointpal_test', 'pointpal_dev');

afterEach(() => jest.restoreAllMocks());

test('runtime excludes migration credentials and tests do not load the developer environment', () => {
  const { execFileSync } = require('node:child_process');
  const result = execFileSync(process.execPath, ['-e', [
    "require('./dist/config/runtime-env')",
    "console.log(Boolean(process.env.MONGODB_URI || process.env.ATLAS_MIGRATION_URI))",
  ].join(';')], { env: { NODE_ENV: 'test', ATLAS_MIGRATION_URI: randomUUID() }, encoding: 'utf8' });
  expect(result.trim()).toBe('false');
});

test('commands require development, explicit mode, and confirmation only for apply', () => {
  const args = [mode, 'apply', approval];
  for (const bad of [[], ['apply'], [mode, 'apply'], [mode, 'apply', '--confirm=test'], [mode, 'verify', approval]]) {
    expect(() => guards.execution(bad, env)).toThrow();
  }
  for (const override of [{ NODE_ENV: 'production' }, { NODE_ENV: 'test' }, { CI: 'true' },
    { JEST_WORKER_ID: '1' }, { NODE_TLS_REJECT_UNAUTHORIZED: '0' }]) {
    expect(() => guards.execution(args, { ...env, ...override })).toThrow('environment');
  }
  expect(guards.execution(args, env)).toBe('apply');
});

test('wrong target, missing path, unsafe TLS, unknown SRV, admin and runtime are rejected before connection', () => {
  const prefix = 'mongodb+srv://' + guards.identities.migration + ':' + randomUUID() + '@sandbox.fixture.mongodb.net/';
  const validShape = prefix + guards.database;
  expect(() => guards.clientFor(validShape, 'migration')).toThrow('host-pin');
  for (const value of [undefined, prefix, prefix + 'test', prefix + 'production', validShape + '?tls=false',
    validShape + '?tlsAllowInvalidCertificates=true', validShape + '?tlsAllowInvalidHostnames=true',
    validShape.replace(guards.identities.migration, 'admin'),
    validShape.replace(guards.identities.migration, guards.identities.runtime)]) {
    expect(() => guards.clientFor(value, 'migration')).toThrow('migration-uri');
  }
  const secret = randomUUID();
  expect(JSON.stringify(failure(new Error(secret)))).not.toContain(secret);
});

const grants = ['changeStream', 'cleanupStructuredEncryptionData', 'collStats', 'compactStructuredEncryptionData',
  'convertToCapped', 'createCollection', 'createIndex', 'createSearchIndexes', 'dbHash', 'dbStats', 'dropCollection',
  'dropIndex', 'dropSearchIndex', 'find', 'insert', 'killCursors', 'listCollections', 'listIndexes', 'listSearchIndexes',
  'planCacheRead', 'remove', 'renameCollectionSameDB', 'update', 'updateSearchIndex'];
function info(kind) {
  const grant = (collection, actions) => ({ resource: { db: guards.database, collection }, actions });
  return {
    authenticatedUsers: [{ user: guards.identities[kind], db: 'admin' }],
    authenticatedUserRoles: [{ role: kind === 'runtime' ? 'sandbox_dev_user' : 'sandbox_migration_role' }],
    authenticatedUserPrivileges: [grant('', [...grants]), ...(kind === 'runtime' ? [] :
      guards.modified.map(name => grant(name, ['collMod'])))],
  };
}
test('only the exact confirmed migration username is accepted in the URI and authenticated session', () => {
  const expected = 'pointpal-migration-user';
  expect(guards.identities).toEqual({ runtime: 'pointpal_sandbox_user', migration: expected });
  const makeUri = user => 'mongodb+srv://' + user + ':' + randomUUID() + '@sandbox.fixture.mongodb.net/pointpal_sandbox';
  expect(() => guards.clientFor(makeUri(expected), 'migration')).toThrow('host-pin');
  for (const other of ['pointpal_sandbox_migrator', expected.toUpperCase(), expected + '-other', 'pointpal_sandbox_user']) {
    expect(() => guards.clientFor(makeUri(other), 'migration')).toThrow('migration-uri');
    const data = info('migration');
    data.authenticatedUsers[0].user = other;
    expect(() => guards.checkPermissions(data, 'migration')).toThrow('migration-identity');
  }
});

test('both identities and every resource are verified, including collMod scope', () => {
  expect(guards.modified).toEqual(['users', 'authTokens', 'outbox', 'refreshSessions', 'settings', 'outlets']);
  const wrongRole = info('migration');
  wrongRole.authenticatedUserRoles[0].role = 'sandbox_dev_user';
  expect(() => guards.checkPermissions(wrongRole, 'migration')).toThrow('migration-identity');
  for (const kind of ['runtime', 'migration']) guards.checkPermissions(info(kind), kind);
  for (const change of [
    rights => rights.pop(),
    rights => rights[0].actions.splice(grants.indexOf('createIndex'), 1),
    rights => rights[0].actions.push('collMod'),
    rights => rights[1].resource.collection = 'invoices',
    rights => rights[0].resource.db = 'admin',
    rights => rights[0].resource.cluster = true,
    rights => rights[0].actions.push('bypassDocumentValidation'),
  ]) {
    const data = info('migration');
    change(data.authenticatedUserPrivileges);
    expect(() => guards.checkPermissions(data, 'migration')).toThrow();
  }
  const runtime = info('runtime');
  runtime.authenticatedUserPrivileges.push(info('migration').authenticatedUserPrivileges[1]);
  expect(() => guards.checkPermissions(runtime, 'runtime')).toThrow('collMod-scope');
});

// No socket, environment file or migration secret. Exercise the real command orchestration.
function fixture() {
  const objects = new Map(), events = [], writes = [];
  const db = {
    databaseName: guards.database,
    listCollections: () => ({ toArray: async () => [...objects].map(([name,c]) => ({ name, type: 'collection', options: c.options })) }),
    async createCollection(name, options = {}) {
      if (objects.has(name)) throw Error('duplicate');
      writes.push(name);
      objects.set(name, { options, rows: [], indexes: [{ v: 2, key: { _id: 1 }, name: '_id_' }] });
    },
    collection(name) {
      const data = objects.get(name);
      return {
        find: () => ({ sort: () => ({ limit: () => ({ toArray: async () => [...data.rows] }) }) }),
        findOne: async () => data.rows[0],
        indexes: async () => data.indexes,
        async insertOne(row) {
          if (data.rows.some(r => r._id === row._id)) throw Error('contended');
          writes.push(row._id);
          data.rows.push(row);
        },
        async deleteOne(filter) {
          const i = data.rows.findIndex(r => r._id === filter._id && r.owner && r.owner === filter.owner);
          if (i < 0) throw Error('wrong owner');
          data.rows.splice(i, 1);
          return { deletedCount: 1 };
        },
        async createIndexes([index]) {
          writes.push(index.name);
          data.indexes.push({ v: 2, ...index });
        },
      };
    },
    async command({ collMod, writeConcern, ...options }) {
      if (db.fail === collMod) throw Error('interrupted');
      writes.push(collMod);
      objects.get(collMod).options = options;
    },
  };
  jest.spyOn(guards, 'clientFor').mockImplementation((_, kind) => ({
    options: { credentials: { password: randomUUID() } }, connect: async () => {}, close: async () => {},
    db: () => ({ ...db, command: async cmd => cmd.hello ?
      { isWritablePrimary: true, setName: 'fixture', hosts: [1,2,3], logicalSessionTimeoutMinutes: 30 } :
      cmd.connectionStatus ? { authInfo: info(kind) } : db.command(cmd) }),
  }));
  const invoke = cmd => run([mode, cmd, ...(cmd === 'apply' ? [approval] : [])], env, e => events.push(e));
  return { objects, events, writes, invoke, db };
}
test('status, preflight and dry-run never mutate. Apply orders 001–005 exactly once', async () => {
  const f = fixture();
  for (const cmd of ['status', 'preflight', 'dry-run']) await f.invoke(cmd);
  expect(f.writes).toEqual([]);
  expect(f.events.at(-1).steps).toHaveLength(99);
  expect(operations.filter(o => o.action === 'record').map(o => o.name)).toEqual(ids);
  await f.invoke('apply');
  expect(f.events.at(-1)).toMatchObject({ application: 28, automatic: 29, secondary: 57, indexes: 86,
    validators: 9, applied: ids, pending: 0, runtimeRead: true });
  const before = [...f.writes];
  await f.invoke('verify');
  await f.invoke('apply');
  await f.invoke('dry-run');
  expect(f.events.at(-1).pending).toBe(0);
  expect(f.writes).toEqual(before);
});
test('an interrupted validator change resumes only its verified prefix', async () => {
  const f = fixture();
  f.db.fail = 'outbox';
  await expect(f.invoke('apply')).rejects.toThrow('interrupted');
  expect(f.objects.get(ledger).rows.map(r => r._id)).toEqual([ids[0]]);
  delete f.db.fail;
  await f.invoke('dry-run');
  expect(f.events.at(-1).steps[0]).toBe('collMod outbox');
  await f.invoke('apply');
  expect(f.events.at(-1).pending).toBe(0);
});
test('simultaneous runners cannot share a lock or remove a foreign lock', async () => {
  const f = fixture();
  await f.db.createCollection(ledger);
  const results = await Promise.allSettled([f.invoke('apply'), f.invoke('apply')]);
  expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
  f.objects.get(ledger).rows.push({ _id: '_atlasInitialization', owner: randomUUID() });
  await expect(f.invoke('apply')).rejects.toThrow('locked');
  expect(f.objects.get(ledger).rows).toHaveLength(6);
});
test.each(['index', 'ttl', 'partial', 'key order', 'validator', 'options', 'ledger', 'data', 'unknown'])(
  'rejects %s drift before writes', async type => {
    const f = fixture();
    await f.invoke('apply');
    const obj = n => f.objects.get(n);
    if (type === 'index') obj('users').indexes[1].unique = false;
    if (type === 'ttl') obj('authTokens').indexes[2].expireAfterSeconds = 30;
    if (type === 'partial') delete obj('invoices').indexes[1].partialFilterExpression;
    if (type === 'key order') obj('memberships').indexes[1].key = { userId: 1, tenantId: 1 };
    if (type === 'validator') obj('users').options = { ...obj('users').options, validator: {} };
    if (type === 'options') obj('outlets').options = { ...obj('outlets').options, validationAction: 'warn' };
    if (type === 'ledger') obj(ledger).rows.splice(1, 1);
    if (type === 'data') obj('tenants').rows.push({});
    if (type === 'unknown') await f.db.createCollection('unexpected');
    const n = f.writes.length;
    await expect(f.invoke('apply')).rejects.toThrow();
    expect(f.writes).toHaveLength(n);
  });
