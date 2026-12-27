import { BadRequestException, UnprocessableEntityException } from '@nestjs/common';
import { address, Address, checkRegistration, comparisonValue, dayCount, emailValue, mergeFields, Registration, stateValue } from '../../common/party';
import { check, closed, nameKey, oid, text, valid } from '../../common/record-input';

export { comparisons, comparisonValue, derived, phoneKey } from '../../common/party';
export { closed, nameKey, oid, text, valid };

export const fields = ['name','customerKind','registrationType','gstin','stateCode','phone','email',
  'billingAddress','shippingAddress','preferredPriceTier','creditDays','notes'] as const;
export type Field = typeof fields[number];
export type Profile = {
  name:string; registrationType:Registration; customerKind?:'individual'|'business';
  phone?:string; email?:string; stateCode?:string; gstin?:string; notes?:string; billingAddress?:Address;
  shippingAddress?:Address; preferredPriceTier?:'retail'|'wholesale'; creditDays?:number;
};
export type Changes = { [P in Field]?:Profile[P]|null };
export type Operation = 'create'|'update'|'archive'|'restore';
export type Command = { operation:Operation; id?:string; version?:number; changes:Changes };

function parseField(k:Field,value:unknown,legacy:boolean) {
  switch(k) {
    case 'name': case 'phone': case 'gstin': return comparisonValue(k,value);
    case 'email': return emailValue(value);
    case 'stateCode': return stateValue(value);
    case 'billingAddress': case 'shippingAddress': return address(value,k);
    case 'creditDays': return dayCount(value,k);
    case 'customerKind': check(value==='individual'||value==='business',k); return value;
    case 'registrationType': check(value==='regular'||value==='unregistered'||(legacy && value==='composition'),k); return value;
    case 'preferredPriceTier': check(value==='retail'||value==='wholesale',k); return value;
    case 'notes': return text(value,2000,k);
  }
}
export function merged(current:Partial<Profile>,changes:Changes) {
  const result:Partial<Profile>=mergeFields(fields,current,changes);
  check(result.name,'name');
  checkRegistration(result);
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
