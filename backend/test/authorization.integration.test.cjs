require('reflect-metadata');
const { randomUUID } = require('node:crypto');
const { Test } = require('@nestjs/testing');
const { Body, Controller, Get, Param, Patch, Post, Query } = require('@nestjs/common');
const { getConnectionToken, InjectConnection, getModelToken } = require('@nestjs/mongoose');
const { Types, Schema } = require('mongoose');
const request = require('supertest');
const { testEnv } = require('./config-fixture.cjs');
const { databaseReady } = require('./ready.cjs');
const { signupInput, completionInput } = require('./registration-fixture.cjs');
const database = 'pointpal_test_authorization';
const env = testEnv();
Object.assign(process.env, env, { EMAIL_WORKER_BATCH_SIZE: '1', RATE_VERIFY_IP_LIMIT: '100', RATE_LOGIN_IP_LIMIT: '100',
  MONGODB_URI: env.MONGODB_URI.replace('/pointpal_test?', '/' + database + '?') });
const { AppModule } = require('../dist/app.module');
const { configureApp } = require('../dist/main');
const { localMigration, approvedMigrationUri } = require('../dist/database/migrations/migrate');
const { TenantRepository } = require('../dist/database/tenant-repository');
const { Transactions } = require('../dist/database/database.module');
const { AuthenticatedOnly, BusinessPermissions, CurrentAuth, Permission } = require('../dist/common/authorization-policy');
const { SignupService, normalizeEmail } = require('../dist/modules/auth/signup.service');
const { VerificationService } = require('../dist/modules/auth/verification.service');
const { AuthEmailWorker } = require('../dist/modules/auth/auth-email-worker');
const { AccessTokenService, DeliveryEncryption } = require('../dist/modules/auth/security');
const { SessionIdentity } = require('../dist/modules/auth/session-identity');

const uri = approvedMigrationUri(process.env.MONGODB_URI, database);
const collectionOptions = { autoCreate: false, autoIndex: false };
const tenantSchema = new Schema({
  tenantId: Schema.Types.ObjectId, name: String,
}, { ...collectionOptions, collection: '_testAuthTenant' });
const outletSchema = new Schema({
  tenantId: Schema.Types.ObjectId, outletId: Schema.Types.ObjectId, name: String,
  relatedId: Schema.Types.ObjectId, active: Boolean, money: Schema.Types.BigInt, quantity: Schema.Types.Decimal128,
}, { ...collectionOptions, collection: '_testAuthOutlet' });

class Probe {
  constructor(connection) {
    this.transactions = new Transactions(connection);
    this.masters = new TenantRepository(connection.model('TestTenantScope', tenantSchema), {
      scope: 'tenant', read: ['name'], write: ['name'], filter: ['name'],
    });
    this.outlets = new TenantRepository(connection.model('TestOutletScope', outletSchema), {
      scope: 'outlet', read: ['name', 'relatedId', 'active', 'money', 'quantity'],
      write: ['name', 'relatedId', 'active', 'money', 'quantity'], filter: ['name', 'active'], references: { relatedId: this.masters },
    });
  }
  account(actor) { return { tenantId: actor.tenantId, outletId: actor.outletId, correlationId: actor.correlationId, frozen: Object.isFrozen(actor) }; }
  missing() { return { forbiddenFixture: true }; }
  missingPermission() { return { forbiddenFixture: true }; }
  list(actor, query) { return this.outlets.list(actor, query); }
  get(actor, id) { return this.outlets.require(actor, id); }
  update(actor, id, body) { return this.transactions.run(session => this.outlets.update(actor, id, body, session)); }
  archive(actor, id) { return this.outlets.update(actor, id, { active: false }); }
  async create(actor, body) {
    return this.transactions.run(async session => {
      return this.outlets.create(actor, body, session);
    });
  }
  bulk(actor, body) { return this.transactions.run(session => this.outlets.bulkUpdate(actor, body, session)); }
  async summary(actor) {
    return {
      count: await this.outlets.count(actor),
      masterCount: await this.masters.count(actor),
      joined: await this.outlets.listWithRelated(actor, 'relatedId', this.masters, 'related'),
      groups: await this.outlets.countBy(actor, 'name'),
    };
  }
}
Controller('_authorization-probe')(Probe);
InjectConnection()(Probe, undefined, 0);
function method(route, methodName, rule, ...parameters) {
  const prototype = Probe.prototype, descriptor = Object.getOwnPropertyDescriptor(prototype, methodName);
  route(prototype, methodName, descriptor);
  if (rule) rule(prototype, methodName, descriptor);
  parameters.forEach((parameter, index) => parameter(prototype, methodName, index));
}
method(Get('account'), 'account', AuthenticatedOnly('account'), CurrentAuth());
method(Get('missing'), 'missing', null);
method(Get('forbidden'), 'missingPermission', BusinessPermissions('unknown:read'));
method(Get('records'), 'list', BusinessPermissions(Permission.ProductsRead), CurrentAuth(), Query());
method(Get('records/:id'), 'get', BusinessPermissions(Permission.ProductsRead), CurrentAuth(), Param('id'));
method(Patch('records/:id'), 'update', BusinessPermissions(Permission.ProductsWrite), CurrentAuth(), Param('id'), Body());
method(Post('archive/:id'), 'archive', BusinessPermissions(Permission.ProductsWrite), CurrentAuth(), Param('id'));
method(Post('records'), 'create', BusinessPermissions(Permission.ProductsWrite), CurrentAuth(), Body());
method(Post('bulk'), 'bulk', BusinessPermissions(Permission.ProductsWrite), CurrentAuth(), Body());
method(Get('summary'), 'summary', BusinessPermissions(Permission.ProductsRead), CurrentAuth());

