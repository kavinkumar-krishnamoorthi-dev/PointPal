'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {harness,apply,minimal,key,base}=require('./helpers.cjs');
const {mutable}=require('../016/helpers.cjs');
const {syntheticGstin}=require('../../../test-support/gstin.cjs');
const {CustomersController}=require('../../dist/modules/customers/customers.controller');
const {PROTECTED_POLICY,Permission}=require('../../dist/common/authorization-policy');

test('each endpoint requires its exact business grant set',()=>{
  const r=Permission.CustomersRead,w=Permission.CustomersWrite;
  for(const [method,required] of Object.entries({list:[r],detail:[r],activity:[r],search:[r],review:[r,w],
    receipt:[r,w],create:[w],update:[w],archive:[w],restore:[w]})) {
    const policy=Reflect.getMetadata(PROTECTED_POLICY,CustomersController.prototype[method]);
    assert.deepEqual(policy,{scope:'business',required});
  }
});

test('a lost success after commit reconciles without leaking the receipt or repeating the write',async t=>{
  const h=await harness(t),a=await h.account(),b=await h.account();
  const {CustomerCommandService}=require('../../dist/modules/customers/customer-command.service');
  const svc=h.app.get(CustomerCommandService);
  const run=svc.execute;
  const k=key(),input=minimal('Uncertain reply');
  const lookup=owner=>h.getCustomer(owner,'/receipt').set('Customer-Receipt-Key',k);
  await lookup(a).expect(404);
  svc.execute=async function(...args) {
    await run.apply(this,args);
    throw new Error('Synthetic response failure after acknowledged commit');
  };
  try {
    const r=await h.write(a,'',input,k).expect(500);
    assert(!JSON.stringify(r.body).includes(input.name));
    assert(!JSON.stringify(r.body).includes(k));
  } finally {svc.execute=run;}
  await lookup(b).expect(404);
  const receipt=(await lookup(a).expect(200)).body;
  assert.equal(receipt.version,1);
  assert.equal(receipt.changed,true);
  await h.write(a,'/'+receipt.resultId,{version:1,name:'Later change'}).expect(200);
  assert.deepEqual((await h.write(a,'',input,k).expect(201)).body,receipt);
  assert.deepEqual((await lookup(a).expect(200)).body,receipt);
  assert.equal(await h.db.collection('customers').countDocuments(),1);
  assert.equal(await h.db.collection('auditLogs').countDocuments({action:'customer.create'}),1);
  assert.equal(await h.db.collection('idempotencyKeys').countDocuments({operation:'customers.v1',key:k}),1);
  assert(!JSON.stringify(h.logs).includes(k));
});

test('legacy composition, duplicate overflow and read-only lifecycle survive upgrade',async t=>{
  const h=await harness(t,false),a=await h.account();
  const input={...minimal('Shared'),registrationType:'regular',stateCode:'33',gstin:syntheticGstin('33')};
  const rows=Array.from({length:13},(_,i)=>({...mutable(),tenantId:a.tenant._id,...input,
    registrationType:'composition',active:i%2===0}));
  await h.db.collection('customers').insertMany(rows);
  await apply(h.client);
  const r=(await h.review(a,'create',input,key()).expect(200)).body;
  assert.equal(r.level,'strong');
  assert.equal(r.more,true);
  assert.deepEqual(r.matches.map(m=>m.id),rows.slice(0,10).map(row=>String(row._id)));
  assert.equal((await h.getCustomer(a).query({registrationType:'composition'}).expect(200)).body.items.length,7);
  const path='/'+rows[0]._id;
  await h.getCustomer(a,path).expect(200);
  await h.write(a,path,{version:1,registrationType:'regular'}).expect(422);
  await h.write(a,path+'/archive',{version:1}).expect(422);
  await h.write(a,'/'+rows[1]._id+'/restore',{version:1}).expect(422);
  assert.equal(await h.db.collection('auditLogs').countDocuments({domain:'customers'}),0);
});

test('body, media, literal route, read and write rate restrictions remain independent',async t=>{
  const h=await harness(t),a=await h.account(),b=await h.account();
  await h.getCustomer(a).send({}).expect(400);
  await h.getCustomer(a,'/bad-id').expect(400);
  await h.getCustomer(a,'?limit=1&limit=2').expect(400);
  await h.send(a,'post',base).type('text').send('invalid').expect(415);
  await h.send(a,'post',base).type('json').send('{').expect(400);
  await h.getCustomer(a,'/receipt').expect(400);
  h.config.rates.customerRead.limit=1;
  h.config.rates.customerWrite.limit=1;
  await h.getCustomer(b).expect(200);
  await h.getCustomer(b).expect(429);
  await h.review(b,'create',minimal('Probe'),key()).expect(200);
  await h.write(b,'',minimal('Probe')).expect(429);
  assert.equal(await h.db.collection('customers').countDocuments(),0);
});
