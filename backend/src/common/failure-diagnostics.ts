import { AsyncLocalStorage } from 'node:async_hooks';
import { Error as MongooseError, mongo } from 'mongoose';

export type TransactionOutcome = 'committed' | 'aborted' | 'unknown' | 'not-applicable';
export const requestDiagnostics = new AsyncLocalStorage<{ transaction: TransactionOutcome }>();

export class DatabaseUnavailable extends Error {}

const safeLabels = ['TransientTransactionError', 'UnknownTransactionCommitResult', 'RetryableWriteError'];
const poolErrors = ['MongoPoolClearedError', 'MongoPoolClosedError', 'MongoWaitQueueTimeoutError',
  'MongoPoolClearedOnNetworkError', 'MongoTopologyClosedError', 'MongoServerClosedError'];
const unavailableCodes = [6, 7, 89, 91, 189, 9001, 10107, 11600, 11602, 13435, 13436];

// Traverse only driver diagnostics, never response bodies, URLs, server names or arbitrary labels.
export function failureDiagnostics(error: unknown) {
  const queue = [error], seen = new Set<unknown>(), labels = new Set<string>();
  let mongoCode: number | undefined;
  let exceptionType = 'UnknownError', category = 'unclassified', priority = 0;
  let driver = false;
  function classify(name: string, type: string, rank: number) {
    if (rank > priority) { category = name; exceptionType = type; priority = rank; }
  }
  while (queue.length && seen.size < 16) {
    const current = queue.shift();
    if (!(current instanceof Error) || seen.has(current)) continue;
    seen.add(current);
    const e = current as Error & { code?: unknown; reason?: { servers?: Map<unknown, { error?: unknown }> } };
    if (e.cause) queue.push(e.cause);
    if (e.reason?.servers instanceof Map) {
      for (const member of e.reason.servers.values()) {
        if (queue.length >= 16) break;
        if (member?.error) queue.push(member.error);
      }
    }
    if (e instanceof DatabaseUnavailable) classify('disconnected', 'DatabaseUnavailable', 2);
    else if (e instanceof MongooseError.MongooseServerSelectionError) {
      driver = true;
      classify('server-selection', 'MongooseServerSelectionError', 4);
    } else if (e instanceof MongooseError.ValidationError) classify('model-validation', 'ValidationError', 2);
    else if (e instanceof MongooseError) {
      // Mongoose 9 has no code or cause for its unbuffered pre-open collection guard.
      if (/^Cannot call .* before initial connection is complete if `bufferCommands = false`/.test(e.message)) {
        classify('disconnected', 'MongooseError', 3);
      } else classify('unclassified', 'MongooseError', 1);
    }
    if (e instanceof mongo.MongoError) {
      driver = true;
      for (const label of safeLabels) if (e.hasErrorLabel(label)) labels.add(label);
      if (typeof e.code === 'number' && Number.isSafeInteger(e.code)) mongoCode ??= e.code;
      if (e.code === 18 || e.code === 13 || e.name === 'MongoMissingCredentialsError') {
        classify('authentication', 'MongoServerError', 9);
      } else if (poolErrors.includes(e.name)) classify('pool', e.name, 6);
      else if (e instanceof mongo.MongoServerSelectionError) classify('server-selection', 'MongoServerSelectionError', 4);
      else if (e instanceof mongo.MongoNetworkError) classify('network', 'MongoNetworkError', 3);
      else if (typeof e.code === 'number' && unavailableCodes.includes(e.code)) classify('server-selection', 'MongoServerError', 4);
      else classify('database', e instanceof mongo.MongoServerError ? 'MongoServerError' : 'MongoError', 2);
    }
    const code = 'code' in e && e.code;
    if (typeof code === 'string') {
      if (/^(ENOTFOUND|EAI_AGAIN|ENODATA|ESERVFAIL|EREFUSED|ETIMEOUT|ENOTIMP)$/.test(code)) classify('dns', 'Error', 7);
      else if (/^(ECONNREFUSED|ECONNRESET|ETIMEDOUT|EHOSTUNREACH|ENETUNREACH|EPIPE)$/.test(code)) classify('tcp', 'Error', 7);
      else if (/^(ERR_SSL_|ERR_TLS_|CERT_|DEPTH_ZERO_|SELF_SIGNED_|UNABLE_TO_VERIFY_|UNABLE_TO_GET_ISSUER_)/.test(code)) classify('tls', 'Error', 8);
    }
  }
  const unavailable = category === 'disconnected' || (driver && ['server-selection', 'network', 'pool', 'dns', 'tcp', 'tls'].includes(category));
  return { category, exceptionType, mongoCode, labels: [...labels], unavailable };
}

// Emit transitions immediately and summarize repeated failures at most once per minute.
export class WarningWindow {
  private key?: string;
  private next = 0;
  private repeats = 0;
  record(key: string, now = Date.now()) {
    if (this.key === key && now < this.next) { this.repeats++; return undefined; }
    const suppressed = this.repeats;
    this.reset();
    this.key = key;
    this.next = now + 60_000;
    return { suppressed };
  }
  reset() { this.key = undefined; this.next = this.repeats = 0; }
}
