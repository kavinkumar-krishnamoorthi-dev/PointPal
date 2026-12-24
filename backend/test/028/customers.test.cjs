'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {harness,base,minimal,key,apply}=require('./helpers.cjs');
const {syntheticGstin}=require('../../../test-support/gstin.cjs');
const {CustomerRepository}=require('../../dist/modules/customers/customer.repository');
const {CustomerCommandService}=require('../../dist/modules/customers/customer-command.service');
const {Transactions}=require('../../dist/database/database.module');
const {redact}=require('../../dist/common/http');
const {profile}=require('../017/helpers.cjs');
const address={country:'IN',line1:'Hidden address',city:'Example',stateCode:'33'};
const buyer={name:'  Example  ',email:'Named@Example.test',phone:'98765 43210',customerKind:'individual',
  registrationType:'regular',gstin:syntheticGstin('33'),stateCode:'33',billingAddress:address,
  shippingAddress:{...address,stateCode:'07',postalCode:'110001'},notes:'sensitive note',creditDays:0};
const clean=(value,extra=[])=>{
  const data=JSON.stringify(value);
  for(const marker of [buyer.gstin,buyer.phone,buyer.email.toLowerCase(),buyer.notes,address.line1,...extra])
    assert(!data.toLowerCase().includes(marker.toLowerCase()),'private data escaped');
};
const statuses=items=>items.map(r=>r.status).sort();
test('006 and 007 compatibility, verified tenant selection, identity and activity privacy',async t=>{
  const h=await harness(t,false),a=await h.account(true),b=await h.account(),pending=await h.account(false,false);
  const read=h.getCustomer;
  await h.get(a).expect(200);
  await read(a).expect(503);
  const before=await h.db.collection('settings').find().toArray();
  const result=await apply(h.client);
  assert.equal(result.completed,true);
  assert.deepEqual(await h.db.collection('settings').find().toArray(),before);
  const settings=(await h.get(a).expect(200)).body;
  await h.change(a,profile(settings.version,{legalName:'New seller'})).expect(200);
  await read(null).expect(401);
  await read(pending).expect(403);
  await read(a).set('Origin','https://foreign.example.test').expect(403);
  await read(a).set('X-Tenant-Id',String(a.tenant._id)).expect(400);
  await read(a).query({tenantId:String(a.tenant._id)}).expect(400);
  await h.write(a,'',{...buyer,active:true}).expect(400);
  await h.write(a,'',{...buyer,registrationType:'unregistered'}).expect(422);
  await h.write(a,'',{...buyer,notes:'a'.repeat(33000)}).expect(413);
  await h.post(a,'',buyer).expect(400);
  const k=key(),r=(await h.write(a,'',buyer,k).expect(201)).body;
  assert.equal(r.version,1);
  const path='/'+r.resultId, detail=(await read(a,path).expect(200).expect('Cache-Control','private, no-store')).body;
  assert.equal(detail.name,'Example');
  assert.equal(detail.email,'Named@example.test');
  assert.equal(detail.creditDays,0);
  assert.equal(detail.effectivePriceTier,'retail');
  assert.equal(detail.shippingAddress.stateCode,'07');
  for(const k of ['tenantId','outletId','nameKey','createdBy','balance','outstandingMinor'])assert(!(k in detail));
  await read(b,path).expect(404);
  await read(b,path+'/activity').expect(404);
  await h.write(b,path,{version:1,name:'Other'}).expect(404);
  for(const action of ['/archive','/restore'])await h.write(b,path+action,{version:1}).expect(404);
  assert.deepEqual((await read(b)).body.items,[]);
  assert.equal((await h.review(b,'create',buyer,key()).expect(200)).body.level,'none');
  await read(b,'/receipt').set('Customer-Receipt-Key',k).expect(404);
  assert.deepEqual((await read(a,'/receipt').set('Customer-Receipt-Key',k).expect(200)).body,r);
  await h.write(a,'',minimal('Other'),k).expect(409);
  const noop=(await h.write(a,path,{version:1,creditDays:0}).expect(200)).body;
  assert(!noop.changed && noop.version===1);
  await h.write(a,path,{version:1,registrationType:'unregistered'}).expect(422);
  await h.write(a,path,{version:1,registrationType:'unregistered',gstin:null,shippingAddress:null,preferredPriceTier:'wholesale'}).expect(200);
  const changed=(await read(a,path)).body;
  assert(!changed.shippingAddress && !changed.gstin && changed.version===2);
  assert.equal(changed.effectivePriceTier,'wholesale');
  assert.deepEqual((await h.write(a,'',buyer,k).expect(201)).body,r);
  const logs=(await read(a,path+'/activity').expect(200)).body.items;
  assert.deepEqual(logs.map(e=>e.action),['customer.update','customer.create']);
  const events=await h.db.collection('auditLogs').find({domain:'customers'}).toArray();
  const receipts=await h.db.collection('idempotencyKeys').find({operation:'customers.v1'}).toArray();
  clean([logs,events,receipts,(await read(a)).body,h.logs],['Named@example.test']);
  assert.equal((await h.audit(a).expect(200)).body.items.length,1);
  const repo=h.app.get(CustomerRepository),tx=h.app.get(Transactions);
  const select=()=>tx.run(session=>repo.activeBuyer(a.actor,r.resultId,session));
  const snapshot=await select();
  assert.equal(snapshot.version,2);
  await h.write(a,path+'/archive',{version:2}).expect(200);
  await assert.rejects(select);
  await h.write(a,path,{version:3,name:'Other'}).expect(409);
  assert.equal((await read(a)).body.items.length,0);
  assert.equal((await read(a).query({status:'archived'})).body.items.length,1);
  const lifecycle=await Promise.all([0,1].map(()=>h.write(a,path+'/restore',{version:3})));
  assert.deepEqual(statuses(lifecycle),[200,409]);
  assert.equal((await select()).version,4);
  assert.equal(snapshot.version,2);
  assert.equal((await read(a,path).expect(200)).body.archivedAt,undefined);
  for(const c of ['invoices','payments','documentBalances','stockMovements','counters'])
    assert.equal(await h.db.collection(c).countDocuments(),0);
  await h.send(a,'delete',base+path).expect(404);
  await read(a,path+'/transactions').expect(404);
  await h.db.collection('memberships').updateOne({tenantId:a.tenant._id},{$set:{status:'disabled'}});
  await read(a).expect(401);
  await h.write(a,'',minimal('Fail')).expect(401);
  await read(b).expect(200);
});
test('strong, ordinary and stale duplicate review across both states, actors and keys',async t=>{
  const h=await harness(t),a=await h.account(),b=await h.account(true);
  const first=(await h.write(a,'',buyer).expect(201)).body;
  const path='/'+first.resultId;
  for(const [field,value] of [['email','Named@EXAMPLE.test'],['phone','+919876543210'],['name','EXAMPLE']]) {
    const review=await h.review(a,'create',{...minimal('Different'),[field]:value},key()).expect(200);
    assert.equal(review.body.level,'warning');
    assert.deepEqual(review.body.matches[0].fields,[field]);
    clean(review.body);
  }
  const k=key(),review=async()=> (await h.review(a,'create',buyer,k).expect(200)).body;
  const initial=await review();
  assert.equal(initial.level,'strong');
  assert.deepEqual(initial.matches[0].fields,['gstin','phone','email','name']);
  clean(initial);
  for(const req of [h.write(a,'',buyer,k),h.write(a,'',{...buyer,creditDays:1},k,initial.confirmation),
    h.write(a,'',buyer,key(),initial.confirmation),h.write(b,'',buyer,k,initial.confirmation),
    h.write(a,'',buyer,k,'A'.repeat(54))]) {
    const error=await req.expect(409);
    assert.equal(error.body.code,'DUPLICATE_REVIEW_REQUIRED');
    clean(error.body);
  }
  await h.write(a,path+'/archive',{version:1}).expect(200);
  await h.write(a,'',buyer,k,initial.confirmation).expect(409);
  const proof=(await review()).confirmation;
  const created=(await h.write(a,'',buyer,k,proof).expect(201)).body;
  assert.deepEqual((await h.write(a,'',buyer,k,proof).expect(201)).body,created);
  const rk=key(),input={version:2};
  await h.write(a,path+'/restore',input,rk).expect(409);
  const restore=await h.review(a,'restore',input,rk,first.resultId).expect(200);
  await h.write(a,path+'/restore',input,rk,restore.body.confirmation).expect(200);
  const events=await h.db.collection('auditLogs').find({action:'customer.duplicateOverride'}).toArray();
  assert.equal(events.length,2);
  clean([events,h.logs],[proof]);
  assert.equal((await h.write(a,'/'+created.resultId,{version:1,notes:null}).expect(200)).body.version,2);
  assert.equal((await h.review(a,'update',{version:2,name:'Other'},key(),created.resultId).expect(200)).body.level,'strong');
});
test('tenant fence serializes same intent, independent duplicates and edits',async t=>{
  const h=await harness(t),a=await h.account(),k=key();
  const pair=await Promise.all([0,1].map(()=>h.write(a,'',buyer,k)));
  assert.deepEqual(statuses(pair),[201,201]);
  assert.deepEqual(pair[0].body,pair[1].body);
  const dup=await Promise.all([0,1].map(()=>h.write(a,'',minimal('Twin'))));
  assert.deepEqual(statuses(dup),[201,409]);
  const path='/'+pair[0].body.resultId;
  const edits=await Promise.all([1,2].map(creditDays=>h.write(a,path,{version:1,creditDays})));
  assert.deepEqual(statuses(edits),[200,409]);
  const race=await Promise.all([h.write(a,path,{version:2,name:'next'}),h.write(a,path+'/archive',{version:2})]);
  assert.deepEqual(statuses(race),[200,409]);
  assert.equal(await h.db.collection('customers').countDocuments(),2);
  assert.equal(await h.db.collection('auditLogs').countDocuments({domain:'customers'}),4);
});
test('receipt and audit failures abort the entire customer transaction',async t=>{
  const h=await harness(t),a=await h.account();
  for(const [collection,op] of [['auditLogs','insertMany'],['idempotencyKeys','insertOne']]) {
    const db=h.connection.db,original=db.collection;
    db.collection=function(name,...args) {
      const result=original.call(this,name,...args);
      if(name===collection) result[op]=async()=>{throw new Error('synthetic abort')};
      return result;
    };
    try { await h.write(a,'',buyer).expect(500); } finally {db.collection=original;}
    assert.equal(await h.db.collection('customers').countDocuments(),0);
    assert.equal(await h.db.collection('auditLogs').countDocuments({domain:'customers'}),0);
    assert.equal(await h.db.collection('idempotencyKeys').countDocuments({operation:'customers.v1'}),0);
  }
  clean(h.logs);
  assert.deepEqual(Object.values(redact({confirmation:'x',email:'x',phone:'x',billingAddress:'x',notes:'x',cursor:'x'})),Array(6).fill('[redacted]'));
});
