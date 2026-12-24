import { createHash } from 'node:crypto';
import { mongo } from 'mongoose';
import { ensure } from '../../atlas/guards';
import { GSTIN, INDIAN_STATES } from '../../../modules/auth/onboarding-rules';
import { validateCompletedOnboarding } from '../migrate';
import { validators } from './validators';
import { expected } from './manifest';

// Never include the offending documents, field contents or immutable projection digest in a report.
export async function checkData(db: mongo.Db, beforeExpansion: boolean, successor?: Record<string,mongo.Document>) {
  const blockers: Record<string, number> = {};
  const counts: Record<string, number> = {};
  const flag = (key: string, count = 1) => { if (count) blockers[key] = (blockers[key] ?? 0) + count; };
  const settings = db.collection('settings');
  const exists = { $exists: true };
  const legacy = { $or: [{paymentDetails: exists}, {'template.paymentDetails': exists}] };
  flag('legacy-root', await settings.countDocuments({paymentDetails: exists}));
  flag('legacy-template', await settings.countDocuments({'template.paymentDetails': exists}));
  flag('mixed-payment', await settings.countDocuments({...legacy, payment: exists}));
  const suspicious = /(?:\b(?:account|ifsc|upi|payment|bank)\b|[A-Za-z0-9._-]+@[A-Za-z0-9.-]+|\d{9,})/i;
  flag('review-text', await settings.countDocuments({ $or: [{terms: suspicious}, {'template.terms': suspicious}] }));
  if (beforeExpansion) {
    flag('unreviewed-envelope', await settings.countDocuments({payment: exists}));
    flag('unexpected-grant', await db.collection('refreshSessions').countDocuments({settingsGrant: exists}));
  }
  const digest = createHash('sha256');
  for (const [name, spec] of expected(9)) {
    const collection = db.collection(name);
    const rule = successor?.[name] ?? validators[name] ?? spec.options.validator;
    if (rule) {
      counts[name] = await collection.countDocuments();
      try { flag('incompatible-' + name, await collection.countDocuments({ $nor: [rule] })); }
      catch { throw new Error('Validation query failed for ' + name); }
    }
    // Session TTL cleanup is independent of the DDL. Check its schema above, never fingerprint credentials.
    if (['tenants','memberships','settings','outlets','users','taxRates','attachments','auditLogs','idempotencyKeys','counters'].includes(name)) {
      const projection = name === 'users' ? { _id: 1, status: 1, authVersion: 1, version: 1, verifiedAt: 1 } : {};
      for await (const row of collection.find({}, { projection, promoteValues: false }).sort({_id: 1})) {
        digest.update(name).update(mongo.BSON.serialize(row));
      }
    }
  }
  for (const name of ['users','tenants','memberships']) {
    const integral = { $jsonSchema:{properties:{version:{bsonType:['int','long','double'],
      minimum:1, maximum:Number.MAX_SAFE_INTEGER, multipleOf:1}}} };
    flag('version-' + name, await db.collection(name).countDocuments({ $nor:[integral] }));
  }
  for await (const tenant of db.collection('tenants').find()) {
    const tenantId = tenant._id;
    const record = await settings.findOne({tenantId}, {projection: {paymentDetails:0,'template.paymentDetails':0}});
    const outlets = await db.collection('outlets').find({tenantId, active:true}).limit(2).toArray();
    const owner = await db.collection('users').findOne({_id: tenant.ownerId}, {projection:{_id:1}});
    const link = await db.collection('memberships').findOne({tenantId,userId:tenant.ownerId,role:'owner'});
    if (!record || !owner || !link || outlets.length !== 1) { flag('tenant-links'); continue; }
    if (await db.collection('memberships').countDocuments({tenantId,role:'owner'}) !== 1) flag('owner-count');
    if (tenant.onboardingStatus === 'complete') {
      if (!validateCompletedOnboarding(record, outlets[0], {requirePin:true})
        || !Object.hasOwn(INDIAN_STATES, record.stateCode)
        || !(record.registrationType === 'unregistered' ? record.gstin === undefined :
          record.registrationType === 'regular' && GSTIN.test(record.gstin))) flag('completed-settings');
    }
    if (record.payment && Object.values(record.payment).some(group => typeof group === 'object'
      && ['nonce','tag','ciphertext'].some(k => (group as mongo.Document)?.[k]?.sub_type !== 0))) flag('binary-subtype');
    if (record.template?.terms !== undefined && record.terms !== undefined && record.template.terms !== record.terms) flag('terms-conflict');
    if (record.template?.logoId && !record.template.logoId.equals(record.logoId)) flag('logo-conflict');
    for (const purpose of ['logo','signature']) {
      const asset = record[purpose + 'Id'];
      if (asset && !await db.collection('attachments').findOne({ _id:asset,tenantId,purpose,status:'ready' })) flag('asset-binding');
    }
  }
  for (const name of ['memberships','settings','outlets','refreshSessions','taxRates','counters','attachments','idempotencyKeys','auditLogs']) {
    const orphans = await db.collection(name).aggregate([
      { $lookup: { from:'tenants', localField:'tenantId', foreignField:'_id', as:'owner' } },
      { $match: { owner: { $size: 0 } } }, { $count:'count' },
    ]).toArray();
    flag('orphan-' + name, orphans[0]?.count ?? 0);
  }
  for await (const root of db.collection('refreshSessions').find({settingsGrant:exists},
    {projection:{tenantId:1,userId:1,'settingsGrant.membershipId':1,'settingsGrant.outletId':1}})) {
    const {tenantId,userId,settingsGrant} = root;
    if (!await db.collection('memberships').findOne({_id:settingsGrant.membershipId,tenantId,userId})
      || !await db.collection('outlets').findOne({_id:settingsGrant.outletId,tenantId})) flag('grant-links');
  }
  let prior: mongo.Document | undefined;
  for await (const row of db.collection('taxRates').find().sort({tenantId:1,categoryId:1,effectiveFrom:1})) {
    const realDay = (s: string) => Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0,10) === s;
    if (!realDay(row.effectiveFrom) || (row.effectiveTo && !realDay(row.effectiveTo))) flag('invalid-rate-date');
    if (prior && String(prior.tenantId) === String(row.tenantId) && String(prior.categoryId) === String(row.categoryId)
      && (!prior.effectiveTo || prior.effectiveTo > row.effectiveFrom)) flag('rate-overlap');
    prior = row;
  }
  for await (const row of db.collection('counters').find()) {
    if (!Number.isSafeInteger(row.lastNumber) || row.lastNumber < 0) flag('counter-conflict');
  }
  ensure(Object.keys(blockers).length === 0, 'blocked-counts ' + JSON.stringify(blockers));
  return { counts, fingerprint: digest.digest('hex') };
}
