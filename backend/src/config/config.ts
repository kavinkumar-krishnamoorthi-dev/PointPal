import { Buffer } from 'node:buffer';
import { mongo } from 'mongoose';
import { approvedMigrationUri } from '../database/local-uri';
import { paymentKeys, readKeyRing } from './payment-keys';

function databaseUri(raw: string, environment: string): string {
  try {
    const client = new mongo.MongoClient(raw);
    if (environment === 'production') return raw;
    const database = client.db().databaseName;
    if (environment === 'test') {
      if (database.startsWith('pointpal_test')) return approvedMigrationUri(raw, database);
    } else if (raw.startsWith('mongodb+srv://')) {
      const { srvHost, credentials, tls } = client.options;
      const params = new URL(raw).searchParams;
      const allowed = ['appname', 'retrywrites', 'w', 'authsource', 'tls'];
      if (database === 'pointpal_sandbox' && /^sandbox\.[a-z0-9]+\.mongodb\.net$/i.test(srvHost ?? '')
        && credentials?.username === 'pointpal_sandbox_user' && credentials.password && tls
        && [...params].every(([key, value]) => allowed.includes(key.toLowerCase())
          && (key.toLowerCase() !== 'authsource' || value === 'admin'))) return raw;
    } else {
      return approvedMigrationUri(raw, 'pointpal_dev');
    }
  } catch {
    // Parser and driver errors can contain connection details.
  }
  throw new Error('Invalid MONGODB_URI for this environment');
}

