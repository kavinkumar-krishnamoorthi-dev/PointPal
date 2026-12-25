import { Injectable } from '@angular/core';
import * as records from '../records/records-api';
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
export type Query = {
  mode: 'name'|'phone'|'gstin'; term: string; status: 'active'|'archived';
  registrationType: ''|RegistrationView; sort: 'nameAsc'|'nameDesc';
};
export type CustomerEvent = {
  actorId: string; occurredAt: string; version: number;
  action: 'customer.create'|'customer.update'|'customer.archive'|'customer.restore'|'customer.duplicateOverride';
  changedFields: (keyof CustomerInput|'active'|'duplicateOverride')[];
};
export type Warning = { level:'strong'|'warning'; expiresAt:string; confirmation:string; more:boolean;
  matches: (Identity & {fields: ('name'|'gstin'|'phone'|'email')[]})[] };

export { commandKey } from '../records/records-api';
export type { Page, Receipt } from '../records/records-api';

@Injectable({ providedIn:'root' })
export class CustomersApi extends records.RecordsApi<Customer,CustomerInput,CustomerPatch,Warning,CustomerEvent> {
  constructor() { super('customers','Customer'); }

  list(q: Query, cursor?:string) {
    const params = {status:q.status, ...(q.registrationType ? {registrationType:q.registrationType} : {}),
      sort:q.mode==='name' ? q.sort : 'idAsc', ...(cursor ? {cursor} : {})};
    const {timeout}=records;
    return q.term.trim()
      ? this.http.post<records.Page<Summary>>(this.root+'/search',{...params,mode:q.mode,term:q.term.trim()},{timeout})
      : this.http.get<records.Page<Summary>>(this.root,{params:{...params,sort:q.sort},timeout});
  }
}
