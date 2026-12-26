'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {mongo}=require('mongoose');
const {fresh,invoke,fingerprint,ledger}=require('../016/helpers.cjs');
const {apply,harness,products,opening,increase,decrease}=require('./helpers.cjs');
// Copy rows as BSON into another verified schema. This is a data compatibility check, not a backup tool.
test('populated stock restores into a clean 009, passes full verification and accepts the next entry',async t=>{
  const h=await harness(t),a=await h.account(true),one=await h.stocked(a,'A','3','10',{priceMode:'inclusive',unit:'kilogram',lowStockThreshold:'2.5'});
  await h.save(a,increase(one,1,'3.001','11.000001')).expect(201);
  await h.save(a,decrease(one,2,'4',{reason:'other',note:'Sample'})).expect(201);
  await h.save(a,opening(await h.goods(a,'B',{priceMode:'inclusive'}),'0')).expect(201);
  const names=(await h.db.listCollections().toArray()).map(c=>c.name).filter(n=>n!==ledger),initial=await fingerprint(h.db,names);
  const copy=await fresh(t);
  await invoke(copy.client);
  await products.customers.apply(copy.client);
  await products.apply(copy.client);
  await apply(copy.client);
  for(const name of names) {
    const rows=await h.db.collection(name).find({},{raw:true}).toArray();
    assert.equal(await copy.db.collection(name).countDocuments(),0,name);
    if(rows.length) await copy.db.collection(name).insertMany(rows.map(b=>mongo.BSON.deserialize(b,{promoteValues:false})));
  }
  assert.equal(await fingerprint(copy.db,names),initial);
  assert((await apply(copy.client,'verify')).completed);
  const [balance]=await copy.db.collection('stockBalances').find({sequence:3}).toArray();
  assert.deepEqual([String(balance.quantity),String(balance.productId)],['2.001',one]);
  await copy.db.collection('stockMovements').deleteOne({sequence:2});
  await assert.rejects(apply(copy.client,'verify'),/stock-/);
});
