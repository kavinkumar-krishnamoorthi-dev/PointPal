import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiProblem } from '../../core/auth/auth-api';
import { BillProblem, BillQuery, BillState, BillStatus, BillSummary, BillTreatment, billProblem, PayMethod } from '../../core/purchases/purchases-api';
import { Page } from '../../core/records/records-api';
import { RecordMemory, RecordPager } from '../records/list';
import { inr } from '../products/shared';
import { rupees } from '../suppliers/shared';

export const defaults=():BillQuery=>({view:'all',billNumber:'',from:'',to:'',supplierId:''});
export const methodNames:Record<PayMethod,string>={cash:'Cash',UPI:'UPI',card:'Card',bankTransfer:'Bank transfer',other:'Other'};
export const treatmentNames:Record<BillTreatment,string>={taxable:'Taxable',exempt:'Exempt',nil:'Nil rated',nonGST:'Non-GST',notCharged:'Not charged'};
const stateNames:Record<BillState,string>={unpaid:'Unpaid',partial:'Part paid',paid:'Paid',cancelled:'Cancelled'};
export const statusText=(row:{status:BillStatus;state?:BillState;overdue?:boolean})=>
  row.status==='draft'?'Draft':row.overdue?stateNames[row.state!]+' · Overdue':stateNames[row.state ?? 'cancelled'];
export const statusOf=(row:BillSummary)=>statusText(row);

// Signed amounts keep their exact text.
export const signedRupees=(minor:string|number)=>{ const text=String(minor); return text.startsWith('-')?'−'+rupees(text.slice(1)):rupees(text); };
export const signedValue=(value:string)=>value.startsWith('-')?'−'+inr(value.slice(1)):inr(value);
const day=new Intl.DateTimeFormat('en-IN',{timeZone:'UTC',dateStyle:'medium'});
export const dateText=(value:string)=>day.format(Date.parse(value));
export const indiaToday=()=>new Date(Date.now()+19800000).toISOString().slice(0,10);
export function addDays(date:string,days:number) { return new Date(Date.parse(date)+days*86400000).toISOString().slice(0,10); }
export const validDate=(s:string)=>/^\d{4}-\d{2}-\d{2}$/.test(s) && s>='2000-01-01';

export const moneyPattern=/^(?:0|[1-9]\d{0,12})(?:\.\d{1,2})?$/;
export const toMinor=(text:string)=>{
  const [whole,part='']=text.trim().split('.');
  return (whole+part.padEnd(2,'0')).replace(/^0+(?=\d)/,'');
};
export const fromMinor=(minor:string)=>minor.padStart(3,'0').replace(/(\d\d)$/,'.$1').replace(/\.00$/,'');

const texts:Record<string,string>={
  STALE_VERSION:'This bill changed after you opened it. The latest details are shown. Check them before continuing.',
  PURCHASE_STATE_CONFLICT:'This bill was already posted, cancelled or changed. The latest details are shown.',
  PURCHASE_DUPLICATE_BILL:'A posted bill from this supplier already has this number in the same financial year.',
  PURCHASE_CONFIRMATION_REQUIRED:'This bill needs a confirmation that was not shown. Review it again.',
  PURCHASE_HAS_PAYMENTS:'Reverse the payments on this bill first.',
  PAYMENT_EXCEEDS_BALANCE:'The payment is more than you owe on this bill.',
  PAYMENT_REVERSED:'This payment was already reversed.',
  STOCK_INSUFFICIENT:'Some of these goods have already left your stock, so this bill can’t be cancelled.',
  STOCK_DATE_CONFLICT:'A later stock entry exists for a product on this bill. Use the date of that entry or a later date.',
  SUPPLIER_STATE_CONFLICT:'This supplier changed or was archived. Check the supplier before continuing.',
  PRODUCT_STATE_CONFLICT:'A product on this bill changed or was archived. Check it before continuing.',
  IDEMPOTENCY_CONFLICT:'This request conflicts with an earlier submission. Check the bill before continuing.'
};
export function describeProblem({status,code,reference}:ApiProblem) {
  const text=status===404?'This bill is unavailable.':
    status===403?'You no longer have access to purchases.':
    status===429?'Too many requests. Wait a minute before trying again.':
    status===503?'Purchases are not available on this server right now. Try again later.':
    code && Object.hasOwn(texts,code)?texts[code]:
    status===400 || status===422?'Check the highlighted information before continuing.':
    status===413?'This bill is too large. Shorten it and try again.':
    'Could not complete this request. Check your connection and try again.';
  return text+(reference?' Support reference '+reference:'');
}
export const message=(error:unknown)=>describeProblem(billProblem(error));

@Injectable()
export class PurchaseMemory extends RecordMemory<BillQuery> {
  query=defaults();
  supplier:{id:string;name:string}|null=null;
  // A problem chosen on the review page, to be shown on the entry page.
  problem?:{id:string;problem:BillProblem};
  protected initial() { return defaults(); }
  override clear() { super.clear(); this.supplier=null; this.problem=undefined; }
}
export class Pager<T> extends RecordPager<T> {
  constructor(pages:string[],read:(cursor?:string)=>Observable<Page<T>>) { super(inject(PurchaseMemory),pages,read,message); }
}
