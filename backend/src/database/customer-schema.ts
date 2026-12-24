import { Schema } from 'mongoose';
import { isDeepStrictEqual } from 'node:util';
import { derived, fields, Profile, profile } from '../modules/customers/customer.dto';

export const customerEvents:Record<string,readonly string[]>={
  'customer.create':[...fields,'active'], 'customer.update':fields,
  'customer.archive':['active'], 'customer.restore':['active'], 'customer.duplicateOverride':['duplicateOverride'],
};
export const customerIndexes=[
  ['customers','cm007_browse',{tenantId:1,active:1,nameKey:1,_id:1}],
  ['customers','cm007_registration',{tenantId:1,active:1,registrationType:1,nameKey:1,_id:1}],
  ['customers','cm007_phone',{tenantId:1,active:1,phoneKey:1,_id:1}],
  ['customers','cm007_gstin',{tenantId:1,active:1,gstin:1,_id:1}],
  ['customers','cm007_email',{tenantId:1,active:1,emailKey:1,_id:1}],
  ['auditLogs','cm007_activity',{tenantId:1,domain:1,targetType:1,targetId:1,occurredAt:-1,_id:-1}],
] as const;

export function canonicalProfile(row:Record<string,unknown>) {
  const p=profile(row,false,true) as Profile;
  if(fields.some(k=>!isDeepStrictEqual(row[k],p[k]))) throw new Error('Noncanonical customer');
  return derived(p);
}
export function extendCustomerSchema(s:Schema) {
  const actor={type:Schema.Types.ObjectId};
  s.add({nameKey:{type:String,required:true,maxlength:600},phoneKey:String,emailKey:String,
    preferredPriceTier:{type:String,enum:['retail','wholesale']},customerKind:{type:String,enum:['individual','business']},
    archivedAt:Date,archivedBy:actor,createdBy:{...actor,immutable:true},updatedBy:actor});
  s.path('tenantId').immutable(true);
  s.path('version').validate(Number.isSafeInteger);
  s.pre('validate',function(){
    try {
      const row=this.toObject() as Record<string,unknown>;
      const keys=canonicalProfile(row);
      if(row.active && (row.archivedAt || row.archivedBy) || !!row.archivedAt!==!!row.archivedBy
        || ['archivedAt','archivedBy','createdBy','updatedBy','phoneKey','emailKey'].some(k=>row[k]===null)
        || (['phoneKey','nameKey','emailKey'] as const).some(k=>row[k]!==keys[k])) this.invalidate('nameKey','Invalid customer metadata');
    } catch { this.invalidate('name','Invalid customer'); }
  });
}
