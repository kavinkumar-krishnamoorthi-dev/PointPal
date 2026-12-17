const { fork, spawn } = require('node:child_process');
const { once } = require('node:events');
const { setTimeout: delay } = require('node:timers/promises');
const { join } = require('node:path');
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
  if ((await Promise.all([listening(3319), listening(4319)])).some(Boolean)) {
    throw new Error('Isolated browser-test ports are already in use');
  }
  const harness = fork(join(__dirname, 'serve.cjs'), { stdio: ['ignore', 'ignore', 'inherit', 'ipc'], windowsHide: true });
  const closed = once(harness, 'exit');
  try {
    let ready = false;
    for (let i = 0; i < 100 && harness.exitCode === null; i++) {
      try {
        ready = (await fetch('http://127.0.0.1:4319/ready', { signal: AbortSignal.timeout(1500) })).ok;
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
