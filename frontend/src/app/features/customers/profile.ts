import { FormGroup } from '@angular/forms';
import { Customer, CustomerInput, CustomerPatch } from '../../core/customers/customers-api';
import { PriceTier, Registration } from '../../core/auth/onboarding-contract';
import type { Errors } from '../records/editor';
import { addressErrors, addressGroup, addressInput, clean, contactErrors, control, dayErrors, difference, registrationErrors } from '../records/party';
import { labels } from './shared';

export { contactIssue } from '../records/party';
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

export function validate(form:ProfileForm,enabled:Set<Block>):Errors {
  const p=form.getRawValue(), errors:Errors={};
  contactErrors(errors,p);
  if (p.registrationType==='regular') registrationErrors(errors,p);
  dayErrors(errors,'creditDays',p.creditDays);
  for (const block of enabled) addressErrors(errors,block,p[block],block==='billingAddress'?p.stateCode:'','Billing state must match the customer state.');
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
  for (const block of enabled) out[block]=addressInput(p[block]);
  return out;
}
export const fields=Object.keys(labels).filter(k=>k!=='active' && k!=='duplicateOverride') as (keyof CustomerInput)[];
export const changes=(before:Customer,after:CustomerInput):CustomerPatch=>
  ({version:before.version,...difference<Partial<Record<keyof CustomerInput,unknown>>>(fields,before,after)});
