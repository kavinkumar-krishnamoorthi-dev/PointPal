const { randomBytes } = require('node:crypto');
const { readConfig } = require('../dist/config/config');
const testEnv = () => ({
  NODE_ENV: 'test', EMAIL_WORKER_ENABLED: 'false', LOCAL_INSECURE: 'true',
  MONGODB_URI: 'mongodb://127.0.0.1:27017/pointpal_test?replicaSet=rs0&directConnection=true',
  TRUSTED_BROWSER_ORIGIN: 'http://localhost:4200', PUBLIC_FRONTEND_URL: 'http://localhost:4200',
  JWT_ISSUER: 'pointpal-test', JWT_AUDIENCE: 'pointpal-test-browser',
  JWT_SIGNING_KEY: randomBytes(32).toString('hex'), OUTBOX_ENCRYPTION_KEY: randomBytes(32).toString('hex'),
  SMTP_HOST: '127.0.0.1', SMTP_SENDER: 'pointpal@example.test',
});
module.exports = { testEnv, testConfig: () => readConfig(testEnv()) };
