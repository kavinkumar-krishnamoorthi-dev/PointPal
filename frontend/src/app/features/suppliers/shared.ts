import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { apiProblem } from '../../core/auth/auth-api';
import { Page } from '../../core/records/records-api';
import { INDIAN_STATES } from '../../core/settings/states';
import { Supplier, SupplierEvent, SupplierQuery } from '../../core/suppliers/suppliers-api';
import { inr } from '../products/shared';
import { RecordMemory, RecordPager } from '../records/list';
import { addressText, types } from '../records/party';

export const labels:Record<SupplierEvent['changedFields'][number],string> = {
  name:'Name', registrationType:'GST registration', gstin:'GSTIN', stateCode:'State', phone:'Phone', email:'Email',
  address:'Address', paymentDays:'Payment days', notes:'Notes', active:'Status', duplicateOverride:'Duplicate override'
};
export const defaults = ():SupplierQuery => ({status:'active',registrationType:'',sort:'nameAsc',mode:'name',term:''});
// Place the decimal point in the paise text. Never convert an amount to a JavaScript number.
export const rupees = (minor:string) => inr(minor.padStart(3,'0').replace(/(\d\d)$/,'.$1'));
export function describe(row:Supplier) {
  return {
    name:row.name, registrationType:types[row.registrationType], gstin:row.gstin,
    stateCode:row.stateCode && INDIAN_STATES[row.stateCode], phone:row.phone, email:row.email,
    address:addressText(row.address), paymentDays:row.paymentDays?.toString(), notes:row.notes
  };
}
export function message(error:unknown) {
  const {status,code,reference} = apiProblem(error);
  const text = status===404 ? 'This supplier is unavailable.' :
    status===403 ? 'You no longer have access to suppliers.' :
    status===429 ? 'Too many requests. Wait a minute before trying again.' :
    status===503 ? 'Suppliers are not available on this server right now. Try again later.' :
    code==='DUPLICATE_REVIEW_REQUIRED' ? 'The duplicate review changed or expired. Review the matches again before saving.' :
    code==='IDEMPOTENCY_CONFLICT' ? 'This request conflicts with an earlier submission. Check the supplier before continuing.' :
    status===400 || status===422 ? 'Check the highlighted information and GST registration before continuing.' :
    status===413 ? 'The entry is too large. Shorten the information and try again.' :
    'Could not complete this request. Check your connection and try again.';
  return text + (reference ? ' Support reference '+reference : '');
}

@Injectable()
export class DirectoryMemory extends RecordMemory<SupplierQuery> {
  query=defaults();
  protected initial() { return defaults(); }
}
export class Pager<T> extends RecordPager<T> {
  constructor(pages:string[],read:(cursor?:string)=>Observable<Page<T>>) { super(inject(DirectoryMemory),pages,read,message); }
}
