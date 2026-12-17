import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { parse } from 'dotenv';
import { mongo } from 'mongoose';
import { readConfig } from '../../config/config';
import { authenticate, Blocked, clientFor, database, ensure, execution } from './guards';
import { counts, describe, ids, ledger, operations, Operation, pending, Snapshot } from './plan';

const mutex = '_atlasInitialization';
const names = new Set(operations.filter(s => s.action === 'create').map(s => s.name));
type Report = (event: Record<string, unknown>) => void;
type Row = { _id: string; appliedAt?: Date; owner?: string };

export function failure(error: unknown) {
  return { event: 'blocked', reason: error instanceof Blocked ? error.message : 'operation-failed',
    code: error instanceof mongo.MongoServerError && typeof error.code === 'number' ? error.code : undefined };
}

export async function inspect(db: mongo.Db, owner?: string): Promise<Snapshot> {
  const state: Snapshot = { collections: new Map(), applied: [] };
  const objects = await db.listCollections({}, { nameOnly: false, authorizedCollections: false }).toArray();
  for (const obj of objects) {
    ensure(names.has(obj.name) && obj.type === 'collection', 'unexpected-namespace');
    const collection = db.collection<Row>(obj.name);
    if (obj.name === ledger) {
      const rows = await collection.find({}).sort({ _id: 1 }).limit(ids.length + 2).toArray();
      const lock = rows.find(row => row._id === mutex);
      ensure(owner ? lock?.owner === owner : !lock, 'initialization-locked');
      let last = 0;
      for (const row of rows) {
        if (row._id === mutex) continue;
        ensure(row._id === ids[state.applied.length] && row.appliedAt instanceof Date
          && row.appliedAt.getTime() >= last && Object.keys(row).length === 2, 'ledger-order');
        last = row.appliedAt.getTime();
        state.applied.push(row._id);
      }
    } else {
      ensure(!await collection.findOne({}, { projection: { _id: 1 } }), 'business-records-present');
    }
    const indexes = (await collection.indexes()).map(({ v, ns, ...spec }) => {
      ensure(v === 2 && (!ns || ns === db.databaseName + '.' + obj.name) && spec.key && spec.name, 'index-format');
      return { ...spec, key: spec.key, name: spec.name };
    });
    state.collections.set(obj.name, { options: obj.options ?? {}, indexes });
  }
  ensure(!owner || state.collections.has(ledger), 'lock-lost');
  return state;
}

function bsonCheck() {
  const { BSON, Decimal128 } = mongo;
  const value = BSON.deserialize(BSON.serialize({ paise: 9007199254740993n, qty: Decimal128.fromString('1.235') }),
    { useBigInt64: true });
  ensure(value.paise === 9007199254740993n && value.qty.toString() === '1.235', 'bson-precision');
}

async function apply(db: mongo.Db, plan: Operation[], report: Report) {
  if (!plan.length) return;
  const owner = randomUUID();
  // Namespace creation is atomic. A competing creator must stop and re-plan.
  if (plan[0].name === ledger) {
    await db.createCollection(ledger);
    report({ event: 'completed', step: describe(plan[0]) });
    plan = plan.slice(1);
  }
  // Unique _id arbitrates across hosts. No automatic expiry or lock stealing.
  const tracking = db.collection<Row>(ledger);
  await tracking.insertOne({ _id: mutex, owner });
  try {
    const check = async (remaining: number) => {
      ensure(pending(await inspect(db, owner)).length === remaining, 'state-changed');
    };
    await check(plan.length);
    for (const [i, step] of plan.entries()) {
      report({ event: 'starting', step: describe(step) });
      switch (step.action) {
        case 'create': await db.createCollection(step.name, step.options); break;
        case 'index': await db.collection(step.name).createIndexes([step.index]); break;
        case 'collMod': await db.command({ collMod: step.name, ...step.options, writeConcern: { w: 'majority' } }); break;
        case 'record':
          await check(plan.length - i);
          await tracking.insertOne({ _id: step.name, appliedAt: new Date() });
          break;
      }
      report({ event: 'completed', step: describe(step) });
    }
    await check(0);
  } finally {
    // Release only this process's transient mutex. Never remove a migration entry.
    const unlocked = await tracking.deleteOne({ _id: mutex, owner });
    ensure(unlocked.deletedCount === 1, 'lock-release-failed');
  }
}

export async function run(args: string[], env: NodeJS.ProcessEnv, report: Report) {
  const command = execution(args, env);
  bsonCheck();
  const runtime = clientFor(readConfig(env).mongoUri, 'runtime');
  const migration = clientFor(env.ATLAS_MIGRATION_URI, 'migration');
  ensure(runtime.options.credentials!.password !== migration.options.credentials!.password, 'shared-credentials');
  try {
    const replica = await authenticate(runtime, 'runtime');
    ensure(await authenticate(migration, 'migration') === replica, 'replica-mismatch');
    report({ event: 'authenticated', database, distinctRoles: true, scopedPrivileges: true });
    const db = migration.db();
    const state = await inspect(db);
    const plan = pending(state);
    report({ event: command, ...counts(state), pending: plan.length,
      steps: command === 'dry-run' ? plan.map(describe) : undefined });
    if (command === 'apply') await apply(db, plan, report);
    if (command === 'apply' || command === 'verify') {
      const final = await inspect(db);
      ensure(!pending(final).length, 'incomplete');
      const observed = await inspect(runtime.db());
      ensure(!pending(observed).length, 'runtime-verification');
      report({ event: 'verified', ...counts(final), pending: 0, runtimeRead: true });
    }
  } finally {
    await Promise.allSettled([migration.close(), runtime.close()]);
  }
}

if (require.main === module) {
  const report: Report = event => console.log(JSON.stringify(event));
  Promise.resolve().then(() => {
    const env = { ...parse(readFileSync('.env')), ...process.env };
    return run(process.argv.slice(2), env, report);
  }).catch(error => { report(failure(error)); process.exitCode = 1; });
}
