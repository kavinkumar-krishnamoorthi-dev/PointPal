import { isDeepStrictEqual } from 'node:util';
import { Schema, Types } from 'mongoose';
import { amounts, decimals, derived, fields, product, Product, required, units } from '../modules/products/product.dto';

export const productEvents:Record<string,readonly string[]>={
  'product.create':[...fields,'active'], 'product.update':fields,
  'product.archive':['active'], 'product.restore':['active'], 'product.duplicateOverride':['duplicateOverride'],
};
export const createdFields=[...required,'active'];
// Only these events can come from a CSV import.
export const importEvents=['product.create','product.update','product.duplicateOverride'];
export const productIndexes=[
  ['products','pm008_browse',{tenantId:1,active:1,nameKey:1,_id:1}],
  ['products','pm008_type',{tenantId:1,active:1,type:1,nameKey:1,_id:1}],
  ['products','pm008_category',{tenantId:1,active:1,categoryKey:1,nameKey:1,_id:1}],
  ['products','pm008_sku',{tenantId:1,active:1,skuNormalized:1,_id:1}],
  ['products','pm008_barcode',{tenantId:1,active:1,barcode:1,_id:1}],
  ['products','pm008_tax',{tenantId:1,taxCategoryId:1,_id:1}],
] as const;

// Decimal128 and ObjectId exist only in storage.
export function toProduct(row:Record<string,unknown>) {
  return Object.fromEntries(fields.filter(k=>row[k]!==undefined).map(k=>[k,
    row[k] instanceof Types.Decimal128 || row[k] instanceof Types.ObjectId ? String(row[k]) : row[k]])) as Product;
}
export function toStorage(p:Partial<Product>) {
  return Object.fromEntries(Object.entries(p).map(([k,v])=>[k,(decimals as readonly string[]).includes(k)
    ? Types.Decimal128.fromString(v) : k==='taxCategoryId' ? new Types.ObjectId(v) : v]));
}
export function canonicalProduct(row:Record<string,unknown>) {
  const stored=toProduct(row), p=product(stored) as Product;
  if(!isDeepStrictEqual(stored,p)) throw new Error('Noncanonical product');
  return derived(p);
}
export function extendProductSchema(s:Schema) {
  const actor={type:Schema.Types.ObjectId};
  s.add({nameKey:{type:String,required:true,maxlength:600},categoryKey:{type:String,maxlength:300},
    priceMode:{type:String,enum:['inclusive','exclusive']},archivedAt:Date,archivedBy:actor,stockFence:{type:Number,min:1,validate:Number.isSafeInteger},
    createdBy:{...actor,required:true,immutable:true},updatedBy:{...actor,required:true}});
  s.path('unit').validate((v:string)=>(units as readonly string[]).includes(v));
  s.path('tenantId').immutable(true);
  s.path('version').validate(Number.isSafeInteger);
  s.pre('validate',function(){
    try {
      const row=this.toObject() as Record<string,unknown>;
      const keys:Record<string,unknown>=canonicalProduct(row);
      if([...amounts,'lowStockThreshold','taxCategoryId','archivedAt','archivedBy'].some(k=>row[k]===null)
        || (row.active && row.archivedBy) || !row.archivedAt!==!row.archivedBy
        || ['nameKey','skuNormalized','categoryKey'].some(k=>row[k]!==keys[k])) this.invalidate('nameKey','Invalid product metadata');
    } catch { this.invalidate('name','Invalid product'); }
  });
}
