import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { Customer, CustomerAddress, CustomerEvent, Page, Query } from '../../core/customers/customers-api';
import { apiProblem } from '../../core/auth/auth-api';
import { RecordMemory, RecordPager } from '../records/list';
import { INDIAN_STATES } from '../../core/settings/states';

export const labels:Record<CustomerEvent['changedFields'][number],string> = {
  name:'Name', customerKind:'Customer type', registrationType:'GST registration', gstin:'GSTIN',
  phone:'Phone', email:'Email', stateCode:'State', billingAddress:'Billing address',
  shippingAddress:'Shipping address', preferredPriceTier:'Price tier', creditDays:'Credit days',
  notes:'Notes', active:'Status', duplicateOverride:'Duplicate override'
};
export const types = {regular:'Regular GST',unregistered:'Unregistered',composition:'Composition'};
export const tier = {retail:'Retail',wholesale:'Wholesale'};
export const defaults = ():Query => ({status:'active',registrationType:'',sort:'nameAsc',mode:'name',term:''});
export const addressText = (a?:CustomerAddress) => a
  ? [a.line1,a.line2,a.city,INDIAN_STATES[a.stateCode],a.postalCode,'India'].filter(Boolean).join(', ') : '';
export function describe(row:Customer) {
  return {
    name:row.name, customerKind:row.customerKind==='business'?'Business':row.customerKind?'Individual':'',
    phone:row.phone, email:row.email, registrationType:types[row.registrationType], gstin:row.gstin,
    stateCode:row.stateCode && INDIAN_STATES[row.stateCode], billingAddress:addressText(row.billingAddress),
    shippingAddress:addressText(row.shippingAddress),
    preferredPriceTier:tier[row.effectivePriceTier]+(row.preferredPriceTier?'':' · Business default'),
    creditDays:row.creditDays?.toString(), notes:row.notes
  };
}
export function message(error:unknown) {
  const {status,code,reference} = apiProblem(error);
  const text = status===404 ? 'This customer is unavailable.' :
    status===403 ? 'You no longer have access to customers.' :
    status===429 ? 'Too many requests. Wait a minute before trying again.' :
    code==='DUPLICATE_REVIEW_REQUIRED' ? 'The duplicate review changed or expired. Review the matches again before saving.' :
    code==='IDEMPOTENCY_CONFLICT' ? 'This request conflicts with an earlier submission. Check the customer before continuing.' :
    status===400 || status===422 ? 'Check the highlighted information and GST registration before continuing.' :
    status===413 ? 'The entry is too large. Shorten the information and try again.' :
    'Could not complete this request. Check your connection and try again.';
  return text + (reference ? ' Support reference '+reference : '');
}

@Injectable()
export class DirectoryMemory extends RecordMemory<Query> {
  query=defaults();
  protected initial() { return defaults(); }
}
export class Pager<T> extends RecordPager<T> {
  constructor(pages:string[],read:(cursor?:string)=>Observable<Page<T>>) { super(inject(DirectoryMemory),pages,read,message); }
}
