import { mongo } from 'mongoose';
import { authenticate, clientFor, database, ensure, execution, identities, pinned } from '../../atlas/guards';
import { ledger } from '../../atlas/plan';
import { migrationId, namespaces, steps } from './manifest';
import type { Operation } from './successor';

export type Mode = 'status' | 'preflight' | 'dry-run' | 'apply' | 'verify';
export type Grant = { collection: string; action: string };
// Atlas apply compares the temporary role with exactly these grants. 006 is the default.
export type Command = { mode: Mode; resume?: string; target: 'local' | 'atlas'; grants?: Grant[] };
export type Evidence = { writersStopped: boolean; restoreVerified: boolean; backupWaived?: boolean; approvedChecksum: string; stoppedRun?: string };
// A waiver is a separate, explicit owner decision. Never report it as a verified restore.
export function applyPrerequisites(evidence: Evidence | undefined, checksum: string): asserts evidence is Evidence {
  ensure(evidence?.writersStopped === true && (evidence.restoreVerified === true) !== (evidence.backupWaived === true)
    && evidence.approvedChecksum === checksum, 'apply-prerequisites');
}

export function parseCommand(args: string[], env: NodeJS.ProcessEnv): Command {
  const [scope, mode, from, to, confirm, resume] = args;
  ensure(scope === '--atlas-sandbox' || scope === '--local-016', 'scope');
  const atlas = scope === '--atlas-sandbox';
  if (atlas) execution([scope, 'status'], env);
  else ensure(env.NODE_ENV === 'test', 'local-environment');
  ensure(['status','preflight','dry-run','verify','apply'].includes(mode)
    && from === '--from=005' && to === '--to=' + migrationId, 'mode-version');
  if (mode === 'apply') {
    ensure(confirm === '--confirm=' + (atlas ? database : 'pointpal_test_016') + ':' + migrationId, 'confirmation');
    ensure(args.length === 5 || (args.length === 6
      && /^--resume=[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(resume)), 'resume');
  } else ensure(args.length === 4, 'read-only-arguments');
  return { mode: mode as Mode, target: atlas ? 'atlas' : 'local', resume: resume?.slice(9) };
}

export const localName = /^pointpal_test_016(?:_[a-f0-9]{12})?$/;
export function localClient(name: string) {
  ensure(localName.test(name), 'isolated-local-name');
  return new mongo.MongoClient('mongodb://127.0.0.1:27017/' + name, {
    replicaSet:'rs0', directConnection:true, serverSelectionTimeoutMS:3000, maxPoolSize:3,
  });
}

export const read = [ledger,'users','tenants','outlets','memberships','settings','auditLogs','refreshSessions',
  'authTokens','outbox','taxRates','attachments','counters','idempotencyKeys'];
export const grants: Grant[] = [
  { collection:'', action:'listCollections' },
  ...namespaces.map(collection => ({ collection, action:'listIndexes' })),
  ...read.map(collection => ({ collection, action:'find' })),
  ...['insert','update'].map(action => ({ collection: ledger, action })),
  ...steps.map(s => ({ collection:s.collection, action:s.kind === 'index' ? 'createIndex' : 'collMod' })),
];
// Migrations after 006 share the ledger, inventory and read access. Each adds only its own operations.
export function successorGrants(operations: readonly Operation[], reads: string[], updates: string[] = []): Grant[] {
  return [
    { collection:'', action:'listCollections' },
    ...namespaces.map(collection => ({ collection, action:'listIndexes' })),
    ...[...read, ...reads].map(collection => ({ collection, action:'find' })),
    ...['insert','update'].map(action => ({ collection: ledger, action })),
    ...updates.map(collection => ({ collection, action:'update' })),
    ...[...new Set(operations.flatMap(op => op.kind === 'index' ? [op.collection] : []))]
      .map(collection => ({ collection, action:'createIndex' })),
    ...operations.flatMap(op => op.kind === 'validator' ? [{ collection:op.collection, action:'collMod' }] : []),
  ];
}
export function parseAtlasSuccessor(argv: string[], env: NodeJS.ProcessEnv, from: string, id: string, required: Grant[]): Command {
  const [scope, mode, base, target, confirm, recovery] = argv;
  ensure(scope === '--atlas-sandbox', 'scope');
  execution([scope, 'status'], env);
  ensure(['status','preflight','dry-run','verify','apply'].includes(mode)
    && base === '--from=' + from && target === '--to=' + id, 'mode-version');
  if (mode === 'apply') {
    ensure(confirm === '--confirm=' + database + ':' + id, 'confirmation');
    ensure(argv.length === 5 || (argv.length === 6
      && /^--resume=[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(recovery)), 'resume');
  } else ensure(argv.length === 4, 'read-only-arguments');
  return { mode: mode as Mode, target: 'atlas', resume: recovery?.slice(9), grants: required };
}
export function incrementalPermissions(info: mongo.Document, required = grants) {
  const {authenticatedUsers: users, authenticatedUserRoles: roles, authenticatedUserPrivileges: privileges} = info;
  ensure(users?.length === 1 && users[0].user === identities.migration && users[0].db === 'admin'
    && roles?.length === 1 && roles[0].role === 'sandbox_migration_role' && roles[0].db === 'admin', 'migration-identity');
  const needed = new Set(required.map(g => g.collection + ':' + g.action));
  for (const {resource, actions} of privileges ?? []) {
    ensure(resource.db === database && !resource.cluster && !resource.anyResource
      && typeof resource.collection === 'string', 'migration-grant-scope');
    for (const action of actions) ensure(needed.delete(resource.collection + ':' + action), 'migration-grant-excess');
  }
  ensure(needed.size === 0, 'migration-grant-missing');
}

export function atlasClient(command: Command, env: NodeJS.ProcessEnv) {
  execution(['--atlas-sandbox','status'], env);
  ensure(command.target === 'atlas' && !env.DOTENV_CONFIG_PATH, 'environment');
  return command.mode === 'apply' ? clientFor(env.ATLAS_MIGRATION_URI,'migration') : clientFor(env.MONGODB_URI,'runtime');
}

export async function checkedDatabase(client: mongo.MongoClient, command: Command) {
  const db = client.db();
  const opts = client.options;
  if (command.target === 'local') {
    ensure(localName.test(db.databaseName) && opts.directConnection && !opts.credentials && !opts.srvHost
      && opts.replicaSet === 'rs0' && opts.hosts.length === 1 && opts.hosts[0].host === '127.0.0.1'
      && opts.hosts[0].port === 27017, 'local-target');
    const hello = await db.command({hello:1});
    ensure(hello.setName === 'rs0' && hello.isWritablePrimary && hello.hosts?.length === 1
      && ['localhost:27017','127.0.0.1:27017'].includes(hello.hosts[0]), 'local-primary');
  } else {
    ensure(command.target === 'atlas' && db.databaseName === database && opts.srvHost && pinned(opts.srvHost)
      && opts.tls && !opts.tlsInsecure && !opts.tlsAllowInvalidCertificates && !opts.tlsAllowInvalidHostnames, 'atlas-target');
    if (command.mode === 'apply') {
      const hello = await db.command({hello:1});
      ensure(hello.isWritablePrimary && hello.setName && hello.hosts?.length === 3 && hello.logicalSessionTimeoutMinutes, 'topology');
      incrementalPermissions((await db.command({ connectionStatus:1, showPrivileges:true })).authInfo, command.grants);
    } else await authenticate(client,'runtime');
  }
  return db;
}
