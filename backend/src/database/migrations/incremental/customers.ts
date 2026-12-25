import { createHash } from 'node:crypto';
import { mongo } from 'mongoose';
import { database, ensure, execution } from '../../atlas/guards';
import { canonicalProfile } from '../../customer-schema';
import { Command, Evidence, Grant, Mode, read } from './target';
import { majority, namespaces } from './manifest';
import { customerManifest, migrationId, operations } from './customer-manifest';
import { customerShape, customerValidators } from './customer-validators';
import { checkData } from './preflight';
import type { Checkpoint } from './run';
import { Control, Owner, runSuccessor } from './successor';

export function local007(argv:string[],env:NodeJS.ProcessEnv) {
  const [scope,mode,base,target,confirm,recovery]=argv;
  ensure(env.NODE_ENV==='test' && scope==='--local-028' && base==='--from=006' && target==='--to='+migrationId
    && ['status','preflight','dry-run','verify','apply'].includes(mode),'local-007-only');
  if(mode==='apply') ensure(confirm==='--confirm=pointpal_test_016:'+migrationId && (argv.length===5 ||
    (argv.length===6 && /^--resume=[a-f0-9-]{36}$/.test(recovery))),'confirmation');
  else ensure(argv.length===4,'read-only-arguments');
  return {mode:mode as Mode,target:'local' as const,resume:recovery?.slice(9)};
}
const atlasGrants:Grant[]=[
  {collection:'',action:'listCollections'},
  ...namespaces.map(collection=>({collection,action:'listIndexes'})),
  ...[...read,'customers'].map(collection=>({collection,action:'find'})),
  ...['insert','update'].map(action=>({collection:'_pointpalMigrations',action})),
  {collection:'customers',action:'update'},
  ...[...new Set(operations.flatMap(op=>op.kind==='index'?[op.collection]:[]))].map(collection=>({collection,action:'createIndex'})),
  ...operations.flatMap(op=>op.kind==='validator'?[{collection:op.collection,action:'collMod'}]:[]),
];
export const targets007=(argv:string[])=>argv[0]==='--local-028'||(argv[0]==='--atlas-sandbox'&&argv[3]==='--to='+migrationId);
export function parse007(argv:string[],env:NodeJS.ProcessEnv):Command {
  if(argv[0]!=='--atlas-sandbox') return local007(argv,env);
  const [scope,mode,base,target,confirm,recovery]=argv;
  execution([scope,'status'],env);
  ensure(['status','preflight','dry-run','verify','apply'].includes(mode)
    && base==='--from=006' && target==='--to='+migrationId,'mode-version');
  if(mode==='apply') {
    ensure(confirm==='--confirm='+database+':'+migrationId,'confirmation');
    ensure(argv.length===5 || (argv.length===6
      && /^--resume=[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(recovery)),'resume');
  } else ensure(argv.length===4,'read-only-arguments');
  return {mode:mode as Mode,target:'atlas',resume:recovery?.slice(9),grants:atlasGrants};
}
// A later migration passes its own shared-collection rules.
export async function customerData(db:mongo.Db,full:boolean,done:boolean,highWater?:mongo.ObjectId,later:Record<string,mongo.Document>={}) {
  const rules={...customerValidators,...later};
  if(!full) rules.customers={$jsonSchema:{...customerShape,required:customerShape.required.filter(k=>k!=='nameKey')}};
  const {fingerprint,counts}=await checkData(db,false,rules);
  if(!done) {
    ensure(!await db.collection('auditLogs').findOne({domain:'customers'}) &&
      !await db.collection('idempotencyKeys').findOne({operation:'customers.v1'}),'premature-customer-writes');
  }
  const digest=createHash('sha256').update(fingerprint);
  const tenants=new Set((await db.collection('tenants').distinct('_id')).map(String));
  const links=new Set<string>();
  for await(const m of db.collection('memberships').find({},{projection:{tenantId:1,userId:1}}))
    links.add(String(m.tenantId)+':'+String(m.userId));
  for await(const row of db.collection('customers').find().sort({_id:1})) {
    ensure(tenants.has(String(row.tenantId)) && ['createdBy','updatedBy','archivedBy'].every(k=>
      !row[k] || links.has(String(row.tenantId)+':'+String(row[k]))),'customer-reference');
    ensure(row.createdAt<=row.updatedAt && !!row.archivedAt===!!row.archivedBy &&
      (!row.archivedAt || (!row.active && row.createdAt<=row.archivedAt && row.archivedAt<=row.updatedAt)),
      'customer-lifecycle');
    const keys=canonicalProfile(row);
    for(const k of ['nameKey','emailKey','phoneKey'] as const) {
      if(full || row[k]!==undefined || (highWater && String(row._id)<=String(highWater))) ensure(row[k]===keys[k],'customer-key');
      delete row[k];
    }
    digest.update(mongo.BSON.serialize(row));
  }
  if(done) {
    for(const [name,match,field] of [
      ['auditLogs',{domain:'customers'},'targetId'],
      ['idempotencyKeys',{operation:'customers.v1'},'resultId'],
    ] as const) {
      const missing=await db.collection(name).aggregate([
        {$match:match},
        {$lookup:{from:'customers',localField:field,foreignField:'_id',as:'target'}},
        {$unwind:{path:'$target',preserveNullAndEmptyArrays:true}},
        {$match:{$expr:{$ne:['$tenantId','$target.tenantId']}}},{$limit:1},{$project:{_id:1}},
      ]).hasNext();
      ensure(!missing,'customer-history-reference');
    }
  }
  return {counts,digest:digest.digest('hex')};
}
async function fill(client:mongo.MongoClient,db:mongo.Db,owner:Owner,checkpoint?:Checkpoint) {
  const rows=db.collection('customers'), ledger=db.collection<Control>('_pointpalMigrations');
  for(;;) {
    const n=await client.withSession(session=>session.withTransaction(async()=>{
      const progress=await ledger.findOne({...owner,ordinal:0},{session});
      ensure(progress,'ownership-lost');
      const batch=await rows.find(progress.highWater?{_id:{$gt:progress.highWater}}:{},{session}).sort({_id:1}).limit(100).toArray();
      if(!batch.length) return 0;
      const writes=batch.flatMap(row=>{
        const missing=Object.entries(canonicalProfile(row)).filter(([key,value])=>{
          ensure(row[key]===undefined || row[key]===value,'customer-key');
          return row[key]===undefined;
        });
        if(!missing.length) return [];
        return [{updateOne:{
          filter:{_id:row._id,tenantId:row.tenantId,version:row.version,$expr:{$eq:['$$ROOT',{$literal:row}]}},
          update:{$set:Object.fromEntries(missing)},
        }}];
      });
      if(writes.length) {
        const result=await rows.bulkWrite(writes,{session});
        ensure(result.matchedCount===writes.length,'source-drift');
      }
      const verified=await rows.find({_id:{$in:batch.map(r=>r._id)}},{session}).toArray();
      ensure(verified.length===batch.length && verified.every(r=>Object.entries(canonicalProfile(r)).every(([k,v])=>r[k]===v)),'backfill');
      const write=await ledger.updateOne({...owner,ordinal:0},{$set:{highWater:batch.at(-1)!._id,heartbeat:new Date()}},{session});
      ensure(write.matchedCount===1,'ownership-lost');
      return batch.length;
    },{readConcern:{level:'snapshot'},writeConcern:majority}));
    if(!n) return;
    await checkpoint?.('batch',0);
  }
}

export async function runCustomers(client:mongo.MongoClient,argv:string[],env:NodeJS.ProcessEnv,
  evidence?:Evidence,checkpoint?:Checkpoint) {
  return runSuccessor(client,parse007(argv,env),{
    manifest:customerManifest,indexes:94,validators:13,
    data:(db,{full,done,control})=>customerData(db,full,done,control?.highWater),
    prepare:(db,owner,hook)=>fill(client,db,owner,hook),
  },evidence,checkpoint);
}
