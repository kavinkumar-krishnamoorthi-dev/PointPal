const { randomBytes } = require('node:crypto');
const { spawn } = require('node:child_process');
const { createReadStream, statSync } = require('node:fs');
const { createServer, request } = require('node:http');
const { join, resolve, sep, extname } = require('node:path');
const { database, uri, settings } = require('./database.cjs');

const root = resolve(__dirname, '../..');
const backend = resolve(root, '../backend');
const manual = process.env.POINTPAL_024_UAT === '1';
if (manual && (!settings || process.env.POINTPAL_020A_ISOLATED !== '1')) throw new Error('Isolated UAT required');
const serverRoot = join(root, manual ? 'dist/pointpal/browser' : 'dist/pointpal-browser-test/browser');
const { webPort, backendPort, origin } = require('./ports.cjs');

async function start() {
  if (!settings) {
    const { localMigration } = require(join(backend, 'dist/database/migrations/migrate.js'));
    const migration = await localMigration('apply', uri, database);
    if (migration.blockers.length || !migration.onboardingPin.applied) throw new Error('Isolated browser database migration failed');
  }
  const child = spawn(process.execPath, [settings ? join(__dirname, 'backend.cjs') : join(backend, 'dist/main.js')], {
    cwd: backend, stdio: 'ignore', windowsHide: true,
    env: { ...process.env, NODE_ENV: 'test', API_HOST: '127.0.0.1', PORT: String(backendPort),
      MONGODB_URI: settings ? 'mongodb://127.0.0.1:27017/pointpal_test_016?replicaSet=rs0' : uri,
      ...(settings ? { SETTINGS_RECEIPT_KEY: randomBytes(32).toString('hex'), SETTINGS_CURSOR_KEY: randomBytes(32).toString('hex') } : {}),
      LOCAL_INSECURE: 'true', TRUSTED_BROWSER_ORIGIN: origin, PUBLIC_FRONTEND_URL: origin,
      JWT_SIGNING_KEY: randomBytes(32).toString('hex'), OUTBOX_ENCRYPTION_KEY: randomBytes(32).toString('hex'),
      JWT_ISSUER: 'pointpal-browser-test', JWT_AUDIENCE: 'browser-test', LOG_LEVEL: 'error',
      SMTP_HOST: '127.0.0.1', SMTP_PORT: '1025', SMTP_SENDER: 'pointpal@example.test', EMAIL_WORKER_ENABLED: 'true',
      EMAIL_WORKER_POLL_SECONDS: '1', EMAIL_WORKER_BATCH_SIZE: '10',
      ...(manual ? {} : {
        RATE_LOGIN_IP_LIMIT: '200', RATE_SIGNUP_IP_LIMIT: '100', RATE_VERIFY_IP_LIMIT: '100',
        RATE_FORGOT_IP_LIMIT: '100', RATE_RESET_IP_LIMIT: '100', RATE_RESEND_IP_LIMIT: '100', RATE_REFRESH_IP_LIMIT: '400',
      }) },
  });
  process.on('exit', () => child.kill());
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.ico': 'image/x-icon' };
  const server = createServer((req, res) => {
    const url = new URL(req.url, origin);
    if (url.pathname === '/ready') {
      fetch(`http://127.0.0.1:${backendPort}/api/v1/health/ready`, { signal: AbortSignal.timeout(2000) })
        .then(result => { res.writeHead(result.ok ? 200 : 503).end(); }).catch(() => res.writeHead(503).end());
      return;
    }
    if (url.pathname.startsWith('/api/')) {
      const proxy = request({ hostname: '127.0.0.1', port: backendPort, path: url.pathname + url.search,
        method: req.method, headers: req.headers }, response => {
        const headers = { ...response.headers };
        if (!manual && url.pathname === '/api/v1/auth/reset-password' && req.method === 'POST') {
          headers['x-pointpal-test-cookie-received'] = req.headers.cookie ? '1' : '0';
        }
        res.writeHead(response.statusCode, headers);
        response.pipe(res);
      });
      proxy.on('error', () => res.writeHead(502).end());
      req.pipe(proxy);
      return;
    }
    let file = resolve(serverRoot, '.' + url.pathname);
    const inside = file.startsWith(serverRoot + sep);
    if (!inside && file !== serverRoot) { res.writeHead(404).end(); return; }
    if (!inside || !statSync(file, { throwIfNoEntry: false })?.isFile()) file = join(serverRoot, 'index.html');
    res.writeHead(200, { 'Content-Type': types[extname(file)] ?? 'application/octet-stream', 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-store' });
    createReadStream(file).on('error', () => res.destroy()).pipe(res);
  });
  let stopping = false;
  const stop = () => {
    if (stopping) return;
    stopping = true;
    server.close();
    server.closeAllConnections();
    if (child.exitCode === null && !child.signalCode) child.kill();
    else process.exit();
  };
  child.once('exit', () => {
    if (!stopping) process.exitCode = 1;
    stop();
    process.exit();
  });
  process.on('message', message => { if (message === 'stop') stop(); });
  process.on('disconnect', stop);
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, stop);
  server.listen(webPort, '127.0.0.1');
}
start().catch(() => { console.error('PointPal browser test services failed to start'); process.exitCode = 1; });
