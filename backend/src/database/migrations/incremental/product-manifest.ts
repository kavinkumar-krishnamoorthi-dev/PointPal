import { createHash } from 'node:crypto';
import { ensure } from '../../atlas/guards';
import { productIndexes } from '../../product-schema';
import { checksum as previous, customerManifest } from './customer-manifest';
import { productValidators } from './product-validators';
import { successor } from './successor';

export const migrationId='008-product-management-expand';
export const operations=[
  {kind:'data' as const,label:'verify.productsEmpty'},
  ...productIndexes.map(([collection,name,key])=>({kind:'index' as const,label:name,collection,index:{name,key}})),
  ...Object.entries(productValidators).map(([collection,validator])=>({kind:'validator' as const,collection,
    label:'collMod.'+collection,options:{validator,validationLevel:'strict',validationAction:'error'}})),
];
// Atlas Sandbox runs this exact 007. Never regenerate it from a changed schema.
ensure(previous==='009793211944859fa3bf215a46d3fb2a8646f5fee83807838d4c5f70c8b9e918','007-checksum');
export const checksum=createHash('sha256').update(JSON.stringify({previous,migrationId,normalization:'pm.v1',operations})).digest('hex');
export const productManifest=successor({migrationId,checksum,sequence:customerManifest.sequence,base:customerManifest.specs,operations});
