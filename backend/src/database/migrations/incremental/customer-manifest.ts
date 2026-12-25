import { createHash } from 'node:crypto';
import { ensure } from '../../atlas/guards';
import { ids } from '../../atlas/plan';
import { customerIndexes } from '../../customer-schema';
import { customerValidators } from './customer-validators';
import { checksum as previous, expected, migrationId as from } from './manifest';
import { successor } from './successor';

export const migrationId='007-customer-management-expand';
export const operations=[
  {kind:'data' as const,label:'backfill.customerKeys'},
  ...customerIndexes.map(([collection,name,key])=>({kind:'index' as const,label:name,collection,index:{name,key}})),
  ...Object.entries(customerValidators).map(([collection,validator])=>({kind:'validator' as const,collection,
    label:'collMod.'+collection,options:{validator,validationLevel:'strict',validationAction:'error'}})),
];
export const labels=operations.map(op=>op.label);
export const checksum=createHash('sha256').update(JSON.stringify({previous,migrationId,normalization:'cm.v1',operations})).digest('hex');
ensure(previous==='415a475a82ef004b447ec2f488398080e5ceb4f79fab30b1738d4341d365cc59','006-checksum');
export const customerManifest=successor({migrationId,checksum,sequence:[...ids,from],base:expected(9),operations});
export const inspectCustomer=customerManifest.inspect;
