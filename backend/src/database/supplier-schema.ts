import { Schema } from 'mongoose';
import { isDeepStrictEqual } from 'node:util';
import { derived } from '../common/party';
import { fields, Profile, profile } from '../modules/suppliers/supplier.dto';

export const supplierEvents:Record<string,readonly string[]>={
  'supplier.create':[...fields,'active'], 'supplier.update':fields,
  'supplier.archive':['active'], 'supplier.restore':['active'], 'supplier.duplicateOverride':['duplicateOverride'],
};
export function canonicalSupplier(row:Record<string,unknown>) {
  const p=profile(row) as Profile;
  if(fields.some(k=>!isDeepStrictEqual(row[k],p[k]))) throw new Error('Noncanonical supplier');
  return derived(p);
}
export function extendSupplierSchema(s:Schema) {
  const actor={type:Schema.Types.ObjectId};
  s.add({nameKey:{type:String,required:true,maxlength:600},phoneKey:String,emailKey:String,
    purchaseFence:{type:Number,min:1,validate:Number.isSafeInteger},
    archivedAt:Date,archivedBy:actor,createdBy:{...actor,required:true,immutable:true},updatedBy:{...actor,required:true}});
  s.path('tenantId').immutable(true);
  s.path('version').validate(Number.isSafeInteger);
  s.pre('validate',function(){
    try {
      const row=this.toObject() as Record<string,unknown>;
      const keys=canonicalSupplier(row);
      if(row.active && row.archivedAt || !!row.archivedAt!==!!row.archivedBy
        || (['phoneKey','nameKey','emailKey'] as const).some(k=>row[k]!==keys[k])) this.invalidate('nameKey','Invalid supplier metadata');
    } catch { this.invalidate('name','Invalid supplier'); }
  });
}
