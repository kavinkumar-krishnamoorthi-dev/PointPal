import { address, Address, checkRegistration, comparisonValue, dayCount, emailValue, mergeFields, Registration, stateValue } from '../../common/party';
import { check, closed, oid, text, valid } from '../../common/record-input';

export const fields = ['name','registrationType','gstin','stateCode','phone','email','address','paymentDays','notes'] as const;
export type Field = typeof fields[number];
export type Profile = {
  name:string; registrationType:Registration; gstin?:string; stateCode?:string; phone?:string; email?:string;
  address?:Address; paymentDays?:number; notes?:string;
};
export type Changes = { [P in Field]?:Profile[P]|null };
export type Operation = 'create'|'update'|'archive'|'restore';
export type Command = { operation:Operation; id?:string; version?:number; changes:Changes };

function parseField(k:Field,value:unknown) {
  switch(k) {
    case 'name': case 'phone': case 'gstin': return comparisonValue(k,value);
    case 'email': return emailValue(value);
    case 'stateCode': return stateValue(value);
    case 'address': return address(value,k);
    case 'paymentDays': return dayCount(value,k);
    case 'registrationType': check(value==='regular'||value==='composition'||value==='unregistered',k); return value;
    case 'notes': return text(value,2000,k);
  }
}
export function merged(current:Partial<Profile>,changes:Changes) {
  const result:Partial<Profile>=mergeFields(fields,current,changes);
  check(result.name,'name');
  checkRegistration(result);
  check(!result.address || !result.stateCode || result.address.stateCode===result.stateCode,'address.stateCode',422);
  return result as Profile;
}
export function profile(raw:Record<string,unknown>,patch=false) {
  const changes:Changes={};
  for(const k of fields) if(Object.hasOwn(raw,k)) {
    const clear=patch && raw[k]===null && k!=='name' && k!=='registrationType';
    Object.assign(changes,{[k]:clear?null:parseField(k,raw[k])});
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
  valid(op==='create' || body.id);
  return command(op,body.input,body.id);
}
