import { createHash } from 'node:crypto';
import { mongo } from 'mongoose';
import { ensure } from '../../atlas/guards';
import { canonicalSupplier } from '../../supplier-schema';
import { inventoryData, stock } from './inventory';
import { inventoryValidators } from './inventory-validators';
import { migrationId, purchaseManifest } from './purchase-manifest';
import { purchaseValidators } from './purchase-validators';
import type { Checkpoint } from './run';
import { runSuccessor } from './successor';
import { Command, Evidence, Mode } from './target';

const documents=['purchases','supplierPayments','purchaseReturns','documentBalances'];
const rules={...inventoryValidators,...purchaseValidators};
// The Atlas target is added only by the separately approved release stage.
export const targets010=(argv:string[])=>argv[0]==='--local-047'||(argv[0]==='--atlas-sandbox'&&argv[3]==='--to='+migrationId);
export function parse010(argv:string[],env:NodeJS.ProcessEnv):Command {
  const [scope,mode,base,target,confirm,recovery]=argv;
  ensure(env.NODE_ENV==='test' && scope==='--local-047' && base==='--from=009' && target==='--to='+migrationId
    && ['status','preflight','dry-run','verify','apply'].includes(mode),'local-010-only');
  if(mode==='apply') ensure(confirm==='--confirm=pointpal_test_016:'+migrationId && (argv.length===5 ||
    (argv.length===6 && /^--resume=[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(recovery))),'confirmation');
  else ensure(argv.length===4,'read-only-arguments');
  return {mode:mode as Mode,target:'local',resume:recovery?.slice(9)};
}

async function checkSuppliers(db:mongo.Db) {
  const links=new Set<string>();
  for await(const m of db.collection('memberships').find({},{projection:{tenantId:1,userId:1}})) links.add(m.tenantId+':'+m.userId);
  for await(const row of db.collection('suppliers').find()) {
    ensure(['createdBy','updatedBy','archivedBy'].every(k=>!row[k] || links.has(row.tenantId+':'+row[k])),'supplier-reference');
    ensure(!row.archivedAt || (row.createdAt<=row.archivedAt && row.archivedAt<=row.updatedAt),'supplier-lifecycle');
    const keys=canonicalSupplier(row);
    ensure((['nameKey','phoneKey','emailKey'] as const).every(k=>row[k]===keys[k]),'supplier-key');
  }
  for(const [name,match,field] of [
    ['auditLogs',{domain:'suppliers'},'targetId'],['idempotencyKeys',{operation:'suppliers.v1'},'resultId'],
  ] as const) {
    const missing=await db.collection(name).aggregate([
      {$match:match},{$lookup:{from:'suppliers',localField:field,foreignField:'_id',as:'target'}},
      {$unwind:{path:'$target',preserveNullAndEmptyArrays:true}},
      {$match:{$expr:{$ne:['$tenantId','$target.tenantId']}}},{$limit:1},{$project:{_id:1}},
    ]).hasNext();
    ensure(!missing,'supplier-history-reference');
  }
}
async function data(db:mongo.Db,done:boolean) {
  // No release has written these collections before 010. Never guess the origin of an existing row.
  if(!done) {
    let rows=0;
    for(const name of ['suppliers',...documents]) rows+=await db.collection(name).countDocuments();
    ensure(!rows,'purchases-not-empty '+rows);
    ensure(!await db.collection('auditLogs').findOne({domain:{$in:['suppliers','purchases']}}) &&
      !await db.collection('idempotencyKeys').findOne({operation:/^(?:suppliers|purchases)\./}),'premature-purchase-writes');
  }
  const {counts,digest}=await inventoryData(db,true,rules);
  const hash=createHash('sha256').update(digest);
  for(const name of stock)
    for await(const row of db.collection(name).find({},{raw:true}).sort({_id:1})) hash.update(row as unknown as Buffer);
  if(done) {
    await checkSuppliers(db);
    // Bills are verified against stock and balances once stage 048 can write them. Fail closed until then.
    for(const name of documents) ensure(!await db.collection(name).findOne(),'purchase-check-unavailable');
  }
  return {counts,digest:hash.digest('hex')};
}
export async function runPurchases(client:mongo.MongoClient,argv:string[],env:NodeJS.ProcessEnv,
  evidence?:Evidence,checkpoint?:Checkpoint) {
  return runSuccessor(client,parse010(argv,env),{manifest:purchaseManifest,indexes:115,validators:21,
    data:(db,{done})=>data(db,done)},evidence,checkpoint);
}
