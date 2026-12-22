import { isDeepStrictEqual } from 'node:util';
import { mongo } from 'mongoose';

type Db = mongo.Db;
type Document = mongo.Document;
type IndexDescription = mongo.IndexDescription;
import { PIN } from '../../modules/auth/onboarding-rules';
import { migrateOnboardingPin, pinValidator } from './onboarding-pin-v5';
import manifest from './auth-v1.json';
import { migrateRecovery, recoveryValidator } from './recovery-v4';
import { migrateSessions, sessionsValidator } from './sessions-v3';
import { migrateVerification, verificationSpecs, verificationValidator } from './verification-v2';

import { approvedMigrationUri, type MigrationDatabase, migrationDatabases } from '../local-uri';
export { approvedMigrationUri } from '../local-uri';

export const migrationId = '001-auth-onboarding';
const trackingCollection = '_pointpalMigrations';
const entries = Object.entries(manifest);
const completedSettings = ['legalName', 'address', 'stateCode', 'registrationType', 'invoiceSeries', 'creditSeries', 'template', 'defaultPriceTier'];

export function validator(name: string, schema: Document): Document {
  const structural = { $jsonSchema: schema };
  if (name !== 'outbox') return structural;
  return { $and: [structural, { $or: [
    { deliverySecret: { $exists: false }, deliverySecretExpiresAt: { $exists: false } },
    { deliverySecret: { $exists: true }, deliverySecretExpiresAt: { $exists: true }, status: { $ne: 'done' } },
  ] }] };
}

export function validateCompletedOnboarding(settings: Document | null, outlet: Document | null, options?: { requirePin: boolean }) {
  return !!settings && !!outlet && completedSettings.every(key => {
    const value = settings[key];
    return value != null && (typeof value !== 'string' || value.trim().length > 0);
  }) && !!outlet.address && (!options?.requirePin || [settings.address, outlet.address].every(
    address => typeof address.postalCode === 'string' && PIN.test(address.postalCode),
  )) && settings.address.stateCode === settings.stateCode
    && (settings.registrationType === 'unregistered' || (
      typeof settings.gstin === 'string' && settings.gstin.startsWith(settings.stateCode)
    ));
}

const indexesMatch = (expected: IndexDescription, actual: Document) =>
  JSON.stringify(expected.key) === JSON.stringify(actual.key)
    && !!expected.unique === !!actual.unique
    && expected.expireAfterSeconds === actual.expireAfterSeconds
    && !actual.sparse && !actual.partialFilterExpression && !actual.collation && !actual.hidden;

