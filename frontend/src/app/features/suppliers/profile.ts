import { FormGroup } from '@angular/forms';
import { Supplier, SupplierInput, SupplierPatch, SupplierRegistration } from '../../core/suppliers/suppliers-api';
import type { Errors } from '../records/editor';
import { addressErrors, addressGroup, addressInput, clean, contactErrors, control, dayErrors, difference, registrationErrors } from '../records/party';
import { labels } from './shared';

export const supplierForm = () => new FormGroup({
  name:control<string>(''),registrationType:control<SupplierRegistration>('unregistered'),
  gstin:control<string>(''),stateCode:control<string>(''),phone:control<string>(''),email:control<string>(''),
  address:addressGroup(),paymentDays:control<string>(''),notes:control<string>('')
});
export type ProfileForm = ReturnType<typeof supplierForm>;
export function populate(form:ProfileForm,s?:Supplier) {
  form.reset();
  if (!s) return;
  form.patchValue({name:s.name,registrationType:s.registrationType,gstin:s.gstin??'',stateCode:s.stateCode??'',
    phone:s.phone??'',email:s.email??'',paymentDays:s.paymentDays?.toString()??'',notes:s.notes??''});
  if (s.address) form.controls.address.patchValue(s.address);
  form.markAsPristine();
}
export function validate(form:ProfileForm,withAddress:boolean):Errors {
  const p=form.getRawValue(), errors:Errors={};
  contactErrors(errors,p);
  if (p.registrationType!=='unregistered') registrationErrors(errors,p);
  dayErrors(errors,'paymentDays',p.paymentDays);
  if (withAddress) addressErrors(errors,'address',p.address,p.stateCode,'Address state must match the supplier state.');
  return errors;
}
export function serialize(form:ProfileForm,withAddress:boolean):SupplierInput {
  const p=form.getRawValue();
  const out:SupplierInput={name:clean(p.name),registrationType:p.registrationType};
  for (const k of ['stateCode','phone','email','notes'] as const) if (clean(p[k])) out[k]=clean(p[k]);
  if (p.registrationType!=='unregistered') out.gstin=clean(p.gstin).toUpperCase();
  if (p.paymentDays!=='') out.paymentDays=Number(p.paymentDays);
  if (withAddress) out.address=addressInput(p.address);
  return out;
}
export const fields=Object.keys(labels).filter(k=>k!=='active' && k!=='duplicateOverride') as (keyof SupplierInput)[];
export const changes=(before:Supplier,after:SupplierInput):SupplierPatch=>
  ({version:before.version,...difference<Partial<Record<keyof SupplierInput,unknown>>>(fields,before,after)});
