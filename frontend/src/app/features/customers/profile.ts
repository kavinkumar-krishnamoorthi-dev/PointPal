import { FormControl, FormGroup } from '@angular/forms';
import { Customer, CustomerAddress, CustomerInput, CustomerPatch } from '../../core/customers/customers-api';
import { GSTIN, PIN, PriceTier, Registration } from '../../core/auth/onboarding-contract';
import { INDIAN_STATES } from '../../core/settings/states';
import type { Errors } from '../records/editor';
import { labels } from './shared';

const control = <T extends string = string>(value:T) => new FormControl(value,{nonNullable:true});
const addressGroup = () => new FormGroup({
  line1:control<string>(''),line2:control<string>(''),city:control<string>(''),stateCode:control<string>(''),postalCode:control<string>('')
});
export const customerForm = () => new FormGroup({
  name:control<string>(''),registrationType:control<Registration>('unregistered'),
  customerKind:control<'individual'|'business'|''>(''), phone:control<string>(''),email:control<string>(''),
  stateCode:control<string>(''),gstin:control<string>(''), billingAddress:addressGroup(),shippingAddress:addressGroup(),
  preferredPriceTier:control<PriceTier|''>(''),creditDays:control<string>(''),notes:control<string>('')
});
export type ProfileForm = ReturnType<typeof customerForm>;
export type Block = 'billingAddress'|'shippingAddress';
export const blocks:Block[]=['billingAddress','shippingAddress'];
export function populate(form:ProfileForm,c?:Customer) {
  form.reset();
  if (!c || c.registrationType==='composition') return;
  form.patchValue({name:c.name,registrationType:c.registrationType,customerKind:c.customerKind??'',
    email:c.email??'',phone:c.phone??'',stateCode:c.stateCode??'',gstin:c.gstin??'',
    notes:c.notes??'',creditDays:c.creditDays?.toString()??'',preferredPriceTier:c.preferredPriceTier??''});
  for (const block of blocks) if (c[block]) form.controls[block].patchValue(c[block]);
  form.markAsPristine();
}

const clean=(s:string)=>s.normalize('NFC').trim();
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
export function validate(form:ProfileForm,enabled:Set<Block>):Errors {
  const p=form.getRawValue(), errors:Errors={};
  function check(k:string,s:string,max:number,required=false) {
    if (unsafe(s)) errors[k]='Remove control characters.';
    else if (required && !clean(s)) errors[k]='This field is required.';
    else if (length(s)>max) errors[k]='Use at most '+max+' characters.';
  }
  check('name',p.name,200,true);
  check('notes',p.notes,2000);
  if (p.phone.trim() && contactIssue('phone',p.phone)) errors['phone']=contactIssue('phone',p.phone);
  if (p.email.trim() && (length(p.email)>254 || unsafe(p.email) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean(p.email))))
    errors['email']='Enter a valid email address.';
  if (p.registrationType==='regular') {
    if (!p.stateCode) errors['stateCode']='Choose the GST registration state.';
    const issue=contactIssue('gstin',p.gstin);
    if (issue) errors['gstin']=issue;
    else if (p.stateCode && !clean(p.gstin).startsWith(p.stateCode)) errors['gstin']='GSTIN must start with the selected state code.';
  }
  if (p.creditDays!=='' && (!/^\d{1,3}$/.test(p.creditDays) || Number(p.creditDays)>365))
    errors['creditDays']='Enter a whole number from 0 to 365.';
  for (const block of enabled) {
    const a=p[block], prefix=block+'.';
    check(prefix+'line1',a.line1,200,true);
    check(prefix+'line2',a.line2,200);
    check(prefix+'city',a.city,100,true);
    if (!a.stateCode) errors[prefix+'stateCode']='Choose a state.';
    else if (block==='billingAddress' && p.stateCode && a.stateCode!==p.stateCode)
      errors[prefix+'stateCode']='Billing state must match the customer state.';
    if (a.postalCode.trim() && !PIN.test(clean(a.postalCode))) errors[prefix+'postalCode']='Enter six digits starting with 1–9.';
  }
  return errors;
}
export function serialize(form:ProfileForm,enabled:Set<Block>):CustomerInput {
  const p=form.getRawValue();
  const out:CustomerInput={name:clean(p.name),registrationType:p.registrationType};
  if (p.customerKind) out.customerKind=p.customerKind;
  for (const k of ['phone','email','stateCode','notes'] as const) if (clean(p[k])) out[k]=clean(p[k]);
  if (p.registrationType==='regular') out.gstin=clean(p.gstin).toUpperCase();
  if (p.preferredPriceTier) out.preferredPriceTier=p.preferredPriceTier;
  if (p.creditDays!=='') out.creditDays=Number(p.creditDays);
  for (const block of enabled) {
    const a=p[block];
    out[block]={line1:clean(a.line1),city:clean(a.city),stateCode:a.stateCode,country:'IN',
      ...(clean(a.line2)?{line2:clean(a.line2)}:{}),...(clean(a.postalCode)?{postalCode:clean(a.postalCode)}:{})};
  }
  return out;
}
export const fields=Object.keys(labels).filter(k=>k!=='active' && k!=='duplicateOverride') as (keyof CustomerInput)[];
function compare(v:string|number|CustomerAddress|undefined) {
  return typeof v==='object'?JSON.stringify(v,Object.keys(v).sort()):v;
}
export function changes(before:Customer,after:CustomerInput):CustomerPatch {
  const result:CustomerPatch={version:before.version};
  for (const k of fields) if (compare(before[k])!==compare(after[k])) Object.assign(result,{[k]:after[k]??null});
  return result;
}
