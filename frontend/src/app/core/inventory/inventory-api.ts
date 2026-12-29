import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { API_BASE } from '../auth/auth-contract';
import { Registration } from '../auth/onboarding-contract';
import type { Unit } from '../products/products-api';
import { Page, timeout } from '../records/records-api';

export type StockKind = 'opening'|'increase'|'decrease';
export type Reason = 'found'|'damaged'|'expired'|'lostOrStolen'|'ownUse'|'freeSample'|'countCorrection'|'other';
export type Acknowledgement = 'registrationLock'|'zeroCost';
// Quantities, costs and values stay exact decimal strings.
export type StockItem = {
  productId:string; sku:string; name:string; unit:Unit; category?:string; lowStockThreshold?:string;
  recorded:boolean; low:boolean; quantity?:string; averageCost?:string; value?:string; lastEntryDate?:string;
};
export type Stock = StockItem & { active:boolean; version:number; firstEntry:boolean; registrationType:Registration; referenceCost?:string };
export type StockEntry = {
  productId:string; kind:StockKind; quantity:string; unitCost?:string; reason?:Reason; note?:string;
  businessDate:string; version:number; acknowledge:Acknowledgement[];
};
type Holding = { quantity:string; averageCost:string; value:string };
export type StockReview = { version:number; before?:Holding; change:{quantity:string; value:string; unitCost:string}; after:Holding; required:Acknowledgement[] };
export type MovementKind = 'opening'|'adjustment'|'purchase'|'purchaseCancellation';
export type Movement = {
  id:string; productId:string; sku:string; name:string; unit:Unit; kind:MovementKind; purchaseId?:string; businessDate:string; sequence:number;
  deltaQuantity:string; deltaValue:string; unitCost:string; quantityAfter:string; valueAfter:string; reason?:Reason; note?:string;
  actorId:string; createdAt:string;
};
export type StockReceipt = { kind:'stock'; resultId:string; productId:string; sequence:number };
export type StockQuery = { mode:'name'|'sku'|'barcode'; term:string; category:string; stock:'all'|'inStock'|'zero'|'notRecorded' };
export type HistoryQuery = { kind:''|MovementKind; from:string; to:string };

@Injectable({ providedIn:'root' })
export class InventoryApi {
  private readonly http=inject(HttpClient);
  private readonly root=API_BASE+'/inventory';

  list(q:StockQuery,cursor?:string) {
    const term=q.term.trim();
    return this.page<StockItem>('',{category:q.category.trim(),stock:q.stock==='all'?'':q.stock,...(term?{mode:q.mode,term}:{}),cursor});
  }
  alerts(cursor?:string) { return this.page<StockItem>('/alerts',{cursor}); }
  history(q:HistoryQuery,productId?:string,cursor?:string) { return this.page<Movement>('/movements',{...q,productId,cursor}); }
  detail(id:string) {
    if (!/^[a-f0-9]{24}$/i.test(id)) throw new Error('Invalid record identifier');
    return firstValueFrom(this.http.get<Stock>(this.root+'/products/'+id,{timeout}));
  }
  preview(entry:StockEntry) { return firstValueFrom(this.http.post<StockReview>(this.root+'/adjustments/preview',entry,{timeout})); }
  // The key travels in headers and is never stored.
  save(entry:StockEntry,key:string) {
    return firstValueFrom(this.http.post<StockReceipt>(this.root+'/adjustments',entry,{headers:{'Idempotency-Key':key},timeout}));
  }
  receipt(key:string) {
    return firstValueFrom(this.http.get<StockReceipt>(this.root+'/receipt',{headers:{'Inventory-Receipt-Key':key},timeout}));
  }
  private page<T>(path:string,query:Record<string,string|undefined>) {
    const params=Object.fromEntries(Object.entries(query).filter((e):e is [string,string]=>!!e[1]));
    return this.http.get<Page<T>>(this.root+path,{params,timeout});
  }
}
