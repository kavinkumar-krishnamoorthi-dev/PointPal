import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { API_BASE } from '../auth/auth-contract';
import { Address, PriceTier, Registration } from '../auth/onboarding-contract';

export type CustomerAddress = Omit<Address, 'postalCode'> & { postalCode?: string };
export type CustomerInput = {
  name: string; customerKind?: 'individual' | 'business'; registrationType: Registration;
  stateCode?: string; gstin?: string; phone?: string; email?: string;
  billingAddress?: CustomerAddress; shippingAddress?: CustomerAddress;
  preferredPriceTier?: PriceTier; creditDays?: number; notes?: string;
};
export type CustomerPatch = { version: number } & {
  [P in keyof CustomerInput]?: CustomerInput[P] | (P extends 'name' | 'registrationType' ? never : null);
};
type RegistrationView = Registration | 'composition';
export type Customer = Omit<CustomerInput, 'registrationType'> & {
  registrationType: RegistrationView; id: string; active: boolean; version: number;
  effectivePriceTier: PriceTier; createdAt: string; updatedAt: string; archivedAt?: string;
};
type Identity = Pick<Customer, 'id'|'name'|'active'> & { phoneHint?: string; gstinHint?: string };
export type Summary = Identity & Pick<Customer,'registrationType'|'effectivePriceTier'|'preferredPriceTier'|'version'>;
export type Page<T> = { items: T[]; nextCursor?: string };
export type Query = {
  mode: 'name'|'phone'|'gstin'; term: string; status: 'active'|'archived';
  registrationType: ''|RegistrationView; sort: 'nameAsc'|'nameDesc';
};
export type CustomerEvent = {
  actorId: string; occurredAt: string; version: number;
  action: 'customer.create'|'customer.update'|'customer.archive'|'customer.restore'|'customer.duplicateOverride';
  changedFields: (keyof CustomerInput|'active'|'duplicateOverride')[];
};
export type ReviewIntent = {operation:'create'; input:CustomerInput}
  | {operation:'update'; id:string; input:CustomerPatch}
  | {operation:'restore'; id:string; input:{version:number}};
export type Intent = ReviewIntent | {operation:'archive'; id:string; input:{version:number}};
export type Attempt = {intent: Intent; key: string; proof?: string};
export type Warning = { level:'strong'|'warning'; expiresAt:string; confirmation:string; more:boolean;
  matches: (Identity & {fields: ('name'|'gstin'|'phone'|'email')[]})[] };
export type Receipt = {resultId:string; version:number; changed:boolean};

export function commandKey() {
  return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(24))))
    .replaceAll('+','-').replaceAll('/','_');
}
const root = API_BASE + '/customers';
function path(id:string) {
  if (!/^[a-f0-9]{24}$/i.test(id)) throw new Error('Invalid customer identifier');
  return root + '/' + id;
}
const timeout = 15000;
@Injectable({ providedIn:'root' })
export class CustomersApi {
  private readonly http = inject(HttpClient);

  list(q: Query, cursor?:string) {
    const params = {status:q.status, ...(q.registrationType ? {registrationType:q.registrationType} : {}),
      sort:q.mode==='name' ? q.sort : 'idAsc', ...(cursor ? {cursor} : {})};
    return q.term.trim()
      ? this.http.post<Page<Summary>>(root+'/search',{...params,mode:q.mode,term:q.term.trim()},{timeout})
      : this.http.get<Page<Summary>>(root,{params:{...params,sort:q.sort},timeout});
  }
  detail(id:string) { return firstValueFrom(this.http.get<Customer>(path(id),{timeout})); }
  activity(id:string,cursor?:string) {
    return this.http.get<Page<CustomerEvent>>(path(id)+'/activity',{params:cursor ? {cursor} : {},timeout});
  }
  review(intent:ReviewIntent,key:string) {
    return firstValueFrom(this.http.post<Warning|{level:'none'}>(root+'/duplicate-check',intent,
      {headers:{'Idempotency-Key':key},timeout}));
  }
  receipt(key:string) {
    return firstValueFrom(this.http.get<Receipt>(root+'/receipt',{headers:{'Customer-Receipt-Key':key},timeout}));
  }
  save({intent,key,proof}:Attempt) {
    const headers:Record<string,string> = {'Idempotency-Key':key};
    if (proof) headers['Customer-Duplicate-Confirmation']=proof;
    const options={headers,timeout};
    if (intent.operation==='update') return firstValueFrom(this.http.patch<Receipt>(path(intent.id),intent.input,options));
    const url = intent.operation==='create' ? root : path(intent.id)+'/'+intent.operation;
    return firstValueFrom(this.http.post<Receipt>(url,intent.input,options));
  }
}
