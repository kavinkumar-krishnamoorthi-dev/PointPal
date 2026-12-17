import { createHash } from 'node:crypto';
import { mongo } from 'mongoose';

export const database = 'pointpal_sandbox';
export const identities = { runtime: 'pointpal_sandbox_user', migration: 'pointpal-migration-user' } as const;
export type Identity = keyof typeof identities;
const roles = { runtime: 'sandbox_dev_user', migration: 'sandbox_migration_role' };
// SHA-256 of the verified SRV hostname. Never learn a new pin from either connection.
const approvedHost = '443cad06d145fde77bfc2066b98c0f301594062bc22a72e20982acd8f84521ec';
export const modified = ['users', 'authTokens', 'outbox', 'refreshSessions', 'settings', 'outlets'];
const readWrite = new Set([
  'changeStream', 'cleanupStructuredEncryptionData', 'collStats', 'compactStructuredEncryptionData',
  'convertToCapped', 'createCollection', 'createIndex', 'createSearchIndexes', 'dbHash', 'dbStats',
  'dropCollection', 'dropIndex', 'dropSearchIndex', 'find', 'insert', 'killCursors', 'listCollections',
  'listIndexes', 'listSearchIndexes', 'planCacheRead', 'remove', 'renameCollectionSameDB', 'update',
  'updateSearchIndex',
]);

export class Blocked extends Error {}
export function ensure(value: unknown, reason: string): asserts value {
  if (!value) throw new Blocked(reason);
}

export function execution(args: string[], env: NodeJS.ProcessEnv) {
  const [mode, command, confirmation] = args;
  ensure(env.NODE_ENV === 'development' && !env.CI && !env.JEST_WORKER_ID && !env.NODE_TEST_CONTEXT
    && !env.PLAYWRIGHT_TEST && env.NODE_TLS_REJECT_UNAUTHORIZED !== '0', 'environment');
  ensure(mode === '--atlas-sandbox' && ['status','preflight','dry-run','apply','verify'].includes(command), 'mode');
  ensure(command === 'apply' ? args.length === 3 && confirmation === '--confirm=pointpal_sandbox'
    : args.length === 2, 'confirmation');
  return command;
}

export function pinned(host: string) {
  return createHash('sha256').update(host).digest('hex') === approvedHost;
}

export function clientFor(raw: string | undefined, kind: Identity) {
  ensure(raw, kind + '-uri-missing');
  try {
    const url = new URL(raw);
    const allowed: Record<string, RegExp> = {
      appname: /^[\w .-]{1,64}$/, authsource: /^admin$/, tls: /^true$/, w: /^majority$/, retrywrites: /^true$/,
    };
    const keys = [...url.searchParams].map(([key]) => key.toLowerCase());
    ensure(raw.startsWith('mongodb+srv://') && !url.port && !url.hash
      && url.username === identities[kind] && url.password && url.pathname === '/' + database
      && keys.length === new Set(keys).size && [...url.searchParams].every(([k,v]) =>
        Object.hasOwn(allowed, k.toLowerCase()) && allowed[k.toLowerCase()].test(v)), kind + '-uri');
    ensure(pinned(url.hostname), 'host-pin');
    const client = new mongo.MongoClient(raw, {
      tls: true, authSource: 'admin', maxPoolSize: 3, serverSelectionTimeoutMS: 10000,
      connectTimeoutMS: 10000, readPreference: 'primary', writeConcern: { w: 'majority' },
    });
    const opts = client.options;
    ensure(opts.srvHost === url.hostname && client.db().databaseName === database
      && opts.credentials?.username === identities[kind] && opts.credentials.password
      && opts.tls && !opts.tlsInsecure && !opts.tlsAllowInvalidCertificates && !opts.tlsAllowInvalidHostnames,
    kind + '-driver');
    return client;
  } catch (error) {
    if (error instanceof Blocked) throw error;
    throw new Blocked(kind + '-uri-invalid');
  }
}

export function checkPermissions(info: mongo.Document, kind: Identity) {
  const { authenticatedUsers: users, authenticatedUserRoles: assigned, authenticatedUserPrivileges: resources } = info;
  ensure(users?.length === 1 && users[0].user === identities[kind] && users[0].db === 'admin'
    && assigned?.length === 1 && assigned[0].role === roles[kind], kind + '-identity');
  const actions = new Set<string>(), validators = new Set<string>();
  for (const {resource, actions: grants} of resources ?? []) {
    ensure(resource.db === database && !resource.anyResource && !resource.cluster, kind + '-scope');
    for (const action of grants) {
      if (action === 'collMod') {
        ensure(kind === 'migration' && modified.includes(resource.collection), 'collMod-scope');
        validators.add(resource.collection);
      } else {
        ensure(readWrite.has(action) && ['', 'system.js'].includes(resource.collection), kind + '-excess-grant');
        if (resource.collection === '') actions.add(action);
      }
    }
  }
  ensure([...readWrite].every(a => actions.has(a)), kind + '-readWrite');
  if (kind === 'migration') ensure(modified.every(name => validators.has(name)), 'missing-collMod');
}

export async function authenticate(client: mongo.MongoClient, kind: Identity) {
  await client.connect();
  const db = client.db();
  const hello = await db.command({ hello: 1 });
  ensure(db.databaseName === database && hello.isWritablePrimary && hello.setName
    && hello.hosts?.length === 3 && hello.logicalSessionTimeoutMinutes, 'topology');
  const result = await db.command({ connectionStatus: 1, showPrivileges: true });
  checkPermissions(result.authInfo, kind);
  return hello.setName as string;
}
