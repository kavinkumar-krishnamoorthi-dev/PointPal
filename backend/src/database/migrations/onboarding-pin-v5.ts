import { isDeepStrictEqual } from 'node:util';
import { mongo } from 'mongoose';
import { PIN, PIN_PATTERN } from '../../modules/auth/onboarding-rules';
import manifest from './auth-v1.json';

export const migrationId = '005-onboarding-pin';
const names = ['settings', 'outlets'] as const;

function baseValidator(name: typeof names[number]) { return { $jsonSchema: manifest[name].schema }; }

export function pinValidator(name: string) {
  if (name !== 'settings' && name !== 'outlets') return undefined;
  return { $and: [baseValidator(name), { $or: [
    { 'address.postalCode': { $exists: false } }, { 'address.postalCode': { $regex: PIN_PATTERN } },
  ] }] };
}

function hasPin(record?: mongo.Document | null) {
  const pin = record?.address?.postalCode;
  return typeof pin === 'string' && PIN.test(pin);
}

export async function migrateOnboardingPin(db: mongo.Db, mode: 'status' | 'dry-run' | 'apply', eligible: boolean) {
  const tracking = db.collection<{ _id: string; appliedAt: Date }>('_pointpalMigrations');
  const applied = !!await tracking.findOne({ _id: migrationId });
  const blockers: string[] = [];
  if (mode === 'status') return { migrationId, applied, blockers };
  let completedMissingBusinessPin = 0;
  let completedMissingOutletPin = 0;
  for await (const tenant of db.collection('tenants').find({ onboardingStatus: 'complete' }, { projection: { _id: 1 } })) {
    const settings = await db.collection('settings').findOne({ tenantId: tenant._id }, { projection: { 'address.postalCode': 1 } });
    const outlets = await db.collection('outlets').find({ tenantId: tenant._id, active: true },
      { projection: { 'address.postalCode': 1 } }).limit(2).toArray();
    if (!hasPin(settings)) completedMissingBusinessPin++;
    if (outlets.length !== 1 || !hasPin(outlets[0])) completedMissingOutletPin++;
  }
  if (completedMissingBusinessPin || completedMissingOutletPin) {
    blockers.push('Completed tenants need owner-confirmed business or outlet PIN remediation');
  }
  for (const name of names) {
    const meta = await db.listCollections({ name }, { nameOnly: false }).next();
    if (!meta && !applied) continue;
    const expected = pinValidator(name)!;
    const current = meta?.options?.validator;
    if (!isDeepStrictEqual(current, expected) && (applied || !isDeepStrictEqual(current, baseValidator(name)))) {
      blockers.push(name + ': unexpected validator');
    }
    const invalid = await db.collection(name).countDocuments({ 'address.postalCode': { $exists: true, $not: PIN } });
    if (invalid) blockers.push(name + ': invalid supplied PINs: ' + invalid);
  }
  const plan = { migrationId, applied, blockers, completedMissingBusinessPin, completedMissingOutletPin };
  if (mode === 'dry-run' || applied || blockers.length || !eligible) return plan;
  for (const name of names) {
    await db.command({ collMod: name, validator: pinValidator(name), validationLevel: 'strict', validationAction: 'error' });
  }
  await tracking.updateOne({ _id: migrationId }, { $setOnInsert: { appliedAt: new Date() } }, { upsert: true });
  return { ...plan, applied: true };
}
