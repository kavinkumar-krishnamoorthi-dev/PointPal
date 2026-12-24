import { BadRequestException, UnprocessableEntityException } from '@nestjs/common';
import { isEmail } from 'class-validator';
import { GSTIN, INDIAN_STATES, PIN } from '../auth/onboarding-rules';
import { DtoValidationError } from '../../common/http';

export const fields = ['name','customerKind','registrationType','gstin','stateCode','phone','email',
  'billingAddress','shippingAddress','preferredPriceTier','creditDays','notes'] as const;
export type Field = typeof fields[number];
export type Address = { line1:string; line2?:string; city:string; stateCode:string; postalCode?:string; country:'IN' };
export type Profile = {
  name:string; registrationType:'regular'|'unregistered'|'composition'; customerKind?:'individual'|'business';
  phone?:string; email?:string; stateCode?:string; gstin?:string; notes?:string; billingAddress?:Address;
  shippingAddress?:Address; preferredPriceTier?:'retail'|'wholesale'; creditDays?:number;
};
export type Changes = { [P in Field]?:Profile[P]|null };
export type Operation = 'create'|'update'|'archive'|'restore';
export type Command = { operation:Operation; id?:string; version?:number; changes:Changes };
export const comparisons = { gstin:'gstin', phone:'phoneKey', email:'emailKey', name:'nameKey' } as const;

export function valid(ok:unknown):asserts ok {
  if (!ok) throw new BadRequestException();
}
function check(ok:unknown, field:string, status=400):asserts ok {
  if (!ok) throw new DtoValidationError([{field,message:'Invalid or missing value'}],status);
}
export function closed(raw:unknown, keys:readonly string[]):asserts raw is Record<string,unknown> {
  valid(raw && typeof raw==='object' && [Object.prototype,null].includes(Object.getPrototypeOf(raw))
    && Object.keys(raw).every(k=>keys.includes(k)));
}
export function oid(id:unknown) {
  valid(typeof id==='string' && /^[a-f0-9]{24}$/i.test(id));
  return id.toLowerCase();
}
export function text(value:unknown,max:number,field:string) {
  check(typeof value==='string' && !/[\p{Cc}\p{Cs}]/u.test(value),field);
  const result=value.normalize('NFC').trim();
  check(result && Array.from(result).length<=max,field);
  return result;
}
export const nameKey=(s:string)=>s.replace(/\s+/gu,' ').toLowerCase().normalize('NFC');
export function phoneKey(phone:string) {
  const number=phone.replace(/[ ().-]/g,'');
  check(/^\+?[0-9]{7,15}$/.test(number),'phone');
  return /^\d{10}$/.test(number)?'+91'+number:number;
}
export function derived(p:Profile) {
  return {nameKey:nameKey(p.name), ...(p.email?{emailKey:p.email}:{}), ...(p.phone?{phoneKey:phoneKey(p.phone)}:{})};
}
function address(raw:unknown,key:string):Address {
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
function parseField(k:Field,value:unknown,legacy:boolean) {
  switch(k) {
    case 'name': case 'phone': case 'gstin': return comparisonValue(k,value);
    case 'email': {
      const email=text(value,254,k);
      check(isEmail(email),k);
      const at=email.lastIndexOf('@');
      const canonical=email.slice(0,at)+email.slice(at).toLowerCase().normalize('NFC');
      check(Array.from(canonical).length<=254,k);
      return canonical;
    }
    case 'stateCode': {
      const code=text(value,2,k);
      check(Object.hasOwn(INDIAN_STATES,code),k);
      return code;
    }
    case 'billingAddress': case 'shippingAddress': return address(value,k);
    case 'creditDays': check(typeof value==='number' && Number.isInteger(value) && value>=0 && value<=365,k); return value;
    case 'customerKind': check(value==='individual'||value==='business',k); return value;
    case 'registrationType': check(value==='regular'||value==='unregistered'||(legacy && value==='composition'),k); return value;
    case 'preferredPriceTier': check(value==='retail'||value==='wholesale',k); return value;
    case 'notes': return text(value,2000,k);
  }
}
export function merged(current:Partial<Profile>,changes:Changes) {
  const result:Partial<Profile>={...current};
  for(const k of fields) if(Object.hasOwn(changes,k)) {
    if(changes[k]===null) delete result[k];
    else Object.assign(result,{[k]:changes[k]});
  }
  check(result.name,'name');
  check(result.registrationType,'registrationType');
  if(result.registrationType==='unregistered') check(!result.gstin,'gstin',422);
  else {
    check(result.gstin,'gstin',422);
    check(result.stateCode && result.gstin.startsWith(result.stateCode),'stateCode',422);
  }
  check(!result.billingAddress || !result.stateCode || result.billingAddress.stateCode===result.stateCode,'billingAddress.stateCode',422);
  return result as Profile;
}
export function profile(raw:Record<string,unknown>,patch=false,legacy=false) {
  const changes:Changes={};
  for (const k of fields) if(Object.hasOwn(raw,k)) {
    const v=raw[k];
    const clear=patch && v===null && k!=='name' && k!=='registrationType';
    Object.assign(changes,{[k]:clear?null:parseField(k,v,legacy)});
  }
  if(!patch) merged({},changes);
  return changes;
}
export function command(operation:Operation,raw:unknown,id?:unknown):Command {
  const create=operation==='create', edit=operation==='update';
  closed(raw,create?fields:edit?[...fields,'version']:['version']);
  const changes=create||edit?profile(raw,edit):{};
  if(create) { valid(id===undefined); return {operation,changes}; }
  const version=raw.version;
  check(typeof version==='number' && Number.isSafeInteger(version) && version>=1,'version');
  valid(!edit || Object.keys(changes).length);
  return {operation,id:oid(id),version,changes};
}
export function reviewInput(body:unknown) {
  closed(body,['operation','id','input']);
  const op=body.operation;
  valid(op==='create'||op==='update'||op==='restore');
  if(op!=='create' && !body.id) throw new BadRequestException();
  return command(op,body.input,body.id);
}
export function writable(p:Profile) {
  if(p.registrationType==='composition') throw new UnprocessableEntityException();
}
