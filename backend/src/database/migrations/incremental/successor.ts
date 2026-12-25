import { randomUUID } from 'node:crypto';
import { mongo } from 'mongoose';
import { ensure } from '../../atlas/guards';
import { book, Entry, expected, majority, namespaces, signature, validControl } from './manifest';
import type { Checkpoint } from './run';
import { applyPrerequisites, checkedDatabase, Command, Evidence } from './target';

// The verified expansion protocol shared by every migration after 006.
export type Control=Entry & {highWater?:mongo.ObjectId};
export type Owner={_id:string;runId:string;state:'applying';attempt:number;checksum:string};
type Rule={validator:mongo.Document;validationLevel:string;validationAction:string};
export type Operation={label:string} & (
  {kind:'data'} |
  {kind:'index';collection:string;index:{name:string;key:mongo.Document}} |
  {kind:'validator';collection:string;options:Rule});
type Specs=ReturnType<typeof expected>;

export function terminal(rows:Entry[], sequence:readonly string[]) {
  let last=0;
  ensure(rows.length===sequence.length,'ledger-length');
  rows.forEach((row,i)=>{
    ensure(row._id===sequence[i] && Object.keys(row).length===2 && row.appliedAt instanceof Date
      && Number.isFinite(row.appliedAt.getTime()) && row.appliedAt.getTime()>=last,'terminal-state');
    last=row.appliedAt.getTime();
  });
  return last;
}

