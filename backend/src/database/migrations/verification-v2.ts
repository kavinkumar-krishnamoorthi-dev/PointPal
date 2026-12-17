import { mongo } from 'mongoose';
import { isDeepStrictEqual } from 'node:util';
import manifest from './auth-v1.json';

export const verificationMigrationId = '002-email-verification';
const stableCodes = ['expired', 'obsolete', 'smtp_permanent', 'smtp_transient', 'delivery_exhausted', 'delivery_invalid'];

export const verificationSpecs = {
  users: { fields: { verificationResentAt: { bsonType: 'date' } }, indexes: [] },
  authTokens: {
    fields: { invalidatedAt: { bsonType: 'date' } },
    indexes: [{ key: { userId: 1, purpose: 1 }, name: 'userId_1_purpose_1' }],
  },
  outbox: {
    fields: { leaseId: { bsonType: 'string' }, failureCode: { bsonType: 'string', enum: stableCodes } },
    indexes: [
      { key: { eventType: 1, status: 1, nextAttemptAt: 1 }, name: 'eventType_1_status_1_nextAttemptAt_1' },
      { key: { eventType: 1, status: 1, leaseUntil: 1 }, name: 'eventType_1_status_1_leaseUntil_1' },
      { key: { eventType: 1, deliverySecretExpiresAt: 1 }, name: 'eventType_1_deliverySecretExpiresAt_1' },
    ],
  },
};

type Name = keyof typeof verificationSpecs;
type ValidatorFactory = (name: string, schema: mongo.Document) => mongo.Document;

export function verificationValidator(name: Name, baseValidator: ValidatorFactory) {
  const schema = manifest[name].schema;
  return baseValidator(name, { ...schema, properties: { ...schema.properties, ...verificationSpecs[name].fields } });
}

export async function migrateVerification(
  db: mongo.Db, mode: 'status' | 'dry-run' | 'apply', baseValidator: ValidatorFactory, foundationReady: boolean, successor?: (name: string) => mongo.Document | undefined,
) {
  const tracking = db.collection<{ _id: string; appliedAt: Date }>('_pointpalMigrations');
  const applied = !!await tracking.findOne({ _id: verificationMigrationId });
  const blockers: string[] = [];
  const toCreate = new Map<Name, mongo.IndexDescription[]>();
  const result = { migrationId: verificationMigrationId, applied, blockers, indexesToCreate: [] as string[] };
  if (mode === 'status' || !foundationReady) return result;

  for (const name of Object.keys(verificationSpecs) as Name[]) {
    const metadata = await db.listCollections({ name }, { nameOnly: false }).next();
    if (!metadata) { blockers.push(`${name}: collection missing`); continue; }
    const current = metadata.options?.validator;
    const next = verificationValidator(name, baseValidator);
    if (!isDeepStrictEqual(current, next) && !(applied && successor?.(name) && isDeepStrictEqual(current, successor(name))) && (applied || !isDeepStrictEqual(current, baseValidator(name, manifest[name].schema)))) {
      blockers.push(`${name}: unexpected validator; migration requires review`);
    }
    if (await db.collection(name).findOne({ $nor: [next] }, { projection: { _id: 1 } })) blockers.push(`${name}: incompatible record`);
    const existing = await db.collection(name).indexes();
    for (const index of verificationSpecs[name].indexes as mongo.IndexDescription[]) {
      const same = existing.find(x => x.name === index.name || isDeepStrictEqual(x.key, index.key));
      if (!same) {
        if (applied) blockers.push(`${name}: applied index missing: ${index.name}`);
        result.indexesToCreate.push(`${name}.${index.name}`);
        toCreate.set(name, [...(toCreate.get(name) ?? []), index]);
      } else if (!isDeepStrictEqual(same.key, index.key) || same.unique || same.sparse || same.partialFilterExpression || same.expireAfterSeconds !== undefined || same.hidden || same.collation) {
        blockers.push(`${name}: incompatible index ${index.name}`);
      }
    }
  }
  if (mode !== 'apply' || applied || blockers.length) return result;
  for (const name of Object.keys(verificationSpecs) as Name[]) {
    await db.command({ collMod: name, validator: verificationValidator(name, baseValidator), validationLevel: 'strict', validationAction: 'error' });
    const indexes = toCreate.get(name);
    if (indexes?.length) await db.collection(name).createIndexes(indexes);
  }
  await tracking.updateOne({ _id: verificationMigrationId }, { $setOnInsert: { appliedAt: new Date() } }, { upsert: true });
  return { ...result, applied: true };
}
