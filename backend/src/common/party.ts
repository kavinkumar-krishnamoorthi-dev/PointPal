import { isEmail } from 'class-validator';
import { mongo, Types } from 'mongoose';
import { GSTIN, INDIAN_STATES, PIN } from '../modules/auth/onboarding-rules';
import { check, closed, nameKey, pageSize, prefixEnd, text, valid } from './record-input';

// Rules shared by the customer and supplier masters. Each module owns its own fields and storage.
export type Address = { line1:string; line2?:string; city:string; stateCode:string; postalCode?:string; country:'IN' };
export type Registration = 'regular'|'unregistered'|'composition';
export const comparisons = { gstin:'gstin', phone:'phoneKey', email:'emailKey', name:'nameKey' } as const;
export const order=Object.keys(comparisons) as (keyof typeof comparisons)[];
type Contact = { name:string; phone?:string; email?:string; gstin?:string };
type Candidate = { _id:Types.ObjectId; name:string; nameKey:string; phoneKey?:string; emailKey?:string; gstin?:string; active:boolean; version:number };
type Scope = { db:mongo.Db; session:mongo.ClientSession; tenantId:Types.ObjectId };

export function phoneKey(phone:string) {
  const number=phone.replace(/[ ().-]/g,'');
  check(/^\+?[0-9]{7,15}$/.test(number),'phone');
  return /^\d{10}$/.test(number)?'+91'+number:number;
}
export function derived(p:Contact) {
  return {nameKey:nameKey(p.name), ...(p.email?{emailKey:p.email}:{}), ...(p.phone?{phoneKey:phoneKey(p.phone)}:{})};
}
export function hints(row:{phoneKey?:string;gstin?:string}) {
  return {...(row.phoneKey?{phoneHint:'••••'+row.phoneKey.slice(-4)}:{}),
    ...(row.gstin?{gstinHint:'••••'+row.gstin.slice(-4)}:{})};
}
export function address(raw:unknown,key:string):Address {
  closed(raw,['line1','line2','city','stateCode','postalCode','country']);
  const stateCode=text(raw.stateCode,2,key+'.stateCode');
  check(Object.hasOwn(INDIAN_STATES,stateCode),key+'.stateCode');
  check(raw.country==='IN',key+'.country');
  const result:Address={line1:text(raw.line1,200,key+'.line1'),city:text(raw.city,100,key+'.city'),stateCode,country:'IN'};
  if (Object.hasOwn(raw,'line2')) result.line2=text(raw.line2,200,key+'.line2');
  if (Object.hasOwn(raw,'postalCode')) {
    result.postalCode=text(raw.postalCode,6,key+'.postalCode');
    check(PIN.test(result.postalCode),key+'.postalCode');
  }
  return result;
}
export function comparisonValue(k:'name'|'phone'|'gstin',value:unknown) {
  if(k==='name') return text(value,200,k);
  if(k==='phone') {
    const phone=text(value,25,k);
    check(/^\+?[0-9][0-9 ().-]*$/.test(phone),k);
    phoneKey(phone);
    return phone;
  }
  const tax=text(value,15,k);
  check(/^[a-z0-9]{15}$/i.test(tax) && GSTIN.test(tax.toUpperCase()) && Object.hasOwn(INDIAN_STATES,tax.slice(0,2)),k);
  return tax.toUpperCase();
}
export function emailValue(value:unknown) {
  const email=text(value,254,'email');
  check(isEmail(email),'email');
  const at=email.lastIndexOf('@');
  const canonical=email.slice(0,at)+email.slice(at).toLowerCase().normalize('NFC');
  check(Array.from(canonical).length<=254,'email');
  return canonical;
}
export function stateValue(value:unknown) {
  const code=text(value,2,'stateCode');
  check(Object.hasOwn(INDIAN_STATES,code),'stateCode');
  return code;
}
export function dayCount(value:unknown,field:string) {
  check(typeof value==='number' && Number.isInteger(value) && value>=0 && value<=365,field);
  return value;
}
// Apply create rules to the complete resulting record.
export function checkRegistration(p:{registrationType?:Registration;gstin?:string;stateCode?:string}) {
  check(p.registrationType,'registrationType');
  if(p.registrationType==='unregistered') check(!p.gstin,'gstin',422);
  else {
    check(p.gstin,'gstin',422);
    check(p.stateCode && p.gstin.startsWith(p.stateCode),'stateCode',422);
  }
}
export function mergeFields<F extends string>(fields:readonly F[],current:object,changes:object) {
  const result:Record<string,unknown>={...current}, edits=changes as Record<string,unknown>;
  for(const k of fields) if(Object.hasOwn(edits,k)) {
    if(edits[k]===null) delete result[k];
    else result[k]=edits[k];
  }
  return result;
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
export type Directory=ReturnType<typeof directory>;
export function listPlan(prefix:string,tenantId:Types.ObjectId,d:Directory,anchor?:string[]) {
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
  const hint=prefix+(d.mode==='gstin'?'gstin':d.mode==='phone'?'phone':d.reg?'registration':'browse');
  return {filter,sort,hint};
}

export async function duplicates({db,session,tenantId}:Scope,{collection,prefix}:{collection:string;prefix:string},p:Contact,currentId?:Types.ObjectId) {
  const values={...p,...derived(p)};
  const candidates=new Map<string,Candidate>();
  for(const field of order) {
    const indexed=comparisons[field],value=values[indexed];
    if(!value) continue;
    for(const active of [true,false]) {
      const filter={tenantId,active,[indexed]:value,...(currentId?{_id:{$ne:currentId}}:{})};
      const rows=await db.collection<Candidate>(collection).find(filter,{session,hint:prefix+(field==='name'?'browse':field),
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
