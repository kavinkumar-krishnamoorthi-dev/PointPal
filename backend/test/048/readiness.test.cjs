'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {harness,bill,line,minimal,key,indiaDay}=require('./helpers.cjs');
const {apply}=require('../047/helpers.cjs');
test('purchases need an exact 010 and their keys, and an upgraded 009 accepts bills',async t=>{
  const h=await harness(t,false),a=await h.account(),jar=await h.stocked(a,'JAR','2','5');
  const probe=async status=>{
    for(const req of [h.bills(a),h.bills(a,'/'+'0'.repeat(24)+'/review'),h.transactions(a,'0'.repeat(24)),h.billSave(a,'',bill('0'.repeat(24),[])),
      h.reverse(a,'0'.repeat(24),{version:1,date:indiaDay(),reason:'x'})]) {
      const res=await req;
      assert(status===503?res.status===503:[200,404].includes(res.status),String(res.status));
    }
    await h.stockGet(a).expect(200);
  };
  await probe(503);
  await apply(h.client);
  await probe(200);
  const farm=await h.plain(a);
  await h.posted(a,bill(farm,[line(jar,'2','7')],{receivedDate:indiaDay()}));
  assert.equal((await h.stock(a,jar)).averageCost,'6');
  await h.verify();
  h.config.purchases=undefined;
  await probe(503);
});
