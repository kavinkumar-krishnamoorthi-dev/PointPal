'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const {harness,minimal,key}=require('./helpers.cjs');
const {syntheticGstin}=require('../../../test-support/gstin.cjs');
test('bounded, deterministic paging and encrypted tenant, filter and purpose binding',async t=>{
  const h=await harness(t),a=await h.account(true),b=await h.account();
  const list=(q,actor=a)=>h.getCustomer(actor).query(q);
  const search=q=>h.post(a,'/search',q);
  const ids=[];
  for(let i=0;i<4;i++) {
    const k=key(),body=minimal('Same sample');
    const proof=(await h.review(a,'create',body,k)).body.confirmation;
    ids.push((await h.write(a,'',body,k,proof).expect(201)).body.resultId);
  }
  const tax=syntheticGstin('33');
  const registered={name:'Other',registrationType:'regular',gstin:tax,stateCode:'33',phone:'98765 43210'};
  const extra=(await h.write(a,'',registered).expect(201)).body.resultId;
  const q={limit:2,registrationType:'unregistered'};
  const first=(await list(q).expect(200)).body;
  const cursor=first.nextCursor;
  assert(cursor && !Buffer.from(cursor,'base64url').includes('same sample'));
  const next=(await list({...q,cursor}).expect(200)).body;
  assert.deepEqual([...first.items,...next.items].map(x=>x.id),ids);
  assert(!next.nextCursor);
  await list({...q,cursor},b).expect(400);
  for(const change of [{limit:1},{sort:'nameDesc'},{status:'archived'},{cursor:cursor+'x'}])
    await list({...q,cursor,...change}).expect(400);
  for(const query of [{creditDays:1},{limit:0},{status:'all'},{sort:'idAsc'},{limit:101}])await list(query).expect(400);
  const prefix={mode:'name',term:'SaMe',sort:'nameDesc',limit:2};
  const page=(await search(prefix).expect(200)).body;
  const last=(await search({...prefix,cursor:page.nextCursor}).expect(200)).body;
  assert.deepEqual([...page.items,...last.items].map(x=>x.id),ids.slice().reverse());
  await search({...prefix,term:'Different',cursor:page.nextCursor}).expect(400);
  for(const query of [{mode:'gstin',term:tax},{mode:'phone',term:'+919876543210'}]) {
    const result=(await search(query).expect(200)).body;
    assert.deepEqual(result.items.map(x=>x.id),[extra]);
    assert(!JSON.stringify(result).includes(tax));
  }
  assert.deepEqual((await search({mode:'name',term:'.*'}).expect(200)).body.items,[]);
  const activity=(id,c)=>h.getCustomer(a,'/'+id+'/activity').query({limit:1,...(c?{cursor:c}:{})});
  const history=(await activity(ids[1]).expect(200)).body;
  assert(history.nextCursor);
  const older=(await activity(ids[1],history.nextCursor).expect(200)).body;
  assert.notEqual(history.items[0].action,older.items[0].action);
  await activity(ids[0],history.nextCursor).expect(400);
  await activity(ids[0],cursor).expect(400);
});
