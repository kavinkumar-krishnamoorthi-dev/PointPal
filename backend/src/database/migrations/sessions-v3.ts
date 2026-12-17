import { isDeepStrictEqual } from 'node:util';
import { mongo } from 'mongoose';
import manifest from './auth-v1.json';

export const migrationId = '003-session-auth-version';
const base = manifest.refreshSessions.schema;
export const sessionsValidator = { $jsonSchema: {
  ...base, properties: { ...base.properties, authVersion: { bsonType: 'number', minimum: 0, maximum: Number.MAX_SAFE_INTEGER, multipleOf: 1 } },
} };

export async function migrateSessions(db: mongo.Db, mode: 'status' | 'dry-run' | 'apply', prerequisitesReady: boolean) {
  const ledger = db.collection<{ _id: string; appliedAt: Date }>('_pointpalMigrations');
  const applied = !!await ledger.findOne({ _id: migrationId });
  const blockers: string[] = [];
  const result = { migrationId, applied, blockers };
  if (mode === 'status' || !prerequisitesReady) return result;

  const collection = await db.listCollections({ name: 'refreshSessions' }, { nameOnly: false }).next();
  const current = collection?.options?.validator;
  if (!isDeepStrictEqual(current, sessionsValidator) && (applied || !isDeepStrictEqual(current, { $jsonSchema: base }))) {
    blockers.push('refreshSessions: unexpected validator');
  }
  if (await db.collection('refreshSessions').findOne({ $nor: [sessionsValidator] }, { projection: { _id: 1 } })) {
    blockers.push('refreshSessions: incompatible record');
  }
  if (mode !== 'apply' || applied || blockers.length) return result;
  await db.command({ collMod: 'refreshSessions', validator: sessionsValidator, validationLevel: 'strict', validationAction: 'error' });
  await ledger.updateOne({ _id: migrationId }, { $setOnInsert: { appliedAt: new Date() } }, { upsert: true });
  return { ...result, applied: true };
}
