const { fork, spawn } = require('node:child_process');
const { once } = require('node:events');
const { setTimeout: delay } = require('node:timers/promises');
const { join } = require('node:path');
const { webPort, backendPort, origin } = require('./ports.cjs');
const { connect } = require('node:net');

function listening(port) {
  return new Promise((resolve, reject) => {
    const socket = connect(port, '127.0.0.1');
    socket.once('connect', () => { socket.destroy(); resolve(true); });
    socket.once('error', error => {
      if (error.code === 'ECONNREFUSED') resolve(false);
      else reject(error);
    });
  });
}

async function main() {
  if ((await Promise.all([listening(backendPort), listening(webPort)])).some(Boolean)) {
    throw new Error('Isolated browser-test ports are already in use');
  }
  delete process.env.POINTPAL_BROWSER_DB;
  if (process.env.POINTPAL_047_ISOLATED === '1') await require('./purchase-fixture.cjs')();
  else if (process.env.POINTPAL_041_ISOLATED === '1') await require('./inventory-fixture.cjs')();
  else if (process.env.POINTPAL_035_ISOLATED === '1') await require('./product-fixture.cjs')();
  else if (process.env.POINTPAL_029_ISOLATED === '1') await require('./customer-fixture.cjs')();
  else if (process.env.POINTPAL_016_ISOLATED === '1') await prepareSettings();
  return runBrowser();
}

async function prepareSettings() {
  // Prepare a fresh guarded 006 namespace before starting the API or the readiness timer.
  const { fresh, invoke } = require('../../../backend/test/016/helpers.cjs');
  const cleanups = [];
  try {
    const { db, client } = await fresh({ after: cleanup => cleanups.push(cleanup) });
    const result = await invoke(client);
    if (!result.completed || result.pending.length) throw new Error('Browser fixture requires migration 006');
    process.env.POINTPAL_BROWSER_DB = db.databaseName;
  } finally {
    for (const cleanup of cleanups) await cleanup();
  }
}

async function runBrowser() {
  const harness = fork(join(__dirname, 'serve.cjs'), { stdio: ['ignore', 'ignore', 'inherit', 'ipc'], windowsHide: true });
  const closed = once(harness, 'exit');
  try {
    let ready = false;
    for (let i = 0; i < 100 && harness.exitCode === null; i++) {
      try {
        ready = (await fetch(origin + '/ready', { signal: AbortSignal.timeout(1500) })).ok;
        if (ready) break;
      } catch { /* The isolated backend is still starting. */ }
      await delay(200);
    }
    if (!ready) throw new Error('Isolated browser test services unavailable');
    const cli = require.resolve('@playwright/test/cli');
    const tests = spawn(process.execPath, [cli, 'test', ...process.argv.slice(2)], { stdio: 'inherit', windowsHide: true });
    const [code] = await once(tests, 'exit');
    process.exitCode = code ?? 1;
  } finally {
    if (harness.connected && harness.exitCode === null) harness.send('stop');
    await closed;
  }
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