let app, db, a, b;
const collection = name => db.collection(name);
const auth = { Origin: env.TRUSTED_BROWSER_ORIGIN, 'X-PointPal-CSRF': '1' };
const http = () => request(app.getHttpServer());
const onboarding = (method, account) => {
  const req = method === 'GET' ? http().get('/api/v1/auth/onboarding') : http().post('/api/v1/auth/onboarding/complete');
  return account ? req.set('Authorization', 'Bearer ' + account.jwt) : req;
};
const probe = (verb, path, account) => {
  const req = http()[verb]('/api/v1/_authorization-probe/' + path);
  return account ? req.set('Authorization', 'Bearer ' + account.jwt) : req;
};
function login(account) {
  return http().post('/api/v1/auth/login').set(auth).send({ email: account.input.email, password: account.input.password }).expect(200);
}
async function mailpitToken(email) {
  const inbox = await fetch('http://127.0.0.1:8025/api/v1/messages', { signal: AbortSignal.timeout(3000) });
  if (!inbox.ok) throw new Error('Mailpit inbox unavailable');
  const { messages } = await inbox.json();
  const message = messages.find(item => item.Subject === 'Verify your PointPal email address'
    && item.To.some(recipient => normalizeEmail(recipient.Address) === normalizeEmail(email)));
  if (!message) throw new Error('Expected synthetic verification message');
  const detail = await fetch('http://127.0.0.1:8025/api/v1/message/' + encodeURIComponent(message.ID), { signal: AbortSignal.timeout(3000) });
  const mail = await detail.json();
  const link = mail.Text.match(/https?:\/\/[^\s]+#[^\s]+/);
  if (!link) throw new Error('Expected fragment-based verification link');
  return new URLSearchParams(new URL(link[0]).hash.slice(1)).get('token');
}

async function account(viaMailpit = false) {
  const input = signupInput();
  if (viaMailpit) await http().post('/api/v1/auth/signup').send(input).expect(200);
  else await app.get(SignupService).signup(input, randomUUID());
  const user = await collection('users').findOne({ emailNormalized: normalizeEmail(input.email) });
  const tenant = await collection('tenants').findOne({ ownerId: user._id });
  const outlet = await collection('outlets').findOne({ tenantId: tenant._id });
  const job = await collection('outbox').findOne({ aggregateId: user._id, eventType: 'auth.verify' });
  let token;
  if (viaMailpit) {
    await collection('outbox').updateOne({ _id: job._id }, { $set: { nextAttemptAt: new Date(0) } });
    await app.get(AuthEmailWorker).runOnce();
    token = await mailpitToken(input.email);
  } else {
    token = app.get(DeliveryEncryption).decrypt(job.deliverySecret, String(job._id));
  }
  await http().post('/api/v1/auth/verify-email').send({ token }).expect(200);
  const result = await login({ input });
  return { input, user, tenant, outlet, jwt: result.body.accessToken, cookie: result.headers['set-cookie'][0].split(';')[0] };
}
async function finish(account) {
  const status = await onboarding('GET', account).expect(200).expect('Cache-Control', 'no-store');
  return onboarding('POST', account).send(completionInput(status.body.version)).expect(200);
}
beforeAll(async () => {
  const migrated = await localMigration('apply', uri, database);
  expect(migrated.blockers).toEqual([]);
  const module = await Test.createTestingModule({ imports: [AppModule], controllers: [Probe] }).compile();
  app = module.createNestApplication({ logger: false });
  configureApp(app);
  await app.init();
  await databaseReady(app);
  const connection = app.get(getConnectionToken());
  db = connection.db;
  if (db.databaseName !== database) throw new Error('Expected guarded authorization database');
  for (const name of ['_testAuthTenant', '_testAuthOutlet']) {
    await db.createCollection(name).catch(error => { if (error.code !== 48) throw error; });
  }
  a = await account(true);
  b = await account();
});
afterEach(() => jest.restoreAllMocks());
afterAll(async () => { await app?.close(); });

test('Bearer owner reads incomplete onboarding and cannot use an ordinary business operation until completion', async () => {
  await onboarding('GET').expect(401);
  await onboarding('GET', { jwt: 'not-a-jwt' }).expect(401);
  const status = await onboarding('GET', a).expect(200).expect('Cache-Control', 'no-store');
  expect(status.body.onboardingStatus).toBe('incomplete');
  expect(status.body.setup.states).toHaveLength(36);
  expect(new Set(status.body.setup.states.map(state => state.code)).size).toBe(36);
  expect(status.body.setup.states).toContainEqual({ code: '33', name: 'Tamil Nadu' });
  expect(status.body.setup).toMatchObject({ outletName: 'Main Outlet', invoiceSeries: 'INV', creditSeries: 'CN' });
  expect(status.body.setup).not.toHaveProperty('address');
  expect(status.body.setup).not.toHaveProperty('tenantId');
  const withoutPin = completionInput(status.body.version);
  delete withoutPin.outletAddress.postalCode;
  await onboarding('POST', a).send(withoutPin).expect(400);
  const denied = await probe('get', 'records', a).expect(403);
  expect(denied.body.code).toBe('ONBOARDING_REQUIRED');
  expect(typeof denied.body.correlationId).toBe('string');
  await probe('get', 'account', a).expect(200);
  await probe('get', 'missing', a).expect(403);
  await probe('get', 'forbidden', a).expect(403);
  await onboarding('POST', a).send({ ...completionInput(status.body.version), tenantId: String(b.tenant._id) }).expect(400);
  await finish(a);
  await finish(b);
  await probe('get', 'records', a).expect(200);
  const scoped = { tenantId: a.tenant._id };
  expect(await collection('settings').findOne(scoped)).toMatchObject({ legalName: completionInput().legalName });
  expect(await collection('outlets').findOne({ ...scoped, _id: a.outlet._id })).toMatchObject({ address: completionInput().outletAddress });
  expect(await collection('tenants').findOne({ _id: a.tenant._id })).toMatchObject({ onboardingStatus: 'complete' });
});

test('cross-tenant and cross-outlet reads, writes, archive, filters and relationships are isolated', async () => {
  const aMaster = await collection('_testAuthTenant').insertOne({ tenantId: a.tenant._id, name: 'Synthetic owner A' });
  const bMaster = await collection('_testAuthTenant').insertOne({ tenantId: b.tenant._id, name: 'Synthetic owner B' });
  const bRecord = await collection('_testAuthOutlet').insertOne({ tenantId: b.tenant._id, outletId: b.outlet._id, name: 'Synthetic restricted', active: true });
  const otherOutlet = await collection('_testAuthOutlet').insertOne({ tenantId: a.tenant._id, outletId: new Types.ObjectId(), name: 'Synthetic wrong outlet' });
  const malformedJoin = await collection('_testAuthOutlet').insertOne({
    tenantId: a.tenant._id, outletId: a.outlet._id, name: 'Synthetic malformed join', relatedId: bMaster.insertedId,
  });
  for (const id of [bRecord.insertedId, otherOutlet.insertedId]) {
    await probe('get', 'records/' + id, a).expect(404);
    await probe('patch', 'records/' + id, a).send({ name: 'attempted overwrite' }).expect(404);
    await probe('post', 'archive/' + id, a).expect(404);
  }
  await probe('get', 'records/bad-id', a).expect(400);
  await probe('get', 'records', a).query({ tenantId: String(b.tenant._id) }).expect(400);
  await probe('get', 'records', a).query({ outletId: String(b.outlet._id) }).expect(400);
  await probe('post', 'records', a).send({ name: 'bad', tenantId: String(b.tenant._id) }).expect(400);
  await probe('post', 'records', a).send({ name: 'bad', relatedId: String(bMaster.insertedId) }).expect(404);
  const created = await probe('post', 'records', a).send({ name: 'Synthetic owned', relatedId: String(aMaster.insertedId), active: true }).expect(201);
  expect(await collection('_testAuthOutlet').findOne({ _id: new Types.ObjectId(created.body._id) }))
    .toMatchObject({ tenantId: a.tenant._id, outletId: a.outlet._id });
  await probe('patch', 'records/' + created.body._id, a).send({ relatedId: String(bMaster.insertedId) }).expect(404);
  const summary = await probe('get', 'summary', a).expect(200);
  expect(summary.body.count).toBe(2);
  expect(summary.body.masterCount).toBe(1);
  expect(summary.body.joined.find(row => row._id === created.body._id).related.map(r => r.name)).toEqual(['Synthetic owner A']);
  expect(summary.body.joined.find(row => row._id === String(malformedJoin.insertedId)).related).toEqual([]);
  expect(summary.body.groups.map(row => row._id).sort()).toEqual(['Synthetic malformed join', 'Synthetic owned']);
  await probe('post', 'bulk', a).send([
    { id: created.body._id, fields: { name: 'should roll back' } },
    { id: String(bRecord.insertedId), fields: { name: 'should not apply' } },
  ]).expect(404);
  expect((await probe('get', 'records/' + created.body._id, a).expect(200)).body.name).toBe('Synthetic owned');
  await probe('post', 'archive/' + created.body._id, a).expect(201);
  expect((await probe('get', 'records/' + created.body._id, a).expect(200)).body.active).toBe(false);
  expect((await probe('get', 'records/' + bRecord.insertedId, b).expect(200)).body.active).toBe(true);
  await collection('_testAuthOutlet').updateOne({ _id: malformedJoin.insertedId }, { $set: { relatedId: otherOutlet.insertedId } });
  const { SessionService } = require('../dist/modules/auth/session.service');
  const { authenticatedContext } = require('../dist/common/authorization-policy');
  const scoped = new TenantRepository(app.get(getConnectionToken()).model('TestOutletScope'), {
    scope: 'outlet', read: ['name', 'relatedId'], write: [], filter: [],
  });
  const actor = authenticatedContext(await app.get(SessionService).validateAccess(a.jwt), randomUUID());
  const nested = await scoped.listWithRelated(actor, 'relatedId', scoped, 'outletRelated');
  expect(nested.find(item => item._id.equals(malformedJoin.insertedId)).outletRelated).toEqual([]);
});

test('repository preserves BSON Int64 and Decimal128 without numeric conversion', async () => {
  const connection = app.get(getConnectionToken());
  const repo = new TenantRepository(connection.model('TestOutletScope'), { scope: 'outlet', read: ['name', 'money', 'quantity'], write: ['name', 'money', 'quantity'], filter: [] });
  const { SessionService } = require('../dist/modules/auth/session.service');
  const { authenticatedContext } = require('../dist/common/authorization-policy');
  const principal = await app.get(SessionService).validateAccess(a.jwt);
  const actor = authenticatedContext(principal, randomUUID());
  const amount = 9007199254740993n;
  const record = await repo.create(actor, { name: 'Synthetic precision', money: amount, quantity: Types.Decimal128.fromString('24.050000') });
  const read = await repo.require(actor, String(record._id));
  expect(read.money).toBe(amount);
  expect(read.quantity.toString()).toBe('24.050000');
});

test('actual guard rejects altered signature, expired JWT and signed tenant substitution', async () => {
  const { JwtService } = require('@nestjs/jwt');
  const { pointpalConfig } = require('../dist/config/provider');
  const config = app.get(pointpalConfig.KEY).jwt;
  const claims = app.get(AccessTokenService).verify(a.jwt);
  const jwt = new JwtService();
  const settings = { secret: config.key, issuer: config.issuer, audience: config.audience, expiresIn: 600 };
  for (const candidate of [
    jwt.sign(claims, { ...settings, expiresIn: -1 }), jwt.sign(claims, { ...settings, secret: 'synthetic wrong key' }),
    jwt.sign({ ...claims, tenant: String(b.tenant._id) }, settings), jwt.sign({ ...claims, authVersion: 0 }, settings),
  ]) await onboarding('GET', { jwt: candidate }).expect(401);
});

test.each(['users', 'memberships', 'tenants', 'outlets'])('actual guard revalidates current %s state', async table => {
  const owner = await account();
  await onboarding('GET', owner).expect(200);
  if (table === 'users') await collection(table).updateOne({ _id: owner.user._id }, { $set: { status: 'disabled' } });
  if (table === 'memberships') await collection(table).updateOne({ userId: owner.user._id }, { $set: { status: 'disabled' } });
  if (table === 'tenants') await collection(table).updateOne({ _id: owner.tenant._id }, { $set: { status: 'suspended' } });
  if (table === 'outlets') await collection(table).updateOne({ _id: owner.outlet._id }, { $set: { active: false } });
  await onboarding('GET', owner).expect(401);
});

test('concurrent onboarding has one winner and an audit failure rolls back the write', async () => {
  const owner = await account();
  const status = await onboarding('GET', owner).expect(200);
  const attempt = () => onboarding('POST', owner).send(completionInput(status.body.version));
  const audit = app.get(getModelToken('auditLogs'));
  const original = audit.prototype.save;
  const error = jest.spyOn(audit.prototype, 'save').mockImplementationOnce(function (options) {
    if (this.action === 'auth.onboarding.complete') throw new Error('synthetic audit failure');
    return original.call(this, options);
  });
  await attempt().expect(500);
  error.mockRestore();
  expect(await collection('settings').findOne({ tenantId: owner.tenant._id })).not.toHaveProperty('address');
  expect(await collection('outlets').findOne({ _id: owner.outlet._id })).not.toHaveProperty('address');
  const results = await Promise.all([attempt(), attempt()]);
  expect(results.map(result => result.status).sort()).toEqual([200, 409]);
  expect(await collection('auditLogs').countDocuments({ tenantId: owner.tenant._id, action: 'auth.onboarding.complete' })).toBe(1);
});

test.each(['logout', 'membership disablement'])('%s committed during paused onboarding invalidates the stale write', async changeType => {
  const owner = await account();
  const status = await onboarding('GET', owner).expect(200);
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
  const change = onboarding('POST', owner).send(completionInput(status.body.version)).then(result => result);
  try {
    await Promise.race([entered, change.then(() => { throw new Error('Expected authorization fence'); })]);
    if (changeType === 'logout') await http().post('/api/v1/auth/logout').set(auth).set('Cookie', owner.cookie).expect(200);
    else await collection('memberships').updateOne({ tenantId: owner.tenant._id, userId: owner.user._id }, { $set: { status: 'disabled' } });
  } finally { release(); }
  expect((await change).status).toBe(401);
  expect((await collection('tenants').findOne({ _id: owner.tenant._id })).onboardingStatus).toBe('incomplete');
});

test('parallel owners retain separate contexts, logout invalidates only that family, and other routes stay unavailable', async () => {
  const responses = await Promise.all([probe('get','account',a).expect(200), probe('get','account',b).expect(200)]);
  expect(responses.map(response => response.body.tenantId)).toEqual([String(a.tenant._id), String(b.tenant._id)]);
  expect(responses.every(response => response.body.frozen && response.body.correlationId === response.headers['x-correlation-id'])).toBe(true);
  expect(responses[0].body.correlationId).not.toBe(responses[1].body.correlationId);
  const otherDevice = await login(a);
  await http().post('/api/v1/auth/logout').set(auth).set('Cookie', a.cookie).expect(200);
  await onboarding('GET', a).expect(401);
  await onboarding('GET', { jwt: otherDevice.body.accessToken }).expect(200);
  await onboarding('GET', b).expect(200);
  await http().get('/api/v1/customers').expect(401);
  await http().get('/api/v1/unregistered-business-route').expect(404);
  await http().get('/api/v1/health').expect(200);
  await http().get('/api/v1/health/ready').expect(200);
});

test('password reset revokes previous JWT through the real onboarding guard', async () => {
  const owner = await account();
  await onboarding('GET', owner).expect(200);
  await http().post('/api/v1/auth/forgot-password').send({ email: owner.input.email }).expect(200);
  const job = await collection('outbox').findOne({ aggregateId: owner.user._id, eventType: 'auth.reset' });
  const token = app.get(DeliveryEncryption).decrypt(job.deliverySecret, String(job._id));
  await http().post('/api/v1/auth/reset-password').send({ token, newPassword: 'synthetic reset password' }).expect(200);
  await onboarding('GET', owner).expect(401);
  await onboarding('GET', b).expect(200);
});

const profileOf = owner => http().get('/api/v1/auth/profile').set('Authorization', 'Bearer ' + owner.jwt);
const updateProfile = (owner, body) => http().patch('/api/v1/auth/profile').set('Authorization', 'Bearer ' + owner.jwt).send(body);
const changePassword = (owner, currentPassword, newPassword) => http().post('/api/v1/auth/change-password')
  .set(auth).set('Authorization', 'Bearer ' + owner.jwt).send({ currentPassword, newPassword });
const activityOf = (owner, query = {}) => http().get('/api/v1/audit').query(query).set('Authorization', 'Bearer ' + owner.jwt);
const replacementPassword = ' synthetic replacement password ';

test('profile projects only account fields, version-checks no-ops and allows only one concurrent edit', async () => {
  await http().get('/api/v1/auth/profile').expect(401);
  const owner = await account();
  const initial = (await profileOf(owner).expect(200).expect('Cache-Control', 'no-store')).body;
  expect(Object.keys(initial).sort()).toEqual(['businessName', 'createdAt', 'email', 'emailVerified', 'id', 'name', 'role', 'status', 'version']);
  expect(initial).toMatchObject({ emailVerified: true, role: 'owner', name: owner.input.ownerName.trim() });
  await updateProfile(owner, { name: '   ', version: initial.version }).expect(400);
  await updateProfile(owner, { name: 'Allowed', version: initial.version, email: 'nobody@example.test' }).expect(400);
  const noop = await updateProfile(owner, { name: initial.name + ' ', version: initial.version }).expect(200);
  expect(noop.body.version).toBe(initial.version);
  const results = await Promise.all([' Updated name A ', 'Updated name B'].map(name => updateProfile(owner, { name, version: initial.version })));
  expect(results.map(result => result.status).sort()).toEqual([200, 409]);
  const profile = (await profileOf(owner).expect(200)).body;
  expect(profile.version).toBe(initial.version + 1);
  expect(profile.name).toBe(results.find(result => result.status === 200).body.name);
  await updateProfile(owner, { name: profile.name, version: initial.version }).expect(409);
  expect(await collection('auditLogs').countDocuments({ actorId: owner.user._id, action: 'auth.profile.update' })).toBe(1);
  await finish(owner);
  expect((await profileOf(owner).expect(200)).body.businessName).toBe(completionInput().legalName);
});

test('profile and password changes roll back if the audit insert fails', async () => {
  const owner = await account();
  const profile = (await profileOf(owner).expect(200)).body;
  const model = app.get(getConnectionToken()).model('auditLogs');
  const save = model.prototype.save;
  jest.spyOn(model.prototype, 'save').mockImplementation(function (...args) {
    if (['auth.profile.update', 'auth.password.change'].includes(this.action)) throw new Error('synthetic late failure');
    return save.apply(this, args);
  });
  await updateProfile(owner, { name: 'Uncommitted name', version: profile.version }).expect(500);
  await changePassword(owner, owner.input.password, replacementPassword).expect(500);
  expect((await profileOf(owner).expect(200)).body).toEqual(profile);
  expect((await collection('users').findOne({ _id: owner.user._id })).authVersion).toBe(owner.user.authVersion);
  expect(await collection('outbox').countDocuments({ aggregateId: owner.user._id, eventType: 'auth.reset.confirmed' })).toBe(0);
  await login(owner);
});

test('password change invalidates reset credentials, revokes both devices and queues a link-free notice', async () => {
  const owner = await account();
  const otherDevice = await login(owner);
  await http().post('/api/v1/auth/forgot-password').send({ email: owner.input.email }).expect(200);
  const oldJob = await collection('outbox').findOne({ aggregateId: owner.user._id, eventType: 'auth.reset' });
  const reset = app.get(DeliveryEncryption).decrypt(oldJob.deliverySecret, String(oldJob._id));
  await changePassword(owner, 'incorrect synthetic password', replacementPassword).expect(422);
  await changePassword(owner, owner.input.password, owner.input.password).expect(422);
  const changed = await changePassword(owner, owner.input.password, replacementPassword).expect(200);
  expect(changed.headers['set-cookie'][0].includes('Expires=Thu, 01 Jan 1970')).toBe(true);
  expect((await collection('users').findOne({ _id: owner.user._id })).authVersion).toBe(owner.user.authVersion + 1);
  await profileOf(owner).expect(401);
  await profileOf({ jwt: otherDevice.body.accessToken }).expect(401);
  for (const cookie of [owner.cookie, otherDevice.headers['set-cookie'][0].split(';')[0]]) {
    await http().post('/api/v1/auth/refresh').set(auth).set('Cookie', cookie).expect(401);
  }
  await http().post('/api/v1/auth/reset-password').send({ token: reset, newPassword: replacementPassword }).expect(400);
  const obsolete = await collection('outbox').findOne({ _id: oldJob._id });
  expect(obsolete.status).toBe('failed');
  expect(Object.hasOwn(obsolete, 'deliverySecret')).toBe(false);
  const notice = await collection('outbox').findOne({ aggregateId: owner.user._id, eventType: 'auth.reset.confirmed' });
  expect(Object.keys(notice.payload)).toEqual(['recipient']);
  await http().post('/api/v1/auth/login').set(auth).send({ email: owner.input.email, password: owner.input.password }).expect(401);
  await login({ input: { ...owner.input, password: replacementPassword } });
});

test('password change has separate account throttling and one credential winner', async () => {
  const limited = await account();
  for (let attempt = 0; attempt < 5; attempt++) {
    await changePassword(limited, 'incorrect synthetic password', replacementPassword).expect(422);
  }
  await changePassword(limited, limited.input.password, replacementPassword).expect(429);
  await login(limited);
  const owner = await account();
  const results = await Promise.all([replacementPassword, ' another synthetic replacement '].map(password => changePassword(owner, owner.input.password, password)));
  expect(results.filter(result => result.status === 200)).toHaveLength(1);
  expect(results.every(result => [200, 401, 409].includes(result.status))).toBe(true);
  expect((await collection('users').findOne({ _id: owner.user._id })).authVersion).toBe(owner.user.authVersion + 1);
});

test('audit pagination orders tied timestamps, excludes foreign and unknown events, and projects safe fields', async () => {
  const owner = await account();
  const other = await account();
  const timestamp = new Date('2030-01-01T00:00:00Z');
  const id = () => new Types.ObjectId();
  const first = id(), second = id(), foreign = id(), foreignTenantEvent = id();
  const row = { tenantId: owner.tenant._id, actorId: owner.user._id, action: 'auth.profile.update', targetType: 'user',
    targetId: owner.user._id, occurredAt: timestamp, correlationId: randomUUID(), before: { internal: 'excluded' },
    createdAt: timestamp, updatedAt: timestamp };
  await collection('auditLogs').insertMany([
    { ...row, _id: first }, { ...row, _id: second },
    { ...row, _id: foreign, actorId: other.user._id, targetId: other.user._id },
    { ...row, _id: foreignTenantEvent, tenantId: other.tenant._id }, { ...row, _id: id(), action: 'synthetic.unknown' },
  ]);
  const page = (await activityOf(owner, { limit: 1 }).expect(200).expect('Cache-Control', 'no-store')).body;
  expect(page.items).toEqual([{ id: second.toHexString(), action: 'auth.profile.update', description: 'Profile updated', occurredAt: timestamp.toISOString() }]);
  const newer = id();
  await collection('auditLogs').insertOne({ ...row, _id: newer, occurredAt: new Date(timestamp.getTime() + 1) });
  const next = (await activityOf(owner, { limit: 1, cursor: page.nextCursor }).expect(200)).body;
  expect(next.items.map(entry => entry.id)).toEqual([first.toHexString()]);
  expect((await activityOf(owner, { limit: 1 }).expect(200)).body.items.map(entry => entry.id)).toEqual([newer.toHexString()]);
  await activityOf(owner, { cursor: foreign.toHexString() }).expect(400);
  await activityOf(owner, { cursor: foreignTenantEvent.toHexString() }).expect(400);
  await activityOf(owner, { cursor: 'bad' }).expect(400);
  await activityOf(owner, { limit: 101 }).expect(400);
  await activityOf(owner, { actorId: other.user._id.toHexString() }).expect(400);
});

test('profile and password change respect logout and membership write fences', async () => {
  const { SessionService } = require('../dist/modules/auth/session.service');
  const sessions = app.get(SessionService);
  const original = sessions.authorizeWrite.bind(sessions);
  for (const operation of ['profile', 'password']) {
    for (const securityChange of ['logout', 'membership']) {
      const owner = await account();
      const profile = (await profileOf(owner).expect(200)).body;
      let reach, proceed;
      const reached = new Promise(resolve => { reach = resolve; });
      const pause = new Promise(resolve => { proceed = resolve; });
      const spy = jest.spyOn(sessions, 'authorizeWrite').mockImplementationOnce(async (...args) => {
        reach();
        await pause;
        return original(...args);
      });
      const pending = (operation === 'profile' ? updateProfile(owner, { name: 'Stale profile', version: profile.version })
        : changePassword(owner, owner.input.password, replacementPassword)).then(result => result);
      await reached;
      try {
        if (securityChange === 'logout') await http().post('/api/v1/auth/logout').set(auth).set('Cookie', owner.cookie).expect(200);
        else await collection('memberships').updateOne({ tenantId: owner.tenant._id, userId: owner.user._id }, { $set: { status: 'disabled' } });
      } finally { proceed(); }
      expect((await pending).status).toBe(401);
      spy.mockRestore();
      const record = await collection('users').findOne({ _id: owner.user._id });
      expect(record.name).toBe(profile.name);
      expect(record.authVersion).toBe(owner.user.authVersion);
    }
  }
}, 30000);

test.each(['reset', 'login', 'refresh', 'rehash'])('password change serializes correctly with concurrent %s', async operation => {
  const { SessionService } = require('../dist/modules/auth/session.service');
  const { PasswordService } = require('../dist/modules/auth/security');
  const sessions = app.get(SessionService);
  const owner = await account();
  const firstVersion = owner.user.authVersion;
  const original = sessions.authorizeWrite.bind(sessions);
  let reset;
  if (operation === 'reset') {
    await http().post('/api/v1/auth/forgot-password').send({ email: owner.input.email }).expect(200);
    const job = await collection('outbox').findOne({ aggregateId: owner.user._id, eventType: 'auth.reset' });
    reset = app.get(DeliveryEncryption).decrypt(job.deliverySecret, String(job._id));
  }
  let reach, proceed;
  const reached = new Promise(resolve => { reach = resolve; });
  const pause = new Promise(resolve => { proceed = resolve; });
  jest.spyOn(sessions, 'authorizeWrite').mockImplementationOnce(async (...args) => {
    reach();
    await pause;
    return original(...args);
  });
  const pending = changePassword(owner, owner.input.password, replacementPassword).then(result => result);
  await reached;
  let issued;
  try {
    if (operation === 'reset') await http().post('/api/v1/auth/reset-password').send({ token: reset, newPassword: ' synthetic reset wins ' }).expect(200);
    if (operation === 'login') issued = await login(owner);
    if (operation === 'refresh') issued = await http().post('/api/v1/auth/refresh').set(auth).set('Cookie', owner.cookie).expect(200);
    if (operation === 'rehash') {
      const hash = await app.get(PasswordService).hash(owner.input.password);
      await collection('users').updateOne({ _id: owner.user._id, authVersion: firstVersion }, { $set: { passwordHash: hash } });
    }
  } finally { proceed(); }
  const result = await pending;
  if (operation === 'reset') expect(result.status).toBe(401);
  else if (operation === 'rehash') expect(result.status).toBe(409);
  else {
    expect(result.status).toBe(200);
    await profileOf({ jwt: issued.body.accessToken }).expect(401);
  }
  expect((await collection('users').findOne({ _id: owner.user._id })).authVersion).toBe(firstVersion + (operation === 'rehash' ? 0 : 1));
}, 15000);