export function readConfig(env: NodeJS.ProcessEnv) {
  const required = (key: string) => {
    const value = env[key]?.trim();
    if (!value) throw new Error(`Missing configuration: ${key}`);
    return value;
  };
  const integer = (key: string, fallback: number, min = 1, max = Number.MAX_SAFE_INTEGER) => {
    const value = Number(env[key] ?? fallback);
    if (!Number.isSafeInteger(value) || value < min || value > max) throw new Error(`Invalid configuration: ${key}`);
    return value;
  };
  const secret = (key: string) => {
    const value = required(key);
    if (!/^[a-f0-9]{64}$/i.test(value) || new Set(value.toLowerCase()).size < 10
      || /^(.{1,32})\1+$/i.test(value)) {
      throw new Error(`Invalid configuration: ${key} must be an independently generated 32-byte hex key`);
    }
    return Buffer.from(value, 'hex');
  };
  const environment = required('NODE_ENV');
  if (!['development', 'test', 'production'].includes(environment)) throw new Error('Invalid NODE_ENV');
  const local = environment !== 'production' && env.LOCAL_INSECURE === 'true';
  const loopback = (host: string) => ['localhost', '127.0.0.1', '[::1]', '::1'].includes(host);
  const host = env.API_HOST ?? '127.0.0.1';
  const origin = (key: string) => {
    const value = required(key);
    let url: URL;
    try { url = new URL(value); } catch { throw new Error(`Invalid URL: ${key}`); }
    if (url.origin !== value || (url.protocol !== 'https:' && !(local && url.protocol === 'http:' && loopback(url.hostname)))) {
      throw new Error(`Invalid origin: ${key}`);
    }
    return url.origin;
  };
  const trustedOrigin = origin('TRUSTED_BROWSER_ORIGIN');
  const frontendUrl = origin('PUBLIC_FRONTEND_URL');
  if (trustedOrigin !== frontendUrl) throw new Error('Frontend URL must use the trusted browser origin');
  const smtpHost = required('SMTP_HOST');
  if (local && (!loopback(host) || !loopback(smtpHost))) throw new Error('Local insecure mode requires loopback API and SMTP');
  const smtpSender = required('SMTP_SENDER');
  if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(smtpSender)) throw new Error('Invalid SMTP_SENDER');
  const mongoUri = databaseUri(required('MONGODB_URI'), environment);
  const jwtKey = secret('JWT_SIGNING_KEY');
  const outboxKey = secret('OUTBOX_ENCRYPTION_KEY');
  if (jwtKey.equals(outboxKey)) throw new Error('JWT and outbox keys must be independent');
  const logLevel = env.LOG_LEVEL ?? 'info';
  if (!['error', 'warn', 'info', 'debug'].includes(logLevel)) throw new Error('Invalid LOG_LEVEL');
  // An unconfigured 005 deployment can still serve Authentication.
  const settings = env.SETTINGS_RECEIPT_KEY || env.SETTINGS_CURSOR_KEY ? {
    receipt: secret('SETTINGS_RECEIPT_KEY'), cursor: secret('SETTINGS_CURSOR_KEY'), kid: 'v1',
  } : undefined;
  if (settings && new Set([settings.receipt, settings.cursor, jwtKey, outboxKey].map(k => k.toString('hex'))).size !== 4) {
    throw new Error('Invalid configuration: independent Settings keys required');
  }
  const independent=[jwtKey,outboxKey,...(settings ? [settings.receipt,settings.cursor] : [])];
  const customerReceipts=readKeyRing('customer receipt',env.CUSTOMER_ACTIVE_KID,env.CUSTOMER_RECEIPT_KEYRING,independent);
  const customers=customerReceipts || env.CUSTOMER_CURSOR_KEY || env.CUSTOMER_REVIEW_KEY ? {
    receipts:customerReceipts!,cursor:secret('CUSTOMER_CURSOR_KEY'),review:secret('CUSTOMER_REVIEW_KEY'),
  } : undefined;
  if(customers) {
    if(!customerReceipts) throw new Error('Invalid customer receipt configuration');
    independent.push(...customerReceipts.keys.values(),customers.cursor,customers.review);
    if(new Set(independent.map(k=>k.toString('hex'))).size!==independent.length) throw new Error('Invalid customer key reuse');
  }
  const productReceipts=readKeyRing('product receipt',env.PRODUCT_ACTIVE_KID,env.PRODUCT_RECEIPT_KEYRING,independent);
  const products=productReceipts || env.PRODUCT_CURSOR_KEY || env.PRODUCT_REVIEW_KEY ? {
    receipts:productReceipts!,cursor:secret('PRODUCT_CURSOR_KEY'),review:secret('PRODUCT_REVIEW_KEY'),
  } : undefined;
  if(products) {
    if(!productReceipts) throw new Error('Invalid product receipt configuration');
    independent.push(...productReceipts.keys.values(),products.cursor,products.review);
    if(new Set(independent.map(k=>k.toString('hex'))).size!==independent.length) throw new Error('Invalid product key reuse');
  }
  const inventoryReceipts=readKeyRing('inventory receipt',env.INVENTORY_ACTIVE_KID,env.INVENTORY_RECEIPT_KEYRING,independent);
  const inventory=inventoryReceipts || env.INVENTORY_CURSOR_KEY ? {
    receipts:inventoryReceipts!,cursor:secret('INVENTORY_CURSOR_KEY'),
  } : undefined;
  if(inventory) {
    if(!inventoryReceipts) throw new Error('Invalid inventory receipt configuration');
    independent.push(...inventoryReceipts.keys.values(),inventory.cursor);
    if(new Set(independent.map(k=>k.toString('hex'))).size!==independent.length) throw new Error('Invalid inventory key reuse');
  }
  const purchaseReceipts=readKeyRing('purchase receipt',env.PURCHASES_ACTIVE_KID,env.PURCHASES_RECEIPT_KEYRING,independent);
  const purchases=purchaseReceipts || env.PURCHASES_CURSOR_KEY || env.PURCHASES_REVIEW_KEY ? {
    receipts:purchaseReceipts!,cursor:secret('PURCHASES_CURSOR_KEY'),review:secret('PURCHASES_REVIEW_KEY'),
  } : undefined;
  if(purchases) {
    if(!purchaseReceipts) throw new Error('Invalid purchase receipt configuration');
    independent.push(...purchaseReceipts.keys.values(),purchases.cursor,purchases.review);
    if(new Set(independent.map(k=>k.toString('hex'))).size!==independent.length) throw new Error('Invalid purchase key reuse');
  }
  const rate = (name: string, limit: number, windowSeconds: number) => ({
    limit: integer(`RATE_${name}_LIMIT`, limit),
    ttl: integer(`RATE_${name}_WINDOW_SECONDS`, windowSeconds, 1, 86400) * 1000,
  });
  const workerEnabled = env.EMAIL_WORKER_ENABLED ?? (environment === 'test' ? 'false' : 'true');
  if (workerEnabled !== 'true' && workerEnabled !== 'false') throw new Error('Invalid EMAIL_WORKER_ENABLED');
  const retrySeconds = (env.EMAIL_WORKER_RETRY_SECONDS ?? '60,300,900,3600').split(',').map(Number);
  if (!retrySeconds.length || retrySeconds.length > 20 || retrySeconds.some(value => !Number.isSafeInteger(value) || value < 1 || value > 86400)) {
    throw new Error('Invalid EMAIL_WORKER_RETRY_SECONDS');
  }
  const leaseMs = integer('EMAIL_WORKER_LEASE_SECONDS', 120, 2, 3600) * 1000;
  const smtpTimeoutMs = integer('EMAIL_WORKER_SMTP_TIMEOUT_SECONDS', 30, 1, 600) * 1000;
  if (leaseMs <= smtpTimeoutMs + 1000) throw new Error('Invalid email worker lease: allow time to record the SMTP outcome');
  return {
    emailWorker: {
      enabled: workerEnabled === 'true', pollMs: integer('EMAIL_WORKER_POLL_SECONDS', 5, 1, 3600) * 1000,
      batchSize: integer('EMAIL_WORKER_BATCH_SIZE', 10, 1, 100), maxAttempts: integer('EMAIL_WORKER_MAX_ATTEMPTS', 5, 1, 20),
      leaseMs, smtpTimeoutMs, retryMs: retrySeconds.map(value => value * 1000),
    },
    environment, host, port: integer('PORT', 3000, 1, 65535), mongoUri, trustedOrigin, frontendUrl, logLevel, local,
    jwt: { key: jwtKey, issuer: required('JWT_ISSUER'), audience: required('JWT_AUDIENCE'), seconds: 600 },
    outboxKey, settings,
    customers, products, inventory, purchases, paymentKeys:paymentKeys(env,independent),
    mediaRoot: environment === 'production' ? undefined : env.POINTPAL_MEDIA_ROOT,
    lifetimes: { refresh: 14 * 86400, verification: 86400, reset: 900 },
    cookie: { name: 'pointpal_refresh', path: '/api/v1/auth', httpOnly: true, sameSite: 'lax' as const, secure: !local },
    smtp: { host: smtpHost, port: integer('SMTP_PORT', local ? 1025 : 465, 1, 65535), sender: smtpSender,
      secure: !local, auth: local ? undefined : { user: required('SMTP_USER'), pass: required('SMTP_PASSWORD') } },
    argon: { memoryCost: integer('ARGON_MEMORY_KIB', 19456, 19456, 262144),
      timeCost: integer('ARGON_TIME_COST', 2, 2, 10), parallelism: integer('ARGON_PARALLELISM', 1, 1, 4) },
    rates: {
      customerRead: {limit:600,ttl:60000},customerWrite:{limit:120,ttl:60000},
      productRead: {limit:600,ttl:60000},productWrite:{limit:120,ttl:60000},
      inventoryRead: {limit:600,ttl:60000},inventoryWrite:{limit:120,ttl:60000},
      supplierRead: {limit:600,ttl:60000},supplierWrite:{limit:120,ttl:60000},
      purchaseRead: {limit:600,ttl:60000},purchaseWrite:{limit:120,ttl:60000},
      mediaOwner: { limit: 5, ttl: 60000 }, mediaIp: { limit: 10, ttl: 60000 },
      settingsFamily: { limit: 5, ttl: 900000 }, settingsOwner: { limit: 5, ttl: 900000 },
      settingsIp: { limit: 20, ttl: 900000 },
      changePasswordAccount: rate('CHANGE_PASSWORD_ACCOUNT', 5, 900), changePasswordIp: rate('CHANGE_PASSWORD_IP', 30, 900), loginAccount: rate('LOGIN_ACCOUNT', 5, 900), loginIp: rate('LOGIN_IP', 30, 900),
      signupIp: rate('SIGNUP_IP', 5, 3600), forgotAccount: rate('FORGOT_ACCOUNT', 3, 3600), forgotIp: rate('FORGOT_IP', 10, 3600),
      resendAccount: rate('RESEND_ACCOUNT', 3, 3600), resendIp: rate('RESEND_IP', 10, 3600), verifyIp: rate('VERIFY_IP', 10, 900),
      resetIp: rate('RESET_IP', 10, 900), refreshSession: rate('REFRESH_SESSION', 60, 60), refreshIp: rate('REFRESH_IP', 120, 60),
      recoveryCooldownSeconds: integer('RECOVERY_COOLDOWN_SECONDS', 60, 1, 3600),
      resendCooldownSeconds: integer('RESEND_COOLDOWN_SECONDS', 60, 1, 3600) },
  };
}
export type AppConfig = ReturnType<typeof readConfig>;
