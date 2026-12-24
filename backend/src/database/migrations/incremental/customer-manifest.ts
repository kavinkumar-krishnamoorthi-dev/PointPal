import { createHash } from 'node:crypto';
import { mongo } from 'mongoose';
import { ensure } from '../../atlas/guards';
import { ids, ledger } from '../../atlas/plan';
import { customerIndexes } from '../../customer-schema';
import { customerValidators } from './customer-validators';
import { book, checksum as previous, Entry, expected, inspect, migrationId as from, namespaces, signature, validControl } from './manifest';

export const migrationId='007-customer-management-expand';
export const operations=[
  {kind:'data' as const,label:'backfill.customerKeys'},
  ...customerIndexes.map(([collection,name,key])=>({kind:'index' as const,label:name,collection,index:{name,key}})),
  ...Object.entries(customerValidators).map(([collection,validator])=>({kind:'validator' as const,collection,
    label:'collMod.'+collection,options:{validator,validationLevel:'strict',validationAction:'error'}})),
];
export const labels=operations.map(op=>op.label);
export const checksum=createHash('sha256').update(JSON.stringify({previous,migrationId,normalization:'cm.v1',operations})).digest('hex');
const predecessor=[...ids,from];
const boundaries=Array.from({length:operations.length+1},(_,i)=>{
  const specs=expected(9);
  for(const step of operations.slice(0,i)) {
    if(step.kind==='index') specs.get(step.collection)!.indexes.push(step.index);
    if(step.kind==='validator') specs.get(step.collection)!.options=step.options;
  }
  return new Map([...specs].map(([key,value])=>[key,signature(value)]));
});

type Control=Entry & {highWater?:mongo.ObjectId};
function terminal(rows:Entry[], sequence:string[]) {
  let last=0;
  ensure(rows.length===sequence.length,'ledger-length');
  rows.forEach((row,i)=>{
    ensure(row._id===sequence[i] && Object.keys(row).length===2 && row.appliedAt instanceof Date
      && Number.isFinite(row.appliedAt.getTime()) && row.appliedAt.getTime()>=last,'terminal-state');
    last=row.appliedAt.getTime();
  });
  return last;
}
export async function inspectCustomer(db:mongo.Db) {
  ensure(previous==='415a475a82ef004b447ec2f488398080e5ceb4f79fab30b1738d4341d365cc59','006-checksum');
  const rows=await book(db).find().sort({_id:1}).limit(8).toArray();
  const last=terminal(rows.slice(0,6),predecessor);
  ensure(rows.length<=7,'unexpected-migration');
  const row:Control|undefined=rows[6];
  const done=!!row && 'appliedAt' in row;
  let control:Control|undefined;
  if(done) terminal(rows,[...predecessor,migrationId]);
  else if(row) {
    const {highWater,...rest}=row;
    ensure(validControl(rest,{migrationId,checksum,from,labels}) && rest.startedAt!.getTime()>=last
      && (highWater===undefined || highWater instanceof mongo.ObjectId),'invalid-007-control');
    control=row;
  }
  const recorded=control?.ordinal??(done?operations.length:0);
  const objects=await db.listCollections({},{nameOnly:false}).toArray();
  ensure(objects.length===namespaces.length,'collection-inventory');
  let indexes=0,validators=0;
  const actual=new Map<string,string>();
  await Promise.all(objects.map(async obj=>{
    ensure(obj.type==='collection' && namespaces.includes(obj.name),'unknown-collection');
    const list=(await db.collection(obj.name).indexes()).map(({v,ns,...index})=>{
      ensure(v===2 && (!ns || ns===db.databaseName+'.'+obj.name),'index-version');
      return index;
    });
    actual.set(obj.name,signature({options:obj.options??{},indexes:list}));
    indexes+=list.length;
    if(obj.options?.validator) validators++;
  }));
  const matches=(i:number)=>namespaces.every(n=>actual.get(n)===boundaries[i]?.get(n));
  const installed=matches(recorded)?recorded:recorded+1;
  ensure(installed===recorded || (control && recorded>=1 && matches(installed)),'007-drift');
  return {done,control,recorded,installed,last,inventory:{application:objects.length-1,ledger:1,automatic:objects.length,
    secondary:indexes-objects.length,indexes,validators,deferred:objects.length-1-validators,applied:done?7:6}};
}

// Only concurrent readers share a running verification. Never cache a completed inventory.
const checking=new WeakMap<mongo.Db,Promise<number>>();
async function verify(db:mongo.Db) {
  const n=await book(db).countDocuments();
  if(n===6 && (await inspect(db)).done) return 6;
  if(n===7 && (await inspectCustomer(db)).done) return 7;
  throw new Error('Unsupported schema');
}
export function readiness(db:mongo.Db) {
  let work=checking.get(db);
  if(!work) {
    work=verify(db).finally(()=>checking.delete(db));
    checking.set(db,work);
  }
  return work;
}
export async function assertTerminal(db:mongo.Db, session:mongo.ClientSession,version:number) {
  terminal(await db.collection<Entry>(ledger).find({},{session}).sort({_id:1}).limit(8).toArray(),
    version===7?[...predecessor,migrationId]:predecessor);
}
