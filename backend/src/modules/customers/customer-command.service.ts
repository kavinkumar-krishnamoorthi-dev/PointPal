import { Injectable } from '@nestjs/common';
import { isDeepStrictEqual } from 'node:util';
import { mongo, Types } from 'mongoose';
import { DatabaseUnavailable } from '../../common/failure-diagnostics';
import { CustomerConflict } from '../../common/http';
import { Actor, CustomerRepository, hints, identity, profileOf, Row, Scope } from './customer.repository';
import { Command, comparisons, derived, fields, merged, Profile, writable } from './customer.dto';
import { confirmation, confirmed, digest, same } from './customer-security';
import { receipt, receiptOf } from './customer-query.service';

const order=Object.keys(comparisons) as (keyof typeof comparisons)[];
async function matches(s:Scope,p:Profile,current?:Row) {
  const values={...p,...derived(p)};
  const candidates=new Map<string,Row>();
  for(const field of order) {
    const indexed=comparisons[field],value=values[indexed];
    if(!value) continue;
    for(const active of [true,false]) {
      const filter={tenantId:s.tenantId,active,[indexed]:value,...(current?{_id:{$ne:current._id}}:{})};
      const rows=await s.db.collection<Row>('customers').find(filter,{session:s.session,hint:'cm007_'+(field==='name'?'browse':field),
        projection:{nameKey:1,name:1,phoneKey:1,emailKey:1,gstin:1,active:1,version:1}})
        .sort({_id:1}).limit(11).toArray();
      for(const row of rows) candidates.set(String(row._id),row);
    }
  }
  return [...candidates].map(([id,row])=>{
    const hit=order.filter(k=>values[comparisons[k]] && values[comparisons[k]]===row[comparisons[k]]);
    return {id,version:row.version,name:row.name,active:row.active,fields:hit,...hints(row)};
  }).sort((a,b)=>order.indexOf(a.fields[0])-order.indexOf(b.fields[0])||a.id.localeCompare(b.id));
}

// Keep the same canonical method and target for review, commit and receipt replay.
function intent(cmd:Command) {
  const method=cmd.operation==='update'?'PATCH':'POST';
  const suffix=cmd.id?'/'+cmd.id+(['archive','restore'].includes(cmd.operation)?'/'+cmd.operation:''):'';
  return [method,'/api/v1/customers'+suffix,cmd];
}

function requestHash(s:Scope,kid:string,cmd:Command,proof?:string) {
  const key=s.keys.receipts.keys.get(kid);
  if(!key) throw new DatabaseUnavailable();
  return digest(key,['customers.v1',...identity(s),intent(cmd),proof??null]);
}

@Injectable()
export class CustomerCommandService {
  constructor(private readonly repo:CustomerRepository) {}

  private async prepare(s:Scope,cmd:Command,key:string) {
    const current=cmd.id?await this.repo.require(s,cmd.id):undefined;
    if(current) {
      writable(current);
      if(current.version!==cmd.version) throw new CustomerConflict('STALE_VERSION');
      if(current.active===(cmd.operation==='restore') || current.version===Number.MAX_SAFE_INTEGER)
        throw new CustomerConflict('CUSTOMER_STATE_CONFLICT');
    }
    const before:Partial<Profile>=current?profileOf(current):{};
    const next=merged(before,cmd.changes);
    const changed:string[]=fields.filter(k=>!isDeepStrictEqual(before[k],next[k]));
    if(cmd.operation!=='update') changed.push('active');
    const keys=derived(next);
    const check=cmd.operation!=='archive' && (cmd.operation!=='update'||!current||
      order.some(k=>({...next,...keys})[comparisons[k]]!==current[comparisons[k]]));
    const all=check?await matches(s,next,current):[];
    const top=all.slice(0,10);
    const level=top.length?(top[0].fields.includes('gstin')?'strong':'warning'):'none';
    const review={level,more:all.length>10,matches:top.map(({version,...candidate})=>candidate)};
    const binding=[...identity(s),key,intent(cmd),next,level,review.more,top.map(r=>[r.id,r.version,r.fields])];
    return {current,next,keys,changed,review,binding};
  }

