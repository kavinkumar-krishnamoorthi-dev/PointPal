// Same Nest test boundary as backend/test/017. Keep the runtime URI allowlist unchanged.
const { createRequire } = require('node:module');
const backend = createRequire(require.resolve('../../../backend/package.json'));
const { database, uri } = require('./database.cjs');

async function start() {
  const { Test } = backend('@nestjs/testing');
  const { readConfig } = backend('./dist/config/config');
  const { pointpalConfig } = backend('./dist/config/provider');
  const { AppModule } = backend('./dist/app.module');
  const { configureApp } = backend('./dist/main');
  const { checkedDatabase, localClient } = backend('./dist/database/migrations/incremental/target');
  const client = localClient(database);
  try {
    await checkedDatabase(client, { target: 'local', mode: 'status' });
  } finally { await client.close(); }
  // Only synthetic, process-local material in the checked migration 006 harness.
  const mediaRoot = process.env.POINTPAL_020A_ISOLATED === '1'
    ? require('../../../backend/test/020a/fixtures.cjs').root() : undefined;
  const customers = process.env.POINTPAL_029_ISOLATED === '1';
  const products = process.env.POINTPAL_035_ISOLATED === '1';
  const inventory = process.env.POINTPAL_041_ISOLATED === '1';
  const purchases = process.env.POINTPAL_047_ISOLATED === '1';
  const secret = () => require('node:crypto').randomBytes(32).toString('hex');
  const config = readConfig({ ...process.env, POINTPAL_MEDIA_ROOT: mediaRoot,
    ...(customers ? { CUSTOMER_ACTIVE_KID: 'browser', CUSTOMER_RECEIPT_KEYRING: 'browser=' + secret(),
      CUSTOMER_REVIEW_KEY: secret(), CUSTOMER_CURSOR_KEY: secret() } : {}),
    ...(products ? { PRODUCT_ACTIVE_KID: 'browser', PRODUCT_RECEIPT_KEYRING: 'browser=' + secret(),
      PRODUCT_REVIEW_KEY: secret(), PRODUCT_CURSOR_KEY: secret() } : {}),
    ...(inventory ? { INVENTORY_ACTIVE_KID: 'browser', INVENTORY_RECEIPT_KEYRING: 'browser=' + secret(),
      INVENTORY_CURSOR_KEY: secret() } : {}),
    ...(purchases ? { PURCHASES_ACTIVE_KID: 'browser', PURCHASES_RECEIPT_KEYRING: 'browser=' + secret(),
      PURCHASES_REVIEW_KEY: secret(), PURCHASES_CURSOR_KEY: secret() } : {}),
    PAYMENT_ACTIVE_KID: 'browser', PAYMENT_KEYRING: 'browser=' + require('node:crypto').randomBytes(32).toString('hex'),
  });
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(pointpalConfig.KEY).useValue({ ...config, mongoUri: uri }).compile();
  const app = module.createNestApplication({ logger: false });
  configureApp(app);
  await app.listen(config.port, config.host);
}

start().catch(() => process.exit(1));
