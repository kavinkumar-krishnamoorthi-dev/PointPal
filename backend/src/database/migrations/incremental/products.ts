import { createHash } from 'node:crypto';
import { mongo } from 'mongoose';
import { ensure } from '../../atlas/guards';
import { canonicalProduct } from '../../product-schema';
import { customerData } from './customers';
import { migrationId, operations, productManifest } from './product-manifest';
import { productValidators } from './product-validators';
import type { Checkpoint } from './run';
import { runSuccessor } from './successor';
import { Command, Evidence, Mode, parseAtlasSuccessor, successorGrants } from './target';

const atlasGrants=successorGrants(operations,['customers','products']);
export const targets008=(argv:string[])=>argv[0]==='--local-034'||(argv[0]==='--atlas-sandbox'&&argv[3]==='--to='+migrationId);
export function parse008(argv:string[],env:NodeJS.ProcessEnv):Command {
  if(argv[0]==='--atlas-sandbox') return parseAtlasSuccessor(argv,env,'007',migrationId,atlasGrants);
  const [scope,mode,base,target,confirm,recovery]=argv;
  ensure(env.NODE_ENV==='test' && scope==='--local-034' && base==='--from=007' && target==='--to='+migrationId
    && ['status','preflight','dry-run','verify','apply'].includes(mode),'local-008-only');
  if(mode==='apply') ensure(confirm==='--confirm=pointpal_test_016:'+migrationId && (argv.length===5 ||
    (argv.length===6 && /^--resume=[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(recovery))),'confirmation');
  else ensure(argv.length===4,'read-only-arguments');
  return {mode:mode as Mode,target:'local',resume:recovery?.slice(9)};
}

async function checkProducts(db:mongo.Db) {
  const links=new Set<string>(),categories=new Set<string>();
  for await(const m of db.collection('memberships').find({},{projection:{tenantId:1,userId:1}}))
    links.add(String(m.tenantId)+':'+String(m.userId));
  for await(const r of db.collection('taxRates').find({},{projection:{tenantId:1,categoryId:1}}))
    categories.add(String(r.tenantId)+':'+String(r.categoryId));
  for await(const row of db.collection('products').find()) {
    const owned=(k:string)=>String(row.tenantId)+':'+String(row[k]);
    ensure(['createdBy','updatedBy','archivedBy'].every(k=>!row[k] || links.has(owned(k)))
      && (!row.taxCategoryId || categories.has(owned('taxCategoryId'))),'product-reference');
    ensure(!row.archivedAt || (row.createdAt<=row.archivedAt && row.archivedAt<=row.updatedAt),'product-lifecycle');
    const keys:Record<string,unknown>=canonicalProduct(row);
    ensure(['nameKey','skuNormalized','categoryKey'].every(k=>row[k]===keys[k]),'product-key');
  }
  for(const [name,match,field] of [
    ['auditLogs',{domain:'products'},'targetId'],['idempotencyKeys',{operation:'products.v1'},'resultId'],
  ] as const) {
    const missing=await db.collection(name).aggregate([
      {$match:match},
      {$lookup:{from:'products',localField:field,foreignField:'_id',as:'target'}},
      {$unwind:{path:'$target',preserveNullAndEmptyArrays:true}},
      {$match:{$expr:{$ne:['$tenantId','$target.tenantId']}}},{$limit:1},{$project:{_id:1}},
    ]).hasNext();
    ensure(!missing,'product-history-reference');
  }
}
export async function productData(db:mongo.Db,done:boolean,validators=productValidators) {
  // No release has written products before 008. Never guess the origin of an existing row.
  if(!done) {
    const products=await db.collection('products').countDocuments();
    ensure(!products,'products-not-empty '+products);
    ensure(!await db.collection('auditLogs').findOne({domain:'products'}) &&
      !await db.collection('idempotencyKeys').findOne({operation:/^products\./}),'premature-product-writes');
  }
  const {counts,digest}=await customerData(db,true,true,undefined,validators);
  if(done) await checkProducts(db);
  return {counts,digest:createHash('sha256').update(digest).digest('hex')};
}

export async function runProducts(client:mongo.MongoClient,argv:string[],env:NodeJS.ProcessEnv,
  evidence?:Evidence,checkpoint?:Checkpoint) {
  return runSuccessor(client,parse008(argv,env),{manifest:productManifest,indexes:100,validators:14,
    data:(db,{done})=>productData(db,done)},evidence,checkpoint);
}
