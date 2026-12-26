import { Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { Registration } from '../auth/onboarding-contract';
import { Page, RecordRow, RecordsApi, Reviewed, timeout, Versioned } from '../records/records-api';

export type ProductType = 'goods'|'service';
export type PriceMode = 'inclusive'|'exclusive';
export type Unit = 'piece'|'pair'|'dozen'|'box'|'pack'|'bag'|'bottle'|'kilogram'|'gram'|'litre'|'millilitre'|'metre'|'squareMetre'|'hour'|'service';
// Amounts and quantities stay exact decimal strings.
export type ProductInput = {
  sku:string; name:string; type:ProductType; unit:Unit; category?:string; barcode?:string;
  retailPrice:string; wholesalePrice?:string; priceMode?:PriceMode; indicativePurchaseCost?:string;
  hsnSac?:string; taxCategoryId?:string; lowStockThreshold?:string;
};
export type ProductField = keyof ProductInput;
type Required = 'sku'|'name'|'type'|'unit'|'retailPrice';
export type ProductPatch = Versioned & { [P in ProductField]?: ProductInput[P] | (P extends Required ? never : null) };
export type TaxCategory = { id:string; name:string; status:'active'|'scheduled'|'retired';
  treatment?:'taxable'|'exempt'|'nil'|'nonGST'; rate?:string };
// Quantity only. Absent for services and on servers without Inventory.
export type ProductStock = { recorded:boolean; quantity?:string; low:boolean };
export type ProductSummary = RecordRow & Pick<ProductInput,'sku'|'name'|'type'|'unit'|'category'|'retailPrice'|'wholesalePrice'|'priceMode'>
  & { effectiveWholesalePrice:string; taxCategory?:TaxCategory; stock?:ProductStock };
export type Product = ProductSummary & Pick<ProductInput,'barcode'|'hsnSac'|'lowStockThreshold'|'indicativePurchaseCost'>
  & { used:boolean; createdAt:string; updatedAt:string; archivedAt?:string };
export type ProductOptions = {
  registrationType:Registration; defaultPriceMode?:PriceMode; taxCategoryAssigned:boolean; units:Unit[];
  categories:string[]; moreCategories:boolean; taxCategories:TaxCategory[]; moreTaxCategories:boolean;
};
export type ProductQuery = {
  mode:'name'|'sku'|'barcode'; term:string; status:'active'|'archived'; type:''|ProductType;
  category:string; taxStatus:''|'set'|'notSet'; sort:'nameAsc'|'nameDesc';
};
export type ProductWarning = Reviewed & { level:'warning'; matches:{id:string; name:string; sku:string; active:boolean}[] };
export type ProductEvent = {
  actorId:string; occurredAt:string; version:number; importId?:string;
  action:'product.create'|'product.update'|'product.archive'|'product.restore'|'product.duplicateOverride';
  changedFields:(ProductField|'active'|'duplicateOverride')[];
};

@Injectable({ providedIn:'root' })
export class ProductsApi extends RecordsApi<Product,ProductInput,ProductPatch,ProductWarning,ProductEvent> {
  constructor() { super('products','Product'); }

  list(q:ProductQuery,cursor?:string) {
    const term=q.term.trim(), params:Record<string,string>={status:q.status};
    for (const [key,value] of Object.entries({type:q.type,category:q.category.trim(),taxStatus:q.taxStatus,cursor}))
      if (value) params[key]=value;
    if (term) Object.assign(params,{mode:q.mode,term});
    // The API orders SKU and barcode searches itself.
    if (!term || q.mode==='name') params['sort']=q.sort;
    return this.http.get<Page<ProductSummary>>(this.root,{params,timeout});
  }
  options() { return firstValueFrom(this.http.get<ProductOptions>(this.root+'/options',{timeout})); }
}
