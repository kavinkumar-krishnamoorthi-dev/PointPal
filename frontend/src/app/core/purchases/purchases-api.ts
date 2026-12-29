import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { API_BASE } from '../auth/auth-contract';
import { apiProblem } from '../auth/auth-api';
import type { ProductType, Unit } from '../products/products-api';
import { Page, timeout } from '../records/records-api';
import type { SupplierAddress, SupplierRegistration } from '../suppliers/suppliers-api';

// Amounts ending in Minor are whole paise as text. Quantities, prices, rates and stock values are exact decimal text.
export type BillStatus = 'draft'|'posted'|'cancelled';
export type BillState = 'unpaid'|'partial'|'paid'|'cancelled';
export type BillView = 'all'|'draft'|'owed'|'overdue'|'cancelled';
export type BillTreatment = 'taxable'|'exempt'|'nil'|'nonGST'|'notCharged';
export type PayMethod = 'cash'|'UPI'|'card'|'bankTransfer'|'other';
export type BillAcknowledgement = 'registrationLock'|'startsStock'|'zeroCost';
export type ProblemCode = 'NO_LINES'|'BILL_DATE'|'RECEIVED_DATE'|'DUE_DATE'|'SUPPLIER_ARCHIVED'|'DUPLICATE_BILL'|'PRODUCT_ARCHIVED'
  |'QUANTITY'|'DISCOUNT'|'GST'|'STOCK_DATE'|'AMOUNT_LIMIT';
export type EnteredGst = { treatment:BillTreatment; rate?:string; claimable?:boolean };
export type LineInput = { productId:string; quantity:string; unitPrice:string; discountMinor?:string; gst?:EnteredGst };
export type BillInput = {
  supplierId:string; billNumber:string; billDate:string; receivedDate:string; dueDate?:string; priceMode:'exclusive'|'inclusive';
  lines:LineInput[]; billDiscountMinor?:string; roundOffMinor?:number;
};
type Taxes = { cgstMinor:string; sgstMinor:string; utgstMinor:string; igstMinor:string };
export type BillLine = Omit<LineInput,'gst'> & {
  lineId:string; sku:string; name:string; type:ProductType; unit:Unit; hsnSac?:string; gst?:EnteredGst & Partial<Taxes>;
  grossMinor?:string; allocatedDiscountMinor?:string; taxableMinor?:string; totalMinor?:string; stockValueMinor?:string;
};
export type BillTotals = Taxes & { grossMinor:string; discountMinor:string; taxableMinor:string; roundOffMinor:number; totalMinor:string };
export type BillParty = { legalName:string; registrationType:SupplierRegistration; gstin?:string; stateCode?:string; address?:SupplierAddress; phone?:string };
export type BillBalance = {
  totalMinor:string; cancelledMinor:string; paidMinor:string; outstandingMinor:string; state:BillState; overdue:boolean;
  lastEventDate:string; version:number;
};
export type Bill = Omit<BillInput,'lines'> & {
  id:string; status:BillStatus; supplierName:string; lines:BillLine[]; version:number; createdAt:string; updatedAt:string;
  supplier?:BillParty; buyer?:BillParty; placeOfSupply?:string; totals?:BillTotals; balance?:BillBalance; postedAt?:string;
  cancellation?:{ date:string; reason:string; valuationDifference:string; actorId:string; createdAt:string };
};
export type BillSummary = {
  id:string; status:BillStatus; supplierId:string; supplierName:string; billNumber:string; billDate:string; dueDate?:string;
  totalMinor?:string; outstandingMinor?:string; state?:BillState; overdue?:boolean; version:number;
};
type Holding = { quantity:string; averageCost:string; value:string };
export type BillProblem = { code:ProblemCode; lineId?:string };
export type BillReview = {
  version:number; supplierVersion:number; totals?:BillTotals; required:BillAcknowledgement[]; problems:BillProblem[];
  stock:{ productId:string; recorded:boolean; before?:Holding; received:{quantity:string;value:string}; after:Holding }[];
};
export type CancelReview = {
  version:number; earliestDate:string; blocked?:'PURCHASE_HAS_PAYMENTS'|'STOCK_INSUFFICIENT'; valuationDifference?:string;
  stock:{ productId:string; quantity:string; billValue:string; removedValue:string }[];
};
export type PaymentEvent = {
  id:string; kind:'payment'|'reversal'; amountMinor:string; date:string; method:PayMethod; reference?:string; reason?:string;
  reversesId?:string; reversed?:boolean; actorId:string; createdAt:string;
};
export type SupplierEntry = {
  kind:'bill'|'cancellation'|'payment'|'reversal'; id:string; purchaseId:string; billNumber:string; businessDate:string;
  effectMinor:string; method?:PayMethod; reference?:string;
};
export type PurchaseReceipt = { kind:string; resultId:string; purchaseId:string; version:number; changed:boolean };
export type BillQuery = { view:BillView; billNumber:string; from:string; to:string; supplierId:string };
export type DateRange = { from:string; to:string };
export type BillAction =
  | { action:'post'; body:{version:number; supplierVersion:number; totalMinor:string; acknowledge:BillAcknowledgement[]} }
  | { action:'discard'; body:{version:number} }
  | { action:'cancel'; body:{version:number; date:string; reason:string; valuationDifference:string} }
  | { action:'payments'; body:{version:number; amountMinor:string; date:string; method:PayMethod; reference?:string} };

