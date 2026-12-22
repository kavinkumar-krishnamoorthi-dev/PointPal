require('reflect-metadata');
const { plainToInstance } = require('class-transformer');
const { validateSync } = require('class-validator');
const { readConfig } = require('../dist/config/config');
const { testEnv, testConfig } = require('./config-fixture.cjs');
const { opaqueToken } = require('../dist/modules/auth/security');
const { VerifyEmailDto, AuthEmailDto } = require('../dist/modules/auth/verification.controller');
const { verificationEmail, verificationUrl } = require('../dist/modules/auth/verification-email');
const { smtpFailure, nextDelivery, AuthEmailWorker } = require('../dist/modules/auth/auth-email-worker');

test('verification DTO accepts only bounded opaque token strings and rejects unknown properties', () => {
  const validate = value => validateSync(plainToInstance(VerifyEmailDto, value), { whitelist: true, forbidNonWhitelisted: true });
  const { token } = opaqueToken(86400);
  expect(validate({ token }).length).toBe(0);
  for (const input of [{ token: token + 'a' }, { token: '!' + token.slice(1) }, { token: 12 }, { token, purpose: 'reset' }, {}]) {
    expect(validate(input).length > 0).toBe(true);
  }
});

test('resend DTO accepts whitespace around email but no noncontract fields', () => {
  const dto = plainToInstance(AuthEmailDto, { email: ' Test@Example.test ' });
  expect(dto.email).toBe('Test@Example.test');
  expect(validateSync(dto)).toHaveLength(0);
  expect(validateSync(plainToInstance(AuthEmailDto, { email: 'bad' })).length > 0).toBe(true);
});

test('template renders identity, expiry and automated footer with escaped HTML', () => {
  const url = verificationUrl('https://safe.example.test', 'synthetic&more=bad');
  const parsed = new URL(url);
  expect(parsed.origin).toBe('https://safe.example.test');
  expect(parsed.pathname).toBe('/verify-email');
  expect(parsed.search).toBe('');
  expect(new URLSearchParams(parsed.hash.slice(1)).get('token')).toBe('synthetic&more=bad');
  const message = verificationEmail({ recipient: 'synthetic@example.test', ownerName: '<script>&', businessName: 'A "Business"',
    url, expiresAt: new Date(0), jobId: 'id' });
  expect(message.subject).toBe('Verify your PointPal email address');
  expect(message.messageId).toBe('<verification-id@pointpal.invalid>');
  expect(message.html).toContain('&lt;script&gt;&amp;');
  expect(message.html).toContain('&quot;Business&quot;');
  expect(message.html).not.toContain('<script>');
  for (const body of [message.text, message.html]) {
    expect(body).toContain('PointPal');
    expect(body).toContain('1970-01-01T00:00:00.000Z');
    expect(body).toContain('automated email');
  }
});

test('worker settings are bounded and the SMTP deadline fits within the lease', () => {
  const env = testEnv();
  const defaults = readConfig(env);
  expect(defaults.emailWorker).toMatchObject({ enabled: false, pollMs: 5000, batchSize: 10, maxAttempts: 5, leaseMs: 120000, smtpTimeoutMs: 30000,
    retryMs: [60000, 300000, 900000, 3600000] });
  expect(defaults.rates.resendIp.limit).toBe(10);
  expect(() => readConfig({ ...env, EMAIL_WORKER_ENABLED: 'yes' })).toThrow();
  expect(() => readConfig({ ...env, EMAIL_WORKER_BATCH_SIZE: '101' })).toThrow();
  expect(() => readConfig({ ...env, EMAIL_WORKER_RETRY_SECONDS: '60,0' })).toThrow();
  expect(() => readConfig({ ...env, EMAIL_WORKER_LEASE_SECONDS: '30' })).toThrow();
});

test.each([[450, 'smtp_transient'], [550, 'smtp_permanent'], [535, 'smtp_permanent'], [undefined, 'smtp_transient']])(
  'classifies SMTP response %s conservatively', (responseCode, expected) => expect(smtpFailure({ responseCode })).toBe(expected),
);