export async function migrate(db: Db, mode: 'status' | 'dry-run' | 'apply', database: MigrationDatabase) {
  if (db.databaseName !== database || !migrationDatabases.includes(database)) throw new Error('Unexpected migration database');
  const tracking = db.collection<{ _id: string; appliedAt: Date }>(trackingCollection);
  const applied = !!await tracking.findOne({ _id: migrationId });
  if (mode === 'status') return { migrationId, applied };
  const collections = new Map((await db.listCollections({}, { nameOnly: false }).toArray()).map(c => [c.name, c]));
  const blockers: string[] = [];
  const missing: string[] = [];
  const createIndexes = new Map<string, IndexDescription[]>();
  for (const [name, spec] of entries) {
    if (!collections.has(name)) { missing.push(name); createIndexes.set(name, spec.indexes as IndexDescription[]); continue; }
    const presentValidator = collections.get(name)?.options?.validator;
    if (presentValidator && Object.keys(presentValidator).length && !isDeepStrictEqual(presentValidator, validator(name, spec.schema))
      && !(applied && pinValidator(name) && isDeepStrictEqual(presentValidator, pinValidator(name)))
      && !(applied && recoveryValidator(name) && isDeepStrictEqual(presentValidator, recoveryValidator(name)))
      && !(applied && name === 'refreshSessions' && isDeepStrictEqual(presentValidator, sessionsValidator))
      && !(applied && Object.hasOwn(verificationSpecs, name)
        && isDeepStrictEqual(presentValidator, verificationValidator(name as keyof typeof verificationSpecs, validator)))) {
      blockers.push(`${name}: existing validator differs from this migration`);
    }
    const collection = db.collection(name);
    const sample = await collection.find({ $nor: [validator(name, spec.schema)] }, { projection: { _id: 1 } }).limit(10).toArray();
    if (sample.length) blockers.push(`${name}: incompatible records ${sample.map(x => x._id).join(', ')}`);
    const existing = await collection.indexes();
    for (const expected of spec.indexes as IndexDescription[]) {
      const sameKey = existing.filter(i => JSON.stringify(i.key) === JSON.stringify(expected.key));
      if (sameKey.some(i => indexesMatch(expected, i))) continue;
      if (sameKey.length) { blockers.push(`${name}: incompatible index ${JSON.stringify(expected.key)}`); continue; }
      const planned = createIndexes.get(name) ?? [];
      planned.push(expected);
      createIndexes.set(name, planned);
      if (expected.unique) {
        const key = Object.keys(expected.key);
        const duplicates = await collection.aggregate([
          { $group: { _id: Object.fromEntries(key.map(field => [field, { $ifNull: ['$' + field, null] }])), count: { $sum: 1 } } },
          { $match: { count: { $gt: 1 } } }, { $limit: 1 }, { $project: { _id: 0 } },
        ]).toArray();
        if (duplicates.length) blockers.push(`${name}: duplicate values for index ${key.join(', ')}`);
      }
    }
  }
  for await (const tenant of db.collection('tenants').find({ onboardingStatus: 'complete' }, { projection: { _id: 1 } })) {
    const settings = await db.collection('settings').findOne({ tenantId: tenant._id });
    const outlets = await db.collection('outlets').find({ tenantId: tenant._id, active: true }).limit(2).toArray();
    if (outlets.length !== 1 || !validateCompletedOnboarding(settings, outlets[0] ?? null)) {
      blockers.push(`tenants: incomplete business data for complete tenant ${tenant._id}`);
      if (blockers.length >= 20) break;
    }
  }
  const plan = { migrationId, applied, blockers, missing, indexesToCreate: [...createIndexes].map(([name, list]) => [name, list.length]) };
  if (mode === 'dry-run' || blockers.length || applied) return plan;
  // Run with the application stopped. MongoDB DDL is not a single transaction.
  for (const [name, spec] of entries) {
    const options = { validator: validator(name, spec.schema), validationLevel: 'strict' as const, validationAction: 'error' as const };
    if (collections.has(name)) await db.command({ collMod: name, ...options });
    else await db.createCollection(name, options);
    const indexes = createIndexes.get(name);
    if (indexes?.length) await db.collection(name).createIndexes(indexes.map(({ key, ...options }) => ({
      key, ...options, name: Object.entries(key).map(([field, direction]) => `${field}_${direction}`).join('_'),
    })));
  }
  await tracking.updateOne({ _id: migrationId }, { $setOnInsert: { appliedAt: new Date() } }, { upsert: true });
  return { ...plan, applied: true };
}

export async function localMigration(mode: 'status' | 'dry-run' | 'apply', raw: string, database: MigrationDatabase) {
  const client = new mongo.MongoClient(approvedMigrationUri(raw, database), { serverSelectionTimeoutMS: 3000 });
  try {
    await client.connect();
    const hello = await client.db('admin').command({ hello: 1 });
    if (hello.setName !== 'rs0' || !hello.isWritablePrimary) throw new Error('Expected local rs0 writable primary');
    const db = client.db(database);
    // Dispatch before the historical plans. Their original checks must never re-install
    // older settings, outlet, session or audit rules over a reviewed successor.
    const { book, migrationId: successor, inspect } = await import('./incremental/manifest');
    if (await book(db).findOne({ _id: successor })) {
      const state = await inspect(db);
      if (!state.done) throw new Error('Incremental migration incomplete');
      const { checkData } = await import('./incremental/preflight');
      await checkData(db, false);
      const { ids } = await import('../atlas/plan');
      const applied = (migrationId: string) => ({ migrationId, applied: true, blockers: [] as string[] });
      return { ...applied(ids[0]), missing: [], indexesToCreate: [],
        verification: applied(ids[1]), sessions: applied(ids[2]), recovery: applied(ids[3]),
        onboardingPin: applied(ids[4]), successor };
    }
    const foundation = await migrate(db, mode, database);
    const verification = await migrateVerification(db, mode, validator, foundation.applied && !('blockers' in foundation && foundation.blockers.length), recoveryValidator);
    const sessions = await migrateSessions(db, mode, verification.applied && !verification.blockers.length);
    const recovery = await migrateRecovery(db, mode, sessions.applied && !sessions.blockers.length);
    const inputBlockers = 'blockers' in foundation ? foundation.blockers : [];
    const onboardingPin = await migrateOnboardingPin(db, mode, recovery.applied && !inputBlockers.length
      && !verification.blockers.length && !sessions.blockers.length && !recovery.blockers.length);
    return { ...foundation, verification, sessions, recovery, onboardingPin, blockers: [
      ...inputBlockers, ...verification.blockers, ...sessions.blockers, ...recovery.blockers, ...onboardingPin.blockers,
    ] };
  } finally { await client.close(); }
}