const path=(id:string)=>{
  if (!/^[a-f0-9]{24}$/i.test(id)) throw new Error('Invalid record identifier');
  return '/'+id;
};
// The shared parser drops line positions, so read them here with a closed list of names.
export function billProblem(error:unknown) {
  const items=error instanceof HttpErrorResponse && Array.isArray(error.error?.fieldErrors)?error.error.fieldErrors:[];
  const fields=items.map((i:{field?:unknown}|null)=>i?.field).filter((f:unknown):f is string=>typeof f==='string'
    && /^(?:lines\.\d{1,2}\.[a-zA-Z]{1,20}(?:\.[a-zA-Z]{1,20})?|[a-zA-Z]{1,40})$/.test(f));
  return {...apiProblem(error),fields:fields as string[]};
}

@Injectable({ providedIn:'root' })
export class PurchasesApi {
  private readonly http=inject(HttpClient);
  private readonly root=API_BASE+'/purchases';

  list(q:BillQuery,cursor?:string) { return this.page<BillSummary>(this.root,{...q,view:q.view==='all'?'':q.view,billNumber:q.billNumber.trim(),cursor}); }
  detail(id:string) { return this.get<Bill>(this.root+path(id)); }
  review(id:string) { return this.get<BillReview>(this.root+path(id)+'/review'); }
  cancellation(id:string) { return this.get<CancelReview>(this.root+path(id)+'/cancellation'); }
  payments(id:string,cursor?:string) { return this.page<PaymentEvent>(this.root+path(id)+'/payments',{cursor}); }
  transactions(supplierId:string,q:DateRange,cursor?:string) {
    return this.page<SupplierEntry>(API_BASE+'/suppliers'+path(supplierId)+'/transactions',{...q,cursor});
  }

  // Every key travels in headers and is never stored.
  create(input:BillInput,key:string) { return this.send(this.root,input,key); }
  update(id:string,version:number,input:BillInput,key:string) {
    return firstValueFrom(this.http.patch<PurchaseReceipt>(this.root+path(id),{version,...input},{headers:{'Idempotency-Key':key},timeout}));
  }
  act(id:string,{action,body}:BillAction,key:string) { return this.send(this.root+path(id)+'/'+action,body,key); }
  reverse(paymentId:string,body:{version:number;date:string;reason:string},key:string) {
    return this.send(API_BASE+'/supplier-payments'+path(paymentId)+'/reverse',body,key);
  }
  receipt(key:string) {
    return firstValueFrom(this.http.get<PurchaseReceipt>(this.root+'/receipt',{headers:{'Purchase-Receipt-Key':key},timeout}));
  }
  private send(url:string,body:object,key:string) {
    return firstValueFrom(this.http.post<PurchaseReceipt>(url,body,{headers:{'Idempotency-Key':key},timeout}));
  }
  private get<T>(url:string) { return firstValueFrom(this.http.get<T>(url,{timeout})); }
  private page<T>(url:string,query:Record<string,string|undefined>) {
    const params=Object.fromEntries(Object.entries(query).filter((e):e is [string,string]=>!!e[1]));
    return this.http.get<Page<T>>(url,{params,timeout});
  }
}
