'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {mongo}=require('mongoose');
const {fresh,businesses,invoke,mutable,fingerprint,ledger,rate}=require('../016/helpers.cjs');
const {apply,minimal}=require('./helpers.cjs');

test('restore synthetic BSON data into a clean verified 006 schema and expand only the copy',async t=>{
  const source=await fresh(t),copy=await fresh(t);
  assert.notEqual(source.db.databaseName,copy.db.databaseName);
  const [buyer]=await businesses(source.db);
  await source.db.collection('taxRates').insertOne(rate(buyer.tenantId));
  await source.db.collection('customers').insertOne({...mutable(),...minimal('Sample'),tenantId:buyer.tenantId,active:true});
  for(const x of [source,copy])await invoke(x.client);
  const names=(await source.db.listCollections().toArray()).map(entry=>entry.name).filter(n=>n!==ledger);
  const initial=await fingerprint(source.db,names);
  for(const name of names) {
    const rows=await source.db.collection(name).find({},{raw:true}).toArray();
    assert.equal(await copy.db.collection(name).countDocuments(),0);
    if(rows.length) await copy.db.collection(name).insertMany(rows.map(b=>mongo.BSON.deserialize(b,{promoteValues:false})));
  }
  assert.equal(await fingerprint(copy.db,names),initial);
  assert.equal((await invoke(copy.client,'verify')).inventory.applied,6);
  const before=await copy.db.collection('customers').findOne({});
  const result=await apply(copy.client);
  assert.equal(result.inventory.applied,7);
  assert.equal(await fingerprint(source.db,names),initial);
  assert.deepEqual(await copy.db.collection('customers').findOne({}),{...before,nameKey:'sample'});
  const same=names.filter(n=>!['customers','auditLogs','idempotencyKeys'].includes(n));
  assert.equal(await fingerprint(copy.db,same),await fingerprint(source.db,same));
});
