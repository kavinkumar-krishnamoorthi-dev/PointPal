import { isDeepStrictEqual } from 'node:util';
import { mongo } from 'mongoose';
import { verificationValidator } from './verification-v2';

export const migrationId = '004-password-recovery';
const validators = {
  users: { passwordRecoveryRequestedAt: { bsonType: 'date' }, passwordChangedAt: { bsonType: 'date' } },
  authTokens: { authVersion: { bsonType: 'number', minimum: 0, maximum: Number.MAX_SAFE_INTEGER, multipleOf: 1 } },
};
type Name = keyof typeof validators;
const base = (name: Name) => verificationValidator(name, (_name, schema) => ({ $jsonSchema: schema }));
export function recoveryValidator(name: string) {
  if (name !== 'users' && name !== 'authTokens') return undefined;
  const { $jsonSchema } = base(name);
  return { $jsonSchema: { ...$jsonSchema, properties: { ...$jsonSchema.properties, ...validators[name] } } };
}

export async function migrateRecovery(db: mongo.Db, mode: 'status' | 'dry-run' | 'apply', ready: boolean) {
  const ledger = db.collection<{ _id: string; appliedAt: Date }>('_pointpalMigrations');
  const applied = !!await ledger.findOne({ _id: migrationId });
  const blockers: string[] = [];
  const result = { migrationId, applied, blockers };
  if (mode === 'status' || !ready) return result;

  for (const name of Object.keys(validators) as Name[]) {
    const metadata = await db.listCollections({ name }, { nameOnly: false }).next();
    const current = metadata?.options?.validator;
    const next = recoveryValidator(name)!;
    if (!isDeepStrictEqual(current, next) && (applied || !isDeepStrictEqual(current, base(name)))) {
      blockers.push(`${name}: unexpected validator`);
    }
    if (await db.collection(name).findOne({ $nor: [next] }, { projection: { _id: 1 } })) blockers.push(`${name}: incompatible record`);
  }
  if (mode !== 'apply' || applied || blockers.length) return result;
  for (const name of Object.keys(validators) as Name[]) {
    await db.command({ collMod: name, validator: recoveryValidator(name), validationLevel: 'strict', validationAction: 'error' });
  }
  await ledger.updateOne({ _id: migrationId }, { $setOnInsert: { appliedAt: new Date() } }, { upsert: true });
  return { ...result, applied: true };
}
