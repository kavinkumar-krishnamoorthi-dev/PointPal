'use strict';
// Explicit local launch only. Uses a new synthetic database and ephemeral process keys on every run.
const { fork } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const { join } = require('node:path');
const { createServer } = require('node:net');
const { setTimeout: delay } = require('node:timers/promises');
const { request } = require('@playwright/test');
const { registerViaApi, ORIGIN, API, ACTIVE_HEADERS } = require('./owner.cjs');
const { webPort, backendPort } = require('./ports.cjs');

async function available(port) {
  const probe = createServer();
  await new Promise((resolve, reject) => {
    probe.once('error', reject);
    probe.listen(port, '127.0.0.1', () => probe.close(resolve));
  });
}

async function seed(regular) {
  const client = await request.newContext({ baseURL: ORIGIN, maxRedirects: 0 });
  try {
    const alias = regular ? 'gst' : 'nongst';
    await registerViaApi({ request: client }, true, true, regular, {
      businessName: regular ? 'Synthetic GST Store' : 'Synthetic Non GST Store',
      ownerName: 'Synthetic Owner', termsAccepted: true, email: alias + '@example.test',
      password: randomBytes(32).toString('base64url'),
    });
    if (!(await client.post(API + 'logout', { headers: ACTIVE_HEADERS })).ok()) throw new Error();
  } finally {
    await client.dispose();
  }
}

async function prepareSettings() {
  const { fresh, invoke } = require('../../../backend/test/016/helpers.cjs');
  const cleanup = [];
  try {
    const { db, client } = await fresh({ after: fn => cleanup.push(fn) });
    const state = await invoke(client);
    if (!state.completed || state.pending.length) throw new Error();
    process.env.POINTPAL_BROWSER_DB = db.databaseName;
  } finally {
    for (const close of cleanup) await close();
  }
}

async function launch() {
  if (['POINTPAL_024_UAT', 'POINTPAL_016_ISOLATED', 'POINTPAL_020A_ISOLATED'].some(k => process.env[k] !== '1'))
    throw new Error();
  await available(webPort);
  await available(backendPort);
  require('node:fs').accessSync(join(__dirname, '../../dist/pointpal/browser/index.html'));
  require('../../../backend/test/020a/fixtures.cjs').root();
  if (process.env.POINTPAL_047_ISOLATED === '1') await require('./purchase-fixture.cjs')();
  else if (process.env.POINTPAL_041_ISOLATED === '1') await require('./inventory-fixture.cjs')();
  else if (process.env.POINTPAL_035_ISOLATED === '1') await require('./product-fixture.cjs')();
  else if (process.env.POINTPAL_029_ISOLATED === '1') await require('./customer-fixture.cjs')();
  else await prepareSettings();

  const server = fork(join(__dirname, 'serve.cjs'), { windowsHide: true, stdio: ['ignore','ignore','ignore','ipc'] });
  const stop = () => { if (server.connected) server.send('stop'); };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  try {
    for (let i = 0; i < 100; i++) {
      if (server.exitCode !== null) break;
      const ready = await fetch(ORIGIN + '/ready', { signal: AbortSignal.timeout(3000) }).catch(() => null);
      if (ready?.ok) {
        await seed(true);
        await seed(false);
        const { withDatabase } = require('./database.cjs');
        await withDatabase(async db => {
          const records = await db.collection('settings').find({}, { projection: { tenantId: 1, registrationType: 1 } }).toArray();
          if (records.map(r => r.registrationType).sort().join() !== 'regular,unregistered' ||
              new Set(records.map(r => String(r.tenantId))).size !== 2) throw new Error();
        });
        console.log('Local GST and non-GST fixtures ready. Use Forgot Password and Mailpit.');
        return;
      }
      await delay(250);
    }
    throw new Error();
  } catch (error) {
    stop();
    throw error;
  }
}

launch().catch(() => {
  console.error('Local UAT preparation failed. No credentials logged.');
  process.exitCode = 1;
});