test('backoff respects the attempt cap and explicit token expiry', () => {
  const options = testConfig().emailWorker;
  const now = new Date(0);
  const expires = new Date(86400000);
  expect(nextDelivery(options, { attempts: 1, deliverySecretExpiresAt: expires }, now)).toEqual(new Date(60000));
  expect(nextDelivery(options, { attempts: 2, deliverySecretExpiresAt: expires }, now)).toEqual(new Date(300000));
  expect(nextDelivery(options, { attempts: 5, deliverySecretExpiresAt: expires }, now)).toBeNull();
  expect(nextDelivery(options, { attempts: 1, deliverySecretExpiresAt: new Date(60000) }, now)).toBeNull();
});

const database = { available: true, connection: { readyState: 1, db: {
  collection: () => ({ findOne: async () => null }),
  command: async () => ({ isWritablePrimary: true, setName: 'rs0' }),
} } };

test('shutdown waits for the running poll and keeps it from claiming further work', async () => {
  let finishSweep;
  let entered;
  const sweeping = new Promise(resolve => { entered = resolve; });
  const queue = { sweep: () => new Promise(resolve => { finishSweep = resolve; entered(); }), claim: jest.fn() };
  const worker = new AuthEmailWorker(queue, null, null, testConfig(), null, null, null, null, database);
  let finished = false;
  const running = worker.runOnce();
  expect(worker.runOnce()).toBe(running);
  await sweeping;
  const stopping = worker.onModuleDestroy().then(() => { finished = true; });
  await Promise.resolve();
  expect(finished).toBe(false);
  finishSweep();
  await stopping;
  expect(queue.claim).not.toHaveBeenCalled();
  await worker.runOnce();
  expect(queue.claim).not.toHaveBeenCalled();
});

test('enabled worker polls on the configured timer and cancels scheduled work on shutdown', async () => {
  jest.useFakeTimers();
  try {
    const config = testConfig();
    const queue = { sweep: jest.fn().mockResolvedValue(undefined), claim: jest.fn().mockResolvedValue(null) };
    const worker = new AuthEmailWorker(queue, null, null,
      { ...config, emailWorker: { ...config.emailWorker, enabled: true } }, null, null, null, null, database);
    worker.onModuleInit();
    worker.onModuleInit();
    expect(jest.getTimerCount()).toBe(1);
    await jest.advanceTimersByTimeAsync(config.emailWorker.pollMs);
    expect(queue.sweep).toHaveBeenCalledTimes(1);
    await worker.onModuleDestroy();
    await jest.advanceTimersByTimeAsync(config.emailWorker.pollMs);
    expect(queue.sweep).toHaveBeenCalledTimes(1);
  } finally { jest.useRealTimers(); }
});

test('an inconclusive primary check blocks sweeping and loss after sweep blocks the claim', async () => {
  const state = { available: true, connection: { readyState: 1, db: {
    collection: database.connection.db.collection,
    command: jest.fn().mockResolvedValueOnce({ isWritablePrimary: false, setName: 'rs0' })
      .mockResolvedValue({ isWritablePrimary: true, setName: 'rs0' }),
  } } };
  const queue = {
    sweep: jest.fn().mockImplementationOnce(async () => { state.available = false; }),
    claim: jest.fn().mockResolvedValue(null),
  };
  const worker = new AuthEmailWorker(queue, null, null, testConfig(), null, null, null, null, state);
  await expect(worker.runOnce()).rejects.toBeInstanceOf(require('../dist/common/failure-diagnostics').DatabaseUnavailable);
  expect(queue.sweep).not.toHaveBeenCalled();
  await worker.runOnce();
  await worker.runOnce();
  expect(queue.sweep).toHaveBeenCalledTimes(1);
  expect(queue.claim).not.toHaveBeenCalled();
  state.available = true;
  await Promise.all([worker.runOnce(), worker.runOnce()]);
  expect(queue.claim).toHaveBeenCalledTimes(1);
  await worker.onModuleDestroy();
});
