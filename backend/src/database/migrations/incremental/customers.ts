import { createHash, randomUUID } from 'node:crypto';
import { mongo } from 'mongoose';
import { database, ensure, execution } from '../../atlas/guards';
import { canonicalProfile } from '../../customer-schema';
import { checkedDatabase, Command, Evidence, Grant, Mode, read } from './target';
import { book, Entry, majority, migrationId as from, namespaces } from './manifest';
import { checksum, inspectCustomer, labels, migrationId, operations } from './customer-manifest';
import { customerShape, customerValidators } from './customer-validators';
import { checkData } from './preflight';
import type { Checkpoint } from './run';

type Control=Entry & {highWater?:mongo.ObjectId};
type Owner={_id:string;runId:string;state:'applying';attempt:number;checksum:string};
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
async function data(db:mongo.Db,full:boolean,done:boolean,highWater?:mongo.ObjectId) {
  const rules={...customerValidators};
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
  const command=parse007(argv,env);
  ensure(!checkpoint || command.target==='local','no-atlas-hooks');
  const db=await checkedDatabase(client,command);
  const initial=await inspectCustomer(db);
  const {done,control,installed,recorded}=initial;
  const start=await data(db,recorded>0,done,control?.highWater);
  if(control) ensure(control.dataDigest===start.digest,'data-changed');
  const summary={migrationId,checksum,counts:start.counts,inventory:initial.inventory,completed:done,
    state:done?'completed':control?.state??'pending',pending:labels.slice(installed),runId:control?.runId,installed,recorded};
  if(command.mode==='verify') ensure(done,'incomplete');
  if(command.mode!=='apply'||done) return summary;
  ensure(evidence?.writersStopped===true && evidence.restoreVerified===true && evidence.approvedChecksum===checksum,'apply-prerequisites');
  const ledger=book(db),now=new Date();
  ensure(now.getTime()>=initial.last,'clock');
  const owner:Owner={_id:migrationId,runId:randomUUID(),state:'applying',attempt:(control?.attempt??0)+1,checksum};
  if(control) {
    ensure(command.resume===control.runId && evidence.stoppedRun===control.runId,'recovery-review-required');
    const lock=await ledger.replaceOne(control,{...control,...owner,heartbeat:now},{writeConcern:majority});
    ensure(lock.matchedCount===1,'takeover-race');
  } else {
    ensure(!command.resume,'no-interrupted-run');
    await ledger.insertOne({...owner,from,ordinal:0,operation:labels[0],startedAt:now,heartbeat:now,
      history:[],dataDigest:start.digest},{writeConcern:majority});
  }
  try {
    ensure((await data(db,recorded>0,false,control?.highWater)).digest===start.digest,'source-change');
    for(let i=recorded;i<operations.length;i++) {
      await checkedDatabase(client,command);
      const step=operations[i],prior=await inspectCustomer(db);
      ensure(prior.control?.runId===owner.runId && prior.recorded===i,'ownership-lost');
      if(prior.installed===i) {
        await checkpoint?.('before',i);
        const lock=await ledger.updateOne({...owner,ordinal:i},{$set:{heartbeat:new Date()}},{writeConcern:majority});
        ensure(lock.matchedCount===1,'ownership-lost');
        if(step.kind==='data') {
          await fill(client,db,owner,checkpoint);
          ensure((await data(db,true,false)).digest===start.digest,'source-change');
        } else if(step.kind==='index') await db.command({createIndexes:step.collection,indexes:[step.index],writeConcern:majority});
        else await db.command({collMod:step.collection,...step.options,writeConcern:majority});
        await checkpoint?.('installed',i);
      }
      const after=await inspectCustomer(db);
      ensure(after.installed===(i===0?0:i+1) && after.control?.runId===owner.runId,'operation-verification');
      await checkpoint?.('verified',i);
      const completedAt=new Date();
      const ack=await ledger.updateOne({...owner,ordinal:i},{$set:{ordinal:i+1,operation:labels[i+1]??'verify',
        heartbeat:completedAt,verifiedAt:completedAt},$push:{history:{step:step.label,completedAt,attempt:owner.attempt}}},{writeConcern:majority});
      ensure(ack.matchedCount===1,'ownership-lost');
      await checkpoint?.('recorded',i);
    }
    await checkpoint?.('finalizing',operations.length);
    await checkedDatabase(client,command);
    const final=await inspectCustomer(db);
    ensure(final.control?.runId===owner.runId && final.inventory.indexes===94 && final.inventory.validators===13
      && (await data(db,true,false)).digest===start.digest,'verification');
    const commit=await ledger.replaceOne({...owner,ordinal:operations.length},{appliedAt:new Date()},{writeConcern:majority});
    ensure(commit.matchedCount===1,'ownership-lost');
    await checkpoint?.('committed',operations.length);
    const verified=await inspectCustomer(db);
    ensure(verified.done,'completion');
    return {...summary,state:'completed',completed:true,runId:undefined,pending:[],inventory:verified.inventory,
      installed:operations.length,recorded:operations.length};
  } catch(error) {
    await ledger.updateOne(owner,{$set:{state:'failed',heartbeat:new Date()}},{writeConcern:majority}).catch(()=>undefined);
    throw error;
  }
}
