import { Injectable } from '@nestjs/common';
import { isDeepStrictEqual } from 'node:util';
import { mongo, Types } from 'mongoose';
import { DatabaseUnavailable } from '../../common/failure-diagnostics';
import { SupplierConflict } from '../../common/http';
import { comparisons, derived, duplicates, order } from '../../common/party';
import { Command, fields, merged, Profile } from './supplier.dto';
import { receipt, receiptOf } from './supplier-query.service';
import { Actor, identity, profileOf, Scope, SupplierRepository } from './supplier.repository';
import { confirmation, confirmed, digest, same } from './supplier-security';

const directoryOf={collection:'suppliers',prefix:'pu010_'};
// Keep the same canonical method and target for review, commit and receipt replay.
function intent(cmd:Command) {
  const method=cmd.operation==='update'?'PATCH':'POST';
  const suffix=cmd.id?'/'+cmd.id+(cmd.operation==='update'?'':'/'+cmd.operation):'';
  return [method,'/api/v1/suppliers'+suffix,cmd];
}
function requestHash(s:Scope,kid:string,cmd:Command,proof?:string) {
  const key=s.keys.receipts.keys.get(kid);
  if(!key) throw new DatabaseUnavailable();
  return digest(key,['suppliers.v1',...identity(s),intent(cmd),proof??null]);
}

@Injectable()
export class SupplierCommandService {
  constructor(private readonly repo:SupplierRepository) {}

  private async prepare(s:Scope,cmd:Command,key:string) {
    const current=cmd.id?await this.repo.require(s,cmd.id):undefined;
    if(current) {
      if(current.version!==cmd.version) throw new SupplierConflict('STALE_VERSION');
      if(current.active===(cmd.operation==='restore') || current.version===Number.MAX_SAFE_INTEGER)
        throw new SupplierConflict('SUPPLIER_STATE_CONFLICT');
    }
    const before:Partial<Profile>=current?profileOf(current):{};
    const next=merged(before,cmd.changes), keys=derived(next);
    const changed:string[]=fields.filter(k=>!isDeepStrictEqual(before[k],next[k]));
    if(cmd.operation!=='update') changed.push('active');
    const compare=cmd.operation!=='archive' && (cmd.operation!=='update'||!current||
      order.some(k=>({...next,...keys})[comparisons[k]]!==current[comparisons[k]]));
    const all=compare?await duplicates(s,directoryOf,next,current?._id):[];
    const top=all.slice(0,10);
    const level=top.length?(top[0].fields.includes('gstin')?'strong':'warning'):'none';
    const review={level,more:all.length>10,matches:top.map(({version,...candidate})=>candidate)};
    const binding=['suppliers',...identity(s),key,intent(cmd),next,level,review.more,top.map(r=>[r.id,r.version,r.fields])];
    return {current,next,keys,changed,review,binding};
  }

  review(actor:Actor,key:string,cmd:Command) {
    return this.repo.run(actor,'both',async s=>{
      if(await receipt(s,key)) throw new SupplierConflict('IDEMPOTENCY_CONFLICT');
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
      throw new SupplierConflict('IDEMPOTENCY_CONFLICT');
    return receiptOf(row);
  }

  async execute(actor:Actor,key:string,cmd:Command,proof?:string) {
    try {
      return await this.repo.run(actor,'write',async s=>await this.prior(s,key,cmd,proof)??this.commit(s,key,cmd,proof));
    } catch(error) {
      if(!(error instanceof mongo.MongoServerError) || error.code!==11000) throw error;
      return this.repo.run(actor,'write',async s=>{
        const prior=await this.prior(s,key,cmd,proof);
        if(!prior) throw error;
        return prior;
      });
    }
  }

  private async commit(s:Scope,key:string,cmd:Command,proof?:string) {
    const {current,next,keys,changed,review,binding}=await this.prepare(s,cmd,key);
    if(review.level==='none'?proof!==undefined:!proof||!confirmed(s.keys.review,binding,proof))
      throw new SupplierConflict('DUPLICATE_REVIEW_REQUIRED');
    const {tenantId,actorId,db,session}=s, now=new Date(), targetId=current?current._id:new Types.ObjectId();
    const version=(current?.version??0)+(changed.length?1:0);
    if(changed.length) {
      const suppliers=db.collection('suppliers'), metadata={updatedBy:actorId,updatedAt:now};
      if(!current) {
        await suppliers.insertOne({_id:targetId,tenantId,...next,...keys,...metadata,createdAt:now,createdBy:actorId,version,active:true},{session});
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
        const result=await suppliers.updateOne({_id:targetId,tenantId,active:current.active,version:current.version},
          {$set:set,$inc:{version:1},...(Object.keys(unset).length?{$unset:unset}:{})},{session});
        if(result.matchedCount!==1) throw new SupplierConflict('STALE_VERSION');
      }
      const base={tenantId,actorId,domain:'suppliers',targetType:'supplier',targetId,supplierVersion:version,
        correlationId:s.actor.correlationId,createdAt:now,occurredAt:now};
      await db.collection('auditLogs').insertMany([{...base,action:'supplier.'+cmd.operation,changedFields:changed},
        ...(proof?[{...base,action:'supplier.duplicateOverride',changedFields:['duplicateOverride']}]:[])],{session});
    }
    const kid=s.keys.receipts.active;
    const record={tenantId,actorId,operation:'suppliers.v1',key,requestHash:requestHash(s,kid,cmd,proof),
      digestKeyId:kid,resultId:targetId,supplierVersion:version,responseCode:current?200:201,changed:!!changed.length,createdAt:now};
    await db.collection('idempotencyKeys').insertOne(record,{session});
    return receiptOf(record);
  }
}
