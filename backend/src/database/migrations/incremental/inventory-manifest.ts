import { createHash } from 'node:crypto';
import { ensure } from '../../atlas/guards';
import { inventoryValidators } from './inventory-validators';
import { checksum as previous, productManifest } from './product-manifest';
import { successor } from './successor';

export const migrationId='009-inventory-expand';
const indexes=[
  ['stockMovements','im009_history',{tenantId:1,outletId:1,businessDate:1,_id:1}],
  ['stockMovements','im009_kind',{tenantId:1,outletId:1,kind:1,businessDate:1,_id:1}],
] as const;
export const operations=[
  {kind:'data' as const,label:'verify.stockEmpty'},
  ...indexes.map(([collection,name,key])=>({kind:'index' as const,label:name,collection,index:{name,key}})),
  ...Object.entries(inventoryValidators).map(([collection,validator])=>({kind:'validator' as const,collection,
    label:'collMod.'+collection,options:{validator,validationLevel:'strict',validationAction:'error'}})),
];
// Atlas Sandbox runs this exact 008. Never regenerate it from a changed schema.
ensure(previous==='775626ea45f5abbce2c0a47a494a384eb7b7f490c206c692cc181a4f7d3024cf','008-checksum');
export const checksum=createHash('sha256').update(JSON.stringify({previous,migrationId,costing:'im.v1',operations})).digest('hex');
export const inventoryManifest=successor({migrationId,checksum,sequence:productManifest.sequence,base:productManifest.specs,operations});
