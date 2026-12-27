import { Injectable, NotFoundException } from '@nestjs/common';
import { mongo, Types } from 'mongoose';
import { directory, hints, listPlan } from '../../common/party';
import { closed, pageSize } from '../../common/record-input';
import { supplierEvents } from '../../database/supplier-schema';
import { amountsOwed, nothingOwed } from '../purchases/payables-read';
import { Actor, identity, profileOf, Row, Scope, SupplierRepository } from './supplier.repository';
import { decodeCursor, encodeCursor } from './supplier-security';

export const receiptOf=(r:mongo.Document)=>({resultId:String(r.resultId),version:r.supplierVersion,changed:r.changed});
export const receipt=(s:Scope,key:string)=>
  s.db.collection('idempotencyKeys').findOne({tenantId:s.tenantId,operation:'suppliers.v1',key},{session:s.session});

@Injectable()
export class SupplierQueryService {
  constructor(private readonly repo:SupplierRepository) {}

  list(actor:Actor,raw:unknown,search=false) {
    const {cursor,...d}=directory(raw,search);
    return this.repo.run(actor,'read',async s=>{
      const ctx=[...identity(s),'list',d];
      const {filter,sort,hint}=listPlan('pu010_',s.tenantId,{...d,cursor},decodeCursor(s.keys.cursor,ctx,cursor));
      const found=await s.db.collection<Row>('suppliers').find(filter,{session:s.session,hint,
        projection:{name:1,nameKey:1,phoneKey:1,gstin:1,registrationType:1,active:1,version:1}})
        .sort(sort).limit(d.limit+1).toArray();
      const rows=found.slice(0,d.limit), last=rows.at(-1);
      const owed=await amountsOwed(s,rows.map(r=>r._id));
      return {items:rows.map(r=>({id:String(r._id),name:r.name,registrationType:r.registrationType,active:r.active,version:r.version,
        ...hints(r),...(owed.get(String(r._id))??nothingOwed)})),
        nextCursor:last && found.length>d.limit?encodeCursor(s.keys.cursor,ctx,d.exact?[String(last._id)]:[String(last._id),last.nameKey]):undefined};
    });
  }

  detail(actor:Actor,id:string) {
    return this.repo.run(actor,'read',async s=>{
      const r=await this.repo.require(s,id);
      return {id:String(r._id),...profileOf(r),active:r.active,version:r.version,createdAt:r.createdAt,updatedAt:r.updatedAt,
        archivedAt:r.archivedAt,...((await amountsOwed(s,[r._id])).get(String(r._id))??nothingOwed)};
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
      const filter:mongo.Document={tenantId:s.tenantId,domain:'suppliers',targetType:'supplier',targetId:r._id,
        action:{$in:Object.keys(supplierEvents)}};
      if(anchor) {
        const occurredAt=new Date(anchor[1]);
        filter.$or=[{occurredAt:{$lt:occurredAt}},{occurredAt,_id:{$lt:new Types.ObjectId(anchor[0])}}];
      }
      const found=await s.db.collection('auditLogs').find(filter,{session:s.session,hint:'cm007_activity',
        projection:{action:1,actorId:1,occurredAt:1,supplierVersion:1,changedFields:1}})
        .sort({occurredAt:-1,_id:-1}).limit(limit+1).toArray();
      const rows=found.slice(0,limit), last=rows.at(-1);
      return {items:rows.map(e=>({actorId:String(e.actorId),action:e.action,occurredAt:e.occurredAt,
        changedFields:e.changedFields,version:e.supplierVersion})),
        nextCursor:last && found.length>limit?encodeCursor(s.keys.cursor,ctx,[String(last._id),last.occurredAt.toISOString()]):undefined};
    });
  }
}