  review(actor:Actor,key:string,cmd:Command) {
    return this.repo.run(actor,'both',async s=>{
      if(await receipt(s,key)) throw new CustomerConflict('IDEMPOTENCY_CONFLICT');
      const {review,binding}=await this.prepare(s,cmd,key);
      if(review.level==='none') return review;
      const expiry=Date.now()+300000;
      return {...review,confirmation:confirmation(s.keys.review,binding,expiry),expiresAt:new Date(expiry)};
    });
  }

  private async prior(s:Scope,key:string,cmd:Command,proof?:string) {
    const row=await receipt(s,key);
    if(!row) return;
    if(!s.actorId.equals(row.actorId)||!same(row.requestHash,requestHash(s,row.digestKeyId,cmd,proof)))
      throw new CustomerConflict('IDEMPOTENCY_CONFLICT');
    return receiptOf(row);
  }

  async execute(actor:Actor,key:string,cmd:Command,proof?:string) {
    try {
      return await this.repo.run(actor,'write',async s=>{
        const replay=await this.prior(s,key,cmd,proof);
        if(replay) return replay;
        const {current,next,keys,changed,review,binding}=await this.prepare(s,cmd,key);
        if(review.level==='none'?proof!==undefined:!proof||!confirmed(s.keys.review,binding,proof))
          throw new CustomerConflict('DUPLICATE_REVIEW_REQUIRED');
        const {tenantId,actorId,db,session}=s;
        const now=new Date(), targetId=current?current._id:new Types.ObjectId();
        const version=(current?.version??0)+(changed.length?1:0);
        if(changed.length) {
          const customers=db.collection('customers');
          const metadata={updatedBy:actorId,updatedAt:now};
          if(!current) {
            await customers.insertOne({_id:targetId,tenantId,...next,...keys,...metadata,
              createdAt:now,createdBy:actorId,version,active:true},{session});
          } else {
            const set:mongo.Document={...metadata},unset:mongo.Document={};
            if(cmd.operation==='archive') Object.assign(set,{active:false,archivedAt:now,archivedBy:actorId});
            else if(cmd.operation==='restore') {
              set.active=true;
              Object.assign(unset,{archivedAt:'',archivedBy:''});
            } else {
              const values={...next,...keys};
              for(const k of [...fields,'nameKey','phoneKey','emailKey'] as const) {
                if(values[k]===undefined) unset[k]='';
                else set[k]=values[k];
              }
            }
            const result=await customers.updateOne({_id:targetId,tenantId,active:current.active,version:current.version},
              {$set:set,$unset:unset,$inc:{version:1}},{session});
            if(result.matchedCount!==1) throw new CustomerConflict('STALE_VERSION');
          }
          const base={tenantId,actorId,domain:'customers',targetType:'customer',targetId,customerVersion:version,
            correlationId:s.actor.correlationId,createdAt:now,occurredAt:now};
          const events=[{...base,action:'customer.'+cmd.operation,changedFields:changed}];
          if(proof) events.push({...base,action:'customer.duplicateOverride',changedFields:['duplicateOverride']});
          await db.collection('auditLogs').insertMany(events,{session});
        }
        const kid=s.keys.receipts.active;
        const record={tenantId,actorId,operation:'customers.v1',key,requestHash:requestHash(s,kid,cmd,proof),
          digestKeyId:kid,resultId:targetId,customerVersion:version,responseCode:current?200:201,changed:!!changed.length,createdAt:now};
        await db.collection('idempotencyKeys').insertOne(record,{session});
        return receiptOf(record);
      });
    } catch(error) {
      if(!(error instanceof mongo.MongoServerError) || error.code!==11000) throw error;
      return this.repo.run(actor,'write',async s=>{
        const prior=await this.prior(s,key,cmd,proof);
        if(!prior) throw error;
        return prior;
      });
    }
  }
}
