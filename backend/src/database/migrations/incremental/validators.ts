import { mongo } from 'mongoose';
import { day, digest, events, keyPattern, mediaLimits, objectKeyPattern, percent, purposes, states, treatments } from '../../business-settings';
import { pinValidator } from '../onboarding-pin-v5';
import { sessionsValidator } from '../sessions-v3';
import manifest from '../auth-v1.json';

type Doc = mongo.Document;
const id = { bsonType: 'objectId' }, date = { bsonType: 'date' }, bool = { bsonType: 'bool' };
const integer = (minimum = 1, maximum = Number.MAX_SAFE_INTEGER) =>
  ({ bsonType: ['int','long','double'], minimum, maximum, multipleOf: 1 });
const text = (maxLength: number, minLength = 1) => ({ bsonType: 'string', minLength, maxLength });
const pattern = (regex: RegExp) => ({ bsonType: 'string', pattern: regex.source.replace(/\$$/, '\\z') });
const choices = (...values: string[]) => ({ bsonType: 'string', enum: values });
const shape = (properties: Doc, optional: string[] = []) => ({
  bsonType: 'object', additionalProperties: false, properties,
  required: Object.keys(properties).filter(k => !optional.includes(k)),
});
const partial = (properties: Doc) => ({ bsonType: 'object', properties });
const common = { _id: id, tenantId: id, createdAt: date };
const mutable = { ...common, updatedAt: date, version: integer() };
const absent = (field: string) => ({ [field]: { $exists: false } });
const present = (field: string) => ({ [field]: { $exists: true } });
const format = shape({ separator: choices('','-','/'), year: choices('none','YYZZ'), padding: integer(1,10) });
const bin = { bsonType: 'binData' };
const envelope = shape({ schema: integer(1,1), kid: text(64), nonce: bin, ciphertext: bin, tag: bin });
const groups = ['bank','upi','instructions'];
const payment = shape({ bank: envelope, upi: envelope, instructions: envelope, showBank: bool, showUpi: bool }, groups);
const binaryLimits = groups.map(group => {
  const path = '$payment.' + group;
  const length = (key: string) => ({ $binarySize: path + '.' + key });
  return { $or: [absent('payment.' + group), { $expr: { $and: [
    { $eq: [length('nonce'), 12] }, { $eq: [length('tag'), 16] },
    { $gte: [length('ciphertext'), 1] }, { $lte: [length('ciphertext'), 4096] },
  ] } }] };
});
const template = shape({
  templateId: choices('standard-a4','thermal-80'), paper: choices('A4','thermal'), version: choices('1'),
  logoId: id, terms: { bsonType: 'string' }, showLogo: bool, showContact: bool, showSignature: bool,
  amountInWords: bool, footer: text(240),
}, ['logoId','terms','showLogo','showContact','showSignature','amountInWords','footer']);
const settings = { $and: [
  pinValidator('settings'), absent('paymentDetails'), absent('template.paymentDetails'),
  { $jsonSchema: partial({
    version: integer(), currency: choices('INR'), timezone: choices('Asia/Kolkata'),
    terms: text(1500,0), constitution: text(80), website: { ...text(2048,9), pattern: '^https://' }, signatureId: id,
    registrationRevision: integer(), fiscalFence: integer(0), firstFiscalUseAt: date,
    dateFormat: choices('DD/MM/YYYY','YYYY-MM-DD'), indianGrouping: bool,
    priceMode: choices('inclusive','exclusive'), invoiceFormat: format, creditFormat: format, payment, template,
  }) },
  { $or: [absent('template'), { 'template.templateId': 'standard-a4', 'template.paper': 'A4' },
    { 'template.templateId': 'thermal-80', 'template.paper': 'thermal' }] },
  ...['invoice','credit'].map(kind => ({ $or: [absent(kind + 'Format'),
    { [kind + 'Series']: { $regex: '^[A-Z]{1,6}\\z' } }] })),
  { $or: [{ 'payment.showBank': { $ne: true } }, present('payment.bank')] },
  { $or: [{ 'payment.showUpi': { $ne: true } }, present('payment.upi')] },
  ...binaryLimits,
] };
const outlets = { $and: [pinValidator('outlets'), { $jsonSchema: partial({
  version: integer(), phone: pattern(/^\+?[0-9][0-9 ().-]{5,23}$/), email: text(254,3),
}) }] };
const grant = shape({
  digest: pattern(digest), purpose: choices(...purposes), settingsVersion: integer(), membershipId: id,
  outletId: id, issuedAt: date, expiresAt: date,
});
const refreshSessions = { $and: [sessionsValidator, { $jsonSchema: partial({ settingsGrant: grant, version: integer() }) },
  { $or: [absent('settingsGrant'), { $expr: { $and: [
    { $eq: ['$_id','$familyId'] }, { $gt: ['$settingsGrant.expiresAt','$settingsGrant.issuedAt'] },
    { $lte: ['$settingsGrant.expiresAt','$expiresAt'] },
    { $lte: [{ $subtract: ['$settingsGrant.expiresAt','$settingsGrant.issuedAt'] }, 300000] },
  ] } }] },
] };
const audit = shape({
  ...common, actorId: id, targetId: id, targetType: choices('settings','outlet','taxRate','attachment'),
  action: choices(...Object.keys(events)), correlationId: text(128), occurredAt: date,
  outletId: id, domain: choices('settings'), settingsVersion: integer(),
  changedFields: { bsonType: 'array', minItems: 1, maxItems: 32, uniqueItems: true, items: text(64) },
}, ['outletId']);
const auditLogs = { $and: [{ $jsonSchema: manifest.auditLogs.schema }, { $or: [
  { action: { $not: { $regex: '^settings\\.' } }, ...absent('domain'), ...absent('settingsVersion'), ...absent('changedFields') },
  { $and: [{ $jsonSchema: audit }, { $or: Object.entries(events).map(([action, fields]) => ({
    action, ...(action === 'settings.outlet.update' ? present('outletId') : {}),
    $expr: { $setIsSubset: ['$changedFields', fields] },
  })) }] },
] }] };
const taxRates = { $and: [
  { $jsonSchema: shape({ ...mutable, categoryId: id, categoryName: text(100), treatment: choices(...treatments),
    rate: { bsonType: 'decimal', minimum: 0, maximum: 100 }, sourceRef: text(120),
    effectiveFrom: pattern(day), effectiveTo: pattern(day),
  }, ['effectiveTo']) },
  // Decimal128 NaN, infinities and excess fractional places cannot pass the canonical string check.
  { $expr: { $regexMatch: { input: { $toString: '$rate' }, regex: pattern(percent).pattern } } },
  { $or: [{ treatment: 'taxable', rate: { $gt: 0 } }, { treatment: { $ne: 'taxable' }, rate: 0 }] },
  { $or: [absent('effectiveTo'), { $expr: { $lt: ['$effectiveFrom','$effectiveTo'] } }] },
] };
const attachments = { $and: [
  { $jsonSchema: shape({ ...mutable, uploadedBy: id, objectKey: pattern(objectKeyPattern),
    purpose: choices('logo','signature'), mime: choices('image/png','image/jpeg'), checksum: pattern(digest),
    status: choices(...states), storage: choices('local'), hold: bool, codecVersion: text(32),
    transitionedAt: date, width: integer(), height: integer(), sizeBytes: integer(),
  }, ['hold']) },
  { $or: Object.entries(mediaLimits).map(([purpose, limit]) => ({
    purpose, width: { $lte: limit.width }, height: { $lte: limit.height }, sizeBytes: { $lte: limit.sizeBytes },
  })) },
] };
const idempotencyKeys = { $jsonSchema: shape({
  ...common, actorId: id, operation: choices('settings.v1'), key: pattern(keyPattern), requestHash: pattern(digest),
  digestKeyId: text(64), resultId: id, responseCode: { ...integer(), enum: [200,201] },
  settingsVersion: integer(), changed: bool, rateVersion: integer(), outletVersion: integer(),
}, ['rateVersion','outletVersion']) };

export const validators: Record<string, Doc> = {
  outlets, refreshSessions, auditLogs, taxRates, attachments, idempotencyKeys, settings,
};
