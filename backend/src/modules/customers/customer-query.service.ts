import { Injectable, NotFoundException } from '@nestjs/common';
import { mongo, Types } from 'mongoose';
import { Directory, directory, hints, listPlan as plan } from '../../common/party';
import { pageSize } from '../../common/record-input';
import { customerEvents } from '../../database/customer-schema';
import { closed } from './customer.dto';
import { Actor, CustomerRepository, identity, profileOf, Row, Scope } from './customer.repository';
import { decodeCursor, encodeCursor } from './customer-security';

export { directory };
export const listPlan=(tenantId:Types.ObjectId,d:Directory,anchor?:string[])=>plan('cm007_',tenantId,d,anchor);
export const receiptOf=(r:mongo.Document)=>({resultId:String(r.resultId),version:r.customerVersion,changed:r.changed});
export async function receipt(s:Scope,key:string) {
  return s.db.collection('idempotencyKeys').findOne({tenantId:s.tenantId,operation:'customers.v1',key},{session:s.session});
}

@Injectable()
export class CustomerQueryService {
  constructor(private readonly repo:CustomerRepository) {}
  list(actor:Actor,raw:unknown,search=false) {
    const {cursor,...d}=directory(raw,search);
    return this.repo.run(actor,'read',async s=>{
      const ctx=[...identity(s),'list',d];
      const {filter,sort,hint}=listPlan(s.tenantId,{...d,cursor},decodeCursor(s.keys.cursor,ctx,cursor));
      const rows=await s.db.collection<Row>('customers').find(filter,{session:s.session,hint,
        projection:{name:1,nameKey:1,phoneKey:1,gstin:1,registrationType:1,active:1,version:1,preferredPriceTier:1}})
        .sort(sort).limit(d.limit+1).toArray();
      const tier=rows.slice(0,d.limit).some(r=>!r.preferredPriceTier)?await this.repo.tier(s):undefined;
      const last=rows[d.limit-1];
      return {items:rows.slice(0,d.limit).map(r=>({id:String(r._id),name:r.name,registrationType:r.registrationType,
        active:r.active,version:r.version,preferredPriceTier:r.preferredPriceTier,effectivePriceTier:r.preferredPriceTier??tier,...hints(r)})),
        nextCursor:rows.length>d.limit?encodeCursor(s.keys.cursor,ctx,d.exact?[String(last._id)]:[String(last._id),last.nameKey]):undefined};
    });
  }
  detail(actor:Actor,id:string) {
    return this.repo.run(actor,'read',async s=>{
      const r=await this.repo.require(s,id);
      return {id:String(r._id),...profileOf(r),active:r.active,version:r.version,createdAt:r.createdAt,
        updatedAt:r.updatedAt,archivedAt:r.archivedAt,effectivePriceTier:r.preferredPriceTier??await this.repo.tier(s)};
    });
  }
  lookup(actor:Actor,key:string) {
    return this.repo.run(actor,'both',async s=>{
      const r=await receipt(s,key);
      if(!r || !s.actorId.equals(r.actorId)) throw new NotFoundException();
      return receiptOf(r);
    });
  }
  activity(actor:Actor,id:string,query:unknown) {
    closed(query,['cursor','limit']);
    const limit=pageSize(query.limit,true);
    return this.repo.run(actor,'read',async s=>{
      const r=await this.repo.require(s,id);
      const ctx=[...identity(s),'activity',id,limit];
      const anchor=decodeCursor(s.keys.cursor,ctx,query.cursor);
      const filter:mongo.Document={tenantId:s.tenantId,domain:'customers',targetType:'customer',targetId:r._id,
        action:{$in:Object.keys(customerEvents)}};
      if(anchor) {
        const occurredAt=new Date(anchor[1]);
        filter.$or=[{occurredAt:{$lt:occurredAt}},{occurredAt,_id:{$lt:new Types.ObjectId(anchor[0])}}];
      }
      const rows=await s.db.collection('auditLogs').find(filter,{session:s.session,hint:'cm007_activity',
        projection:{action:1,actorId:1,occurredAt:1,customerVersion:1,changedFields:1}})
        .sort({occurredAt:-1,_id:-1}).limit(limit+1).toArray();
      const last=rows[limit-1];
      return {items:rows.slice(0,limit).map(e=>({actorId:String(e.actorId),action:e.action,occurredAt:e.occurredAt,
        changedFields:e.changedFields,version:e.customerVersion})),nextCursor:rows.length>limit?
        encodeCursor(s.keys.cursor,ctx,[String(last._id),last.occurredAt.toISOString()]):undefined};
    });
  }
}
