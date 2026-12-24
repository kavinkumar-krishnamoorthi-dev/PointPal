import { Injectable, NotFoundException } from '@nestjs/common';
import { mongo, Types } from 'mongoose';
import { customerEvents } from '../../database/customer-schema';
import { closed, comparisonValue, nameKey, phoneKey, valid } from './customer.dto';
import { Actor, CustomerRepository, hints, identity, profileOf, Row, Scope } from './customer.repository';
import { decodeCursor, encodeCursor } from './customer-security';

function pageSize(value:unknown,query:boolean) {
  if(value===undefined) return 25;
  if(query) valid(typeof value==='string' && /^[1-9]\d{0,2}$/.test(value));
  else valid(typeof value==='number');
  const n=Number(value);
  valid(Number.isInteger(n)&&n>=1&&n<=100);
  return n;
}
function prefixEnd(prefix:string) {
  const chars=Array.from(prefix);
  while(chars.length) {
    const cp=chars.pop()!.codePointAt(0)!;
    if(cp<0x10ffff) return chars.join('')+String.fromCodePoint(cp===0xd7ff?0xe000:cp+1);
  }
  return undefined;
}

export function directory(raw:unknown,search:boolean) {
  closed(raw,['status','registrationType','sort','limit','cursor',...(search?['mode','term']:[])]);
  const limit=pageSize(raw.limit,!search);
  const status=raw.status===undefined?'active':raw.status;
  valid(status==='active'||status==='archived');
  const reg=raw.registrationType;
  valid(reg===undefined||reg==='regular'||reg==='unregistered'||reg==='composition');
  const mode=search?raw.mode:'browse';
  valid(!search||mode==='name'||mode==='gstin'||mode==='phone');
  const exact=mode==='phone'||mode==='gstin';
  const sort=raw.sort===undefined?(exact?'idAsc':'nameAsc'):raw.sort;
  valid(exact?sort==='idAsc':sort==='nameAsc'||sort==='nameDesc');
  let term='';
  if(mode==='name') term=nameKey(comparisonValue(mode,raw.term));
  if(mode==='phone') term=phoneKey(comparisonValue(mode,raw.term));
  if(mode==='gstin') term=comparisonValue(mode,raw.term);
  return {limit,status,reg,mode,term,sort,exact,cursor:raw.cursor};
}
type Directory=ReturnType<typeof directory>;
export function listPlan(tenantId:Types.ObjectId,d:Directory,anchor?:string[]) {
  const filter:mongo.Document={tenantId,active:d.status==='active'};
  if(d.reg) filter.registrationType=d.reg;
  if(d.mode==='phone') filter.phoneKey=d.term;
  if(d.mode==='gstin') filter.gstin=d.term;
  if(d.mode==='name') {
    const end=prefixEnd(d.term);
    filter.nameKey={$gte:d.term,...(end?{$lt:end}:{})};
  }
  const direction=d.sort==='nameDesc'?-1:1;
  const cmp=direction===1?'$gt':'$lt';
  if(anchor) {
    const id=new Types.ObjectId(anchor[0]);
    if(d.exact) filter._id={$gt:id};
    else {
      // Explicit inclusive range keeps the index scan near the cursor in both directions.
      filter.nameKey={...filter.nameKey,[direction===1?'$gte':'$lte']:anchor[1]};
      filter.$or=[{nameKey:{[cmp]:anchor[1]}},{nameKey:anchor[1],_id:{[cmp]:id}}];
    }
  }
  const sort:mongo.Sort=d.exact?{_id:1}:{nameKey:direction,_id:direction};
  const hint=d.mode==='gstin'?'cm007_gstin':d.mode==='phone'?'cm007_phone':d.reg?'cm007_registration':'cm007_browse';
  return {filter,sort,hint};
}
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
