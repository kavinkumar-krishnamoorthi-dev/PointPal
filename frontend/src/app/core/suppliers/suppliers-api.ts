import { Injectable } from '@angular/core';
import * as records from '../records/records-api';
import { Address } from '../auth/onboarding-contract';

export type SupplierRegistration = 'regular'|'composition'|'unregistered';
export type SupplierAddress = Omit<Address, 'postalCode'> & { postalCode?: string };
export type SupplierInput = {
  name: string; registrationType: SupplierRegistration; gstin?: string; stateCode?: string;
  phone?: string; email?: string; address?: SupplierAddress; paymentDays?: number; notes?: string;
};
export type SupplierPatch = { version: number } & {
  [P in keyof SupplierInput]?: SupplierInput[P] | (P extends 'name' | 'registrationType' ? never : null);
};
// Exact integer paise as decimal text.
type Owed = { outstandingMinor: string; overdueMinor: string };
export type Supplier = SupplierInput & Owed & {
  id: string; active: boolean; version: number; createdAt: string; updatedAt: string; archivedAt?: string;
};
type Identity = Pick<Supplier, 'id'|'name'|'active'> & { phoneHint?: string; gstinHint?: string };
export type SupplierSummary = Identity & Owed & Pick<Supplier, 'registrationType'|'version'>;
export type SupplierQuery = {
  mode: 'name'|'phone'|'gstin'; term: string; status: 'active'|'archived';
  registrationType: ''|SupplierRegistration; sort: 'nameAsc'|'nameDesc';
};
export type SupplierEvent = {
  actorId: string; occurredAt: string; version: number;
  action: 'supplier.create'|'supplier.update'|'supplier.archive'|'supplier.restore'|'supplier.duplicateOverride';
  changedFields: (keyof SupplierInput|'active'|'duplicateOverride')[];
};
export type SupplierWarning = { level: 'strong'|'warning'; expiresAt: string; confirmation: string; more: boolean;
  matches: (Identity & { fields: ('name'|'gstin'|'phone'|'email')[] })[] };

@Injectable({ providedIn: 'root' })
export class SuppliersApi extends records.RecordsApi<Supplier, SupplierInput, SupplierPatch, SupplierWarning, SupplierEvent> {
  constructor() { super('suppliers', 'Supplier'); }

  // Search terms travel in the body, never in the address.
  list(q: SupplierQuery, cursor?: string) {
    const params = { status: q.status, ...(q.registrationType ? { registrationType: q.registrationType } : {}),
      sort: q.mode === 'name' ? q.sort : 'idAsc', ...(cursor ? { cursor } : {}) };
    const { timeout } = records;
    return q.term.trim()
      ? this.http.post<records.Page<SupplierSummary>>(this.root + '/search', { ...params, mode: q.mode, term: q.term.trim() }, { timeout })
      : this.http.get<records.Page<SupplierSummary>>(this.root, { params: { ...params, sort: q.sort }, timeout });
  }
}
