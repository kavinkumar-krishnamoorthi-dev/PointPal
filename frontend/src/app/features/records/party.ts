import { FormControl, FormGroup } from '@angular/forms';
import { Address, GSTIN, PIN } from '../../core/auth/onboarding-contract';
import { INDIAN_STATES } from '../../core/settings/states';
import type { Errors } from './editor';

// Entry rules shared by customers and suppliers.
export type PartyAddress = Omit<Address,'postalCode'> & { postalCode?:string };
export const types = {regular:'Regular GST',unregistered:'Unregistered',composition:'Composition'};
export const states:Record<string,string> = {'':'Choose state',...Object.fromEntries(Object.entries(INDIAN_STATES)
  .sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>[k,k+' · '+v]))};
export const addressFields = {line1:'Address line 1',line2:'Address line 2',city:'City',stateCode:'State',postalCode:'PIN code'};
export const addressParts = Object.keys(addressFields) as (keyof typeof addressFields)[];

export const control = <T extends string = string>(value:T) => new FormControl(value,{nonNullable:true});
export const addressGroup = () => new FormGroup({
  line1:control<string>(''),line2:control<string>(''),city:control<string>(''),stateCode:control<string>(''),postalCode:control<string>('')
});
type AddressValue = ReturnType<ReturnType<typeof addressGroup>['getRawValue']>;

export const clean=(s:string)=>s.normalize('NFC').trim();
const length=(s:string)=>Array.from(clean(s)).length;
const unsafe=(s:string)=>/[\p{Cc}\p{Cs}]/u.test(s);
export function contactIssue(field:'name'|'phone'|'gstin',s:string) {
  const v=clean(s);
  if (unsafe(s)) return 'Remove control characters.';
  if (field==='name') return length(s)>200?'Use at most 200 characters.':'';
  if (field==='gstin') return GSTIN.test(v.toUpperCase()) && Object.hasOwn(INDIAN_STATES,v.slice(0,2))
    ? '' : 'Enter a 15-character GSTIN with a valid state code.';
  return /^\+?[0-9][0-9 ().-]*$/.test(v) && v.length<=25 && /^[0-9]{7,15}$/.test(v.replace(/\D/g,''))
    ? '' : 'Enter 7–15 digits with an optional leading + and common separators.';
}
function checkText(errors:Errors,k:string,s:string,max:number,required=false) {
  if (unsafe(s)) errors[k]='Remove control characters.';
  else if (required && !clean(s)) errors[k]='This field is required.';
  else if (length(s)>max) errors[k]='Use at most '+max+' characters.';
}
export function contactErrors(errors:Errors,p:{name:string;notes:string;phone:string;email:string}) {
  checkText(errors,'name',p.name,200,true);
  checkText(errors,'notes',p.notes,2000);
  if (p.phone.trim() && contactIssue('phone',p.phone)) errors['phone']=contactIssue('phone',p.phone);
  if (p.email.trim() && (length(p.email)>254 || unsafe(p.email) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean(p.email))))
    errors['email']='Enter a valid email address.';
}
export function registrationErrors(errors:Errors,p:{stateCode:string;gstin:string}) {
  if (!p.stateCode) errors['stateCode']='Choose the GST registration state.';
  const issue=contactIssue('gstin',p.gstin);
  if (issue) errors['gstin']=issue;
  else if (p.stateCode && !clean(p.gstin).startsWith(p.stateCode)) errors['gstin']='GSTIN must start with the selected state code.';
}
export function dayErrors(errors:Errors,k:string,s:string) {
  if (s!=='' && (!/^\d{1,3}$/.test(s) || Number(s)>365)) errors[k]='Enter a whole number from 0 to 365.';
}
// Pass the party state only for an address that must match it.
export function addressErrors(errors:Errors,block:string,a:AddressValue,partyState='',mismatch='') {
  const prefix=block+'.';
  checkText(errors,prefix+'line1',a.line1,200,true);
  checkText(errors,prefix+'line2',a.line2,200);
  checkText(errors,prefix+'city',a.city,100,true);
  if (!a.stateCode) errors[prefix+'stateCode']='Choose a state.';
  else if (partyState && a.stateCode!==partyState) errors[prefix+'stateCode']=mismatch;
  if (a.postalCode.trim() && !PIN.test(clean(a.postalCode))) errors[prefix+'postalCode']='Enter six digits starting with 1–9.';
}
export const addressInput = (a:AddressValue):PartyAddress => ({line1:clean(a.line1),city:clean(a.city),stateCode:a.stateCode,country:'IN',
  ...(clean(a.line2)?{line2:clean(a.line2)}:{}),...(clean(a.postalCode)?{postalCode:clean(a.postalCode)}:{})});
export const addressText = (a?:PartyAddress) => a
  ? [a.line1,a.line2,a.city,INDIAN_STATES[a.stateCode],a.postalCode,'India'].filter(Boolean).join(', ') : '';

const compare=(v:unknown)=>typeof v==='object' && v?JSON.stringify(v,Object.keys(v).sort()):v;
// Only changed fields. Null clears a stored value.
export function difference<T extends object>(fields:(keyof T)[],before:T,after:T) {
  return Object.fromEntries(fields.filter(k=>compare(before[k])!==compare(after[k])).map(k=>[k,after[k]??null]));
}
