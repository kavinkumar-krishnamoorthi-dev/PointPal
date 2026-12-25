'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {mongo}=require('mongoose');
const {fresh,invoke,fingerprint,ledger}=require('../016/helpers.cjs');
const {apply,customers,harness,gst}=require('./helpers.cjs');

// Copy rows as BSON into another verified schema. This is a data compatibility check, not a backup tool.
async function copyRows(source,target,names) {
  for(const name of names) {
    const rows=await source.collection(name).find({},{raw:true}).toArray();
    assert.equal(await target.collection(name).countDocuments(),0,name);
    if(rows.length) await target.collection(name).insertMany(rows.map(b=>mongo.BSON.deserialize(b,{promoteValues:false})));
  }
}
// Raw rows only. An upgrade is expected to change indexes and validators.
async function rows(db,names) {
  const result={};
  for(const name of names) result[name]=(await db.collection(name).find({},{raw:true}).sort({_id:1}).toArray()).map(b=>b.toString('hex'));
  return result;
}
const application=async db=>(await db.listCollections().toArray()).map(c=>c.name).filter(n=>n!==ledger);

test('a populated 007 copy upgrades to 008 without changing any business record',async t=>{
  const h=await harness(t,false),a=await h.account(true),b=await h.account();
  for(const owner of [a,b]) await h.send(owner,'post','/api/v1/customers').set('Idempotency-Key',customers.key())
    .send(customers.minimal('Buyer')).expect(201);
  await h.category(a);
  const names=await application(h.db),initial=await fingerprint(h.db,names);
  const copy=await fresh(t);
  await invoke(copy.client);
  await customers.apply(copy.client);
  await copyRows(h.db,copy.db,names);
  assert.equal(await fingerprint(copy.db,names),initial);
  assert((await customers.apply(copy.client,'verify')).completed);
  assert.equal((await apply(copy.client)).inventory.applied,8);
  assert.deepEqual(await rows(copy.db,names),await rows(h.db,names));
  assert.equal(await fingerprint(h.db,names),initial);
});
test('a populated 008 catalog restores into a clean 008 and passes full verification',async t=>{
  const h=await harness(t),a=await h.account(true),tax=await h.category(a);
  const path=await h.add(a,gst('A',{taxCategoryId:tax.id,barcode:'890',wholesalePrice:'0.000001',lowStockThreshold:'2.5'}));
  await h.write(a,path,{version:1,retailPrice:'9999999999.999999'}).expect(200);
  await h.write(a,path+'/archive',{version:2}).expect(200);
  const names=await application(h.db),initial=await fingerprint(h.db,names);
  const copy=await fresh(t);
  await invoke(copy.client);
  await customers.apply(copy.client);
  await apply(copy.client);
  await copyRows(h.db,copy.db,names);
  assert.equal(await fingerprint(copy.db,names),initial);
  assert((await apply(copy.client,'verify')).completed);
  const [row]=await copy.db.collection('products').find().toArray();
  assert.deepEqual([String(row.retailPrice),String(row.wholesalePrice),row.version,row.active],['9999999999.999999','0.000001',3,false]);
});
