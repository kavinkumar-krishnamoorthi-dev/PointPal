import { createHash } from 'node:crypto';
import { mongo } from 'mongoose';
import { ids, ledger, operations } from '../../atlas/plan';
import { ensure } from '../../atlas/guards';
import { expansionIndexes } from '../../business-settings';
import { validators } from './validators';

export const migrationId = '006-business-settings-expand';
export const steps = [
  ...expansionIndexes.map(({collection, name, key}) => ({ kind: 'index' as const, collection, index: { name, key } })),
  ...Object.entries(validators).map(([collection, validator]) => ({ kind: 'validator' as const, collection,
    options: { validator, validationLevel: 'strict', validationAction: 'error' } })),
];
export const labels = steps.map(s => s.kind === 'index' ? s.index.name : 'collMod.' + s.collection);
export const checksum = createHash('sha256').update(JSON.stringify({ migrationId, operations, steps })).digest('hex');
export const majority = { w: 'majority' as const };
type Doc = mongo.Document;
type Spec = { options: Doc; indexes: Doc[] };
export function expected(progress: number) {
  const map = new Map<string, Spec>();
  for (const step of operations) {
    if (step.action === 'create') map.set(step.name, { options: step.options, indexes: [{ name: '_id_', key: { _id: 1 } }] });
    if (step.action === 'index') map.get(step.name)!.indexes.push(step.index);
    if (step.action === 'collMod') map.get(step.name)!.options = step.options;
  }
  for (const step of steps.slice(0, progress)) {
    const spec = map.get(step.collection)!;
    if (step.kind === 'index') spec.indexes.push(step.index);
    else spec.options = step.options;
  }
  return map;
}
export const namespaces = [...expected(0).keys()];
ensure(namespaces.length === 29 && steps.length === 9, 'manifest');

function canonical(value: unknown): string {
  return JSON.stringify(value, (_, v) => v && typeof v === 'object' && !Array.isArray(v)
    ? Object.fromEntries(Object.keys(v).sort().map(k => [k, v[k]])) : v);
}
export function signature(spec: Spec) {
  return canonical([spec.options, spec.indexes.map(({background, ...i}) =>
    ({spec:i, keys:Object.entries(i.key)})).sort((a,b) => a.spec.name.localeCompare(b.spec.name))]);
}
const boundaries = Array.from({length: steps.length + 1}, (_, i) =>
  new Map([...expected(i)].map(([name, spec]) => [name, signature(spec)])));

export type Entry = { _id: string; appliedAt?: Date; runId?: string; dataDigest?: string; checksum?: string; from?: string;
  state?: 'applying' | 'failed'; ordinal?: number; attempt?: number; startedAt?: Date; heartbeat?: Date;
  operation?: string; verifiedAt?: Date; history?: { step: string; completedAt: Date; attempt: number }[] };
export const book = (db: mongo.Db) => db.collection<Entry>(ledger);
export function validControl(row: Entry, version = {migrationId,checksum,from:ids[4],labels}) {
  const {migrationId:target,checksum:digest,from,labels:sequence}=version;
  const n = row.ordinal;
  return row._id === target && row.checksum === digest && row.from === from
    && Object.keys(row).every(k => ['_id','dataDigest','checksum','from','state','runId','attempt','ordinal','startedAt','heartbeat','operation','verifiedAt','history'].includes(k))
    && typeof row.dataDigest === 'string' && /^[0-9a-f]{64}$/.test(row.dataDigest)
    && typeof row.runId === 'string' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(row.runId)
    && ['applying','failed'].includes(row.state!) && Number.isSafeInteger(row.attempt) && row.attempt! > 0
    && row.startedAt instanceof Date && row.heartbeat instanceof Date && row.startedAt <= row.heartbeat
    && typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= sequence.length
    && row.operation === (sequence[n] ?? 'verify') && Array.isArray(row.history) && row.history.length === n
    && (n === 0 ? row.verifiedAt === undefined : row.verifiedAt instanceof Date
      && row.verifiedAt.getTime() === row.history[n-1]?.completedAt?.getTime())
    && row.history.every((item,i) => item.step === sequence[i] && item.completedAt instanceof Date
      && item.completedAt >= (i ? row.history![i-1].completedAt : row.startedAt!)
      && item.completedAt <= row.heartbeat! && (!i || item.attempt >= row.history![i-1].attempt)
      && Number.isSafeInteger(item.attempt) && item.attempt > 0 && item.attempt <= row.attempt! && Object.keys(item).length === 3);
}

export async function inspect(db: mongo.Db) {
  const rows = await book(db).find().sort({_id: 1}).limit(7).toArray();
  ensure(rows.length === 5 || rows.length === 6, 'ledger-size');
  let control: Entry | undefined;
  const completed: string[] = [];
  let last = 0;
  for (const [i, row] of rows.entries()) {
    ensure(row._id === (ids[i] ?? migrationId), 'ledger-order');
    if (i === 5 && validControl(row) && row.startedAt!.getTime() >= last) { control = row; continue; }
    ensure(row.appliedAt instanceof Date && row.appliedAt.getTime() >= last && Object.keys(row).length === 2, 'ledger-format');
    last = row.appliedAt.getTime();
    completed.push(row._id);
  }
  const objects = await db.listCollections({}, {nameOnly:false}).toArray();
  ensure(objects.length === namespaces.length, 'collection-inventory');
  let indexes = 0, rules = 0;
  const actual = new Map<string,string>();
  for (const obj of objects) {
    ensure(obj.type === 'collection' && namespaces.includes(obj.name), 'unknown-collection');
    const list = (await db.collection(obj.name).indexes()).map(({v, ns, ...idx}) => {
      ensure(v === 2 && (!ns || ns === db.databaseName + '.' + obj.name), 'index-version');
      return idx;
    });
    indexes += list.length;
    if (obj.options?.validator) rules++;
    actual.set(obj.name, signature({options: obj.options ?? {}, indexes: list}));
  }
  const installed = boundaries.findIndex(b => namespaces.every(name => actual.get(name) === b.get(name)));
  const done = completed.length === 6;
  const recorded = control?.ordinal ?? (done ? steps.length : 0);
  ensure(installed === recorded || (control && installed === recorded + 1), 'index-validator-or-progress-drift');
  return { control, installed, recorded, done, last, inventory: {
    application: objects.length - 1, ledger: 1, automatic: objects.length, secondary: indexes - objects.length,
    indexes, validators: rules, deferred: objects.length - 1 - rules, applied: completed.length,
  } };
}
