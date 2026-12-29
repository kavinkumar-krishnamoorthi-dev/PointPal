import { createHash } from 'node:crypto';
import { ensure } from '../../atlas/guards';
import { checksum as previous, inventoryManifest } from './inventory-manifest';
import { purchaseValidators } from './purchase-validators';
import { successor } from './successor';

export const migrationId='010-purchases-expand';
const place={tenantId:1,outletId:1};
const indexes=[
  ['suppliers','pu010_browse',{tenantId:1,active:1,nameKey:1,_id:1}],
  ['suppliers','pu010_registration',{tenantId:1,active:1,registrationType:1,nameKey:1,_id:1}],
  ['suppliers','pu010_phone',{tenantId:1,active:1,phoneKey:1,_id:1}],
  ['suppliers','pu010_gstin',{tenantId:1,active:1,gstin:1,_id:1}],
  ['suppliers','pu010_email',{tenantId:1,active:1,emailKey:1,_id:1}],
  ['purchases','pu010_browse',{...place,businessDate:1,_id:1}],
  ['purchases','pu010_status',{...place,status:1,businessDate:1,_id:1}],
  ['purchases','pu010_supplier',{...place,supplierId:1,businessDate:1,_id:1}],
  ['purchases','pu010_number',{...place,billNumberNormalized:1,_id:1}],
  ['purchases','pu010_cancelled',{...place,supplierId:1,'cancellation.date':1,_id:1}],
  ['supplierPayments','pu010_supplier',{...place,supplierId:1,businessDate:1,_id:1}],
  ['documentBalances','pu010_open',{...place,sourceType:1,open:1,documentDate:1,sourceId:1}],
  ['documentBalances','pu010_party',{...place,sourceType:1,partyId:1,open:1,dueDate:1,outstandingMinor:1}],
] as const;
export const operations=[
  {kind:'data' as const,label:'verify.purchasesEmpty'},
  // Index names repeat across collections, so each label also names its collection.
  ...indexes.map(([collection,name,key])=>({kind:'index' as const,label:name+'.'+collection,collection,index:{name,key}})),
  ...Object.entries(purchaseValidators).map(([collection,validator])=>({kind:'validator' as const,collection,
    label:'collMod.'+collection,options:{validator,validationLevel:'strict',validationAction:'error'}})),
];
// Atlas Sandbox runs this exact 009. Never regenerate it from a changed schema.
ensure(previous==='9656b40e60f1d522458f40d376c0ef2b723a574c8cc7a1e5b54c7d87fdb5907d','009-checksum');
export const checksum=createHash('sha256').update(JSON.stringify({previous,migrationId,operations})).digest('hex');
export const purchaseManifest=successor({migrationId,checksum,sequence:inventoryManifest.sequence,base:inventoryManifest.specs,operations});
