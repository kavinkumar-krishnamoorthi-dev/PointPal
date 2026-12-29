import { mongo } from 'mongoose';
import { ledger } from '../../atlas/plan';
import { customerManifest } from './customer-manifest';
import { book, Entry, inspect } from './manifest';
import { inventoryManifest } from './inventory-manifest';
import { purchaseManifest } from './purchase-manifest';
import { productManifest } from './product-manifest';
import { terminal } from './successor';

// Each supported version has its own complete verifier. A ledger count only selects one.
const versions=new Map<number,{sequence:readonly string[];inspect:(db:mongo.Db)=>Promise<{done:boolean}>}>([
  [6,{sequence:customerManifest.sequence.slice(0,6),inspect}],
  [7,customerManifest],
  [8,productManifest],
  [9,inventoryManifest],
  [10,purchaseManifest],
]);

// Only concurrent readers share a running verification. Never cache a completed inventory.
const checking=new WeakMap<mongo.Db,Promise<number>>();
async function verify(db:mongo.Db) {
  const n=await book(db).countDocuments();
  if((await versions.get(n)?.inspect(db))?.done) return n;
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
export async function assertTerminal(db:mongo.Db,session:mongo.ClientSession,version:number) {
  const expected=versions.get(version);
  if(!expected) throw new Error('Unsupported schema');
  terminal(await db.collection<Entry>(ledger).find({},{session}).sort({_id:1}).limit(expected.sequence.length+1).toArray(),
    expected.sequence);
}
