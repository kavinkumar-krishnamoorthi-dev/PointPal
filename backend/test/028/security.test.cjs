'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {harness,key,minimal}=require('./helpers.cjs');
const {RecoveryService}=require('../../dist/modules/auth/recovery.service');
const {DeliveryEncryption}=require('../../dist/modules/auth/security');
const {CustomerRepository}=require('../../dist/modules/customers/customer.repository');
const {CustomerCommandService}=require('../../dist/modules/customers/customer-command.service');
const {command}=require('../../dist/modules/customers/customer.dto');
const {confirmation}=require('../../dist/modules/customers/customer-security');

test('a paused guarded write cannot outlive logout, password reset, outlet disablement or membership removal',async t=>{
  const h=await harness(t);
  for(const event of ['logout','reset','outlet','membership']) {
    const a=await h.account();
    const authorize=h.sessions.authorizeWrite.bind(h.sessions);
    let enter,release;
    const wait=new Promise(resolve=>enter=resolve),resume=new Promise(resolve=>release=resolve);
    h.sessions.authorizeWrite=async(...args)=>{enter();await resume;return authorize(...args)};
    const request=h.write(a,'',minimal('Blocked')).then(r=>r.status);
    await Promise.race([wait,request.then(()=>assert.fail('Command did not reach authorization'))]);
    h.sessions.authorizeWrite=authorize;
    try{
      if(event==='logout')await h.sessions.logout(a.login.token,randomUUID());
      if(event==='reset') {
        const service=h.app.get(RecoveryService);
        await service.requestReset(a.input.email,randomUUID());
        const job=await h.db.collection('outbox').findOne({aggregateId:a.user._id,eventType:'auth.reset',status:'pending'});
        const raw=h.app.get(DeliveryEncryption).decrypt(job.deliverySecret,String(job._id));
        await service.reset(raw,key(),randomUUID());
      }
      if(event==='membership')await h.db.collection('memberships').updateOne({tenantId:a.tenant._id},{$set:{status:'disabled'}});
      if(event==='outlet')await h.db.collection('outlets').updateOne({tenantId:a.tenant._id},{$set:{active:false}});
    }finally{release();}
    assert.equal(await request,401);
    await h.getCustomer(a).expect(401);
    assert.equal(await h.db.collection('customers').countDocuments({tenantId:a.tenant._id}),0);
  }
});
test('Settings tier changes update inherited values only, no command side effects on other masters',async t=>{
  const h=await harness(t),a=await h.account();
  await h.write(a,'',minimal('Inherit')).expect(201);
  await h.write(a,'',{...minimal('Explicit'),preferredPriceTier:'retail'}).expect(201);
  const prior=await h.db.collection('customers').find().toArray();
  const {version}=(await h.get(a)).body;
  await h.change(a,{version,section:'financial',changes:{defaultPriceTier:'wholesale'}}).expect(200);
  const items=(await h.getCustomer(a).expect(200)).body.items;
  assert.deepEqual(items.map(r=>r.effectivePriceTier),['retail','wholesale']);
  assert.deepEqual(prior,await h.db.collection('customers').find().toArray());
  const keys=h.config.customers;
  h.config.customers=undefined;
  await h.getCustomer(a).expect(503);
  await h.get(a).expect(200);
  h.config.customers=keys;
  await h.getCustomer(a).expect(200);
  const actor={...a.actor};
  await assert.rejects(h.app.get(CustomerRepository).run(actor,'read',()=>assert.fail('unbranded context')));
});
test('expired proof rejected before commit, identical confirmed intent replays with retained receipt key',async t=>{
  const h=await harness(t),a=await h.account(),input=minimal('Duplicate'),k=key();
  await h.write(a,'',input).expect(201);
  const repo=h.app.get(CustomerRepository);
  const service=h.app.get(CustomerCommandService);
  const prepared=await repo.run(a.actor,'both',s=>service.prepare(s,command('create',input),k));
  const expired=confirmation(h.config.customers.review,prepared.binding,Date.now()-10);
  await h.write(a,'',input,k,expired).expect(409);
  const review=(await h.review(a,'create',input,k).expect(200)).body;
  const r=(await h.write(a,'',input,k,review.confirmation).expect(201)).body;
  const {receipts}=h.config.customers;
  receipts.active='next';
  receipts.keys.set('next',require('node:crypto').randomBytes(32));
  h.config.customers.review=require('node:crypto').randomBytes(32);
  assert.deepEqual((await h.write(a,'',input,k,review.confirmation).expect(201)).body,r);
  receipts.keys.delete('test');
  await h.write(a,'',input,k,review.confirmation).expect(503);
  assert.equal(await h.db.collection('customers').countDocuments(),2);
});