export function successor({migrationId,checksum,sequence,base,operations}:{
  migrationId:string;checksum:string;sequence:readonly string[];base:Specs;operations:readonly Operation[];
}) {
  const number=migrationId.slice(0,3), labels=operations.map(op=>op.label), applied=sequence.length;
  ensure(operations[0].kind==='data' && operations.slice(1).every(op=>op.kind!=='data'),'successor-manifest');
  const after=(progress:number):Specs=>{
    const specs:Specs=new Map([...base].map(([name,spec])=>[name,{options:spec.options,indexes:[...spec.indexes]}]));
    for(const step of operations.slice(0,progress)) {
      if(step.kind==='index') specs.get(step.collection)!.indexes.push(step.index);
      if(step.kind==='validator') specs.get(step.collection)!.options=step.options;
    }
    return specs;
  };
  const boundaries=Array.from({length:operations.length+1},(_,i)=>
    new Map([...after(i)].map(([name,spec])=>[name,signature(spec)])));

  async function inspect(db:mongo.Db) {
    const rows=await book(db).find().sort({_id:1}).limit(applied+2).toArray();
    const last=terminal(rows.slice(0,applied),sequence);
    ensure(rows.length<=applied+1,'unexpected-migration');
    const row:Control|undefined=rows[applied];
    const done=!!row && 'appliedAt' in row;
    let control:Control|undefined;
    if(done) terminal(rows,[...sequence,migrationId]);
    else if(row) {
      const {highWater,...rest}=row;
      ensure(validControl(rest,{migrationId,checksum,from:sequence[applied-1],labels}) && rest.startedAt!.getTime()>=last
        && (highWater===undefined || highWater instanceof mongo.ObjectId),'invalid-'+number+'-control');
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
    ensure(installed===recorded || (control && recorded>=1 && matches(installed)),number+'-drift');
    return {done,control,recorded,installed,last,inventory:{application:objects.length-1,ledger:1,automatic:objects.length,
      secondary:indexes-objects.length,indexes,validators,deferred:objects.length-1-validators,applied:applied+Number(done)}};
  }
  return {migrationId,checksum,sequence:[...sequence,migrationId],labels,operations,specs:after(operations.length),inspect};
}

export async function runSuccessor(client:mongo.MongoClient,command:Command,plan:{
  manifest:ReturnType<typeof successor>; indexes:number; validators:number;
  data:(db:mongo.Db,state:{full:boolean;done:boolean;control?:Control})=>Promise<{counts:Record<string,number>;digest:string}>;
  prepare?:(db:mongo.Db,owner:Owner,checkpoint?:Checkpoint)=>Promise<void>;
},evidence?:Evidence,checkpoint?:Checkpoint) {
  const {manifest:{migrationId,checksum,sequence,labels,operations,inspect},data}=plan;
  ensure(!checkpoint || command.target==='local','no-atlas-hooks');
  const db=await checkedDatabase(client,command);
  const initial=await inspect(db);
  const {done,control,installed,recorded}=initial;
  const start=await data(db,{full:recorded>0,done,control});
  if(control) ensure(control.dataDigest===start.digest,'data-changed');
  const summary={migrationId,checksum,counts:start.counts,inventory:initial.inventory,completed:done,
    state:done?'completed':control?.state??'pending',pending:labels.slice(installed),runId:control?.runId,installed,recorded};
  if(command.mode==='verify') ensure(done,'incomplete');
  if(command.mode!=='apply'||done) return summary;
  applyPrerequisites(evidence,checksum);
  const ledger=book(db),now=new Date();
  ensure(now.getTime()>=initial.last,'clock');
  const owner:Owner={_id:migrationId,runId:randomUUID(),state:'applying',attempt:(control?.attempt??0)+1,checksum};
  if(control) {
    ensure(command.resume===control.runId && evidence.stoppedRun===control.runId,'recovery-review-required');
    const lock=await ledger.replaceOne(control,{...control,...owner,heartbeat:now},{writeConcern:majority});
    ensure(lock.matchedCount===1,'takeover-race');
  } else {
    ensure(!command.resume,'no-interrupted-run');
    await ledger.insertOne({...owner,from:sequence[sequence.length-2],ordinal:0,operation:labels[0],startedAt:now,heartbeat:now,
      history:[],dataDigest:start.digest},{writeConcern:majority});
  }
  try {
    ensure((await data(db,{full:recorded>0,done:false,control})).digest===start.digest,'source-change');
    for(let i=recorded;i<operations.length;i++) {
      await checkedDatabase(client,command);
      const step=operations[i],prior=await inspect(db);
      ensure(prior.control?.runId===owner.runId && prior.recorded===i,'ownership-lost');
      if(prior.installed===i) {
        await checkpoint?.('before',i);
        const lock=await ledger.updateOne({...owner,ordinal:i},{$set:{heartbeat:new Date()}},{writeConcern:majority});
        ensure(lock.matchedCount===1,'ownership-lost');
        if(step.kind==='data') {
          await plan.prepare?.(db,owner,checkpoint);
          ensure((await data(db,{full:true,done:false})).digest===start.digest,'source-change');
        } else if(step.kind==='index') await db.command({createIndexes:step.collection,indexes:[step.index],writeConcern:majority});
        else await db.command({collMod:step.collection,...step.options,writeConcern:majority});
        await checkpoint?.('installed',i);
      }
      const after=await inspect(db);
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
    const final=await inspect(db);
    ensure(final.control?.runId===owner.runId && final.inventory.indexes===plan.indexes && final.inventory.validators===plan.validators
      && (await data(db,{full:true,done:false})).digest===start.digest,'verification');
    const commit=await ledger.replaceOne({...owner,ordinal:operations.length},{appliedAt:new Date()},{writeConcern:majority});
    ensure(commit.matchedCount===1,'ownership-lost');
    await checkpoint?.('committed',operations.length);
    const verified=await inspect(db);
    ensure(verified.done,'completion');
    return {...summary,state:'completed',completed:true,runId:undefined,pending:[],inventory:verified.inventory,
      installed:operations.length,recorded:operations.length};
  } catch(error) {
    await ledger.updateOne(owner,{$set:{state:'failed',heartbeat:new Date()}},{writeConcern:majority}).catch(()=>undefined);
    throw error;
  }
}
