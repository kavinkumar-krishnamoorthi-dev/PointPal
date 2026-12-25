'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {mongo,model,models}=require('mongoose');
const {fresh,invoke,businesses,oid,mutable,fingerprint,ledger}=require('../016/helpers.cjs');
const {apply,args,migrationId,minimal}=require('./helpers.cjs');
const {runIncremental}=require('../../dist/database/migrations/incremental/run');
const {checksum}=require('../../dist/database/migrations/incremental/customer-manifest');
const {readiness}=require('../../dist/database/migrations/incremental/schema-version');
const {schemas}=require('../../dist/database/schemas');
const env={NODE_ENV:'test'};
const proof={approvedChecksum:checksum,writersStopped:true,restoreVerified:true};
async function fixture(t) {
  const h=await fresh(t);
  const [one,two]=await businesses(h.db);
  await invoke(h.client);
  return {...h,one,two};
}
const current=async db=>db.collection(ledger).findOne({_id:migrationId});
const fail=()=>{throw new Error('Interrupted')};
const until=(phase,n)=>async(p,i)=>{if(p===phase&&i===n) fail()};
test('wrong target, read-only planning, 006 pin, exact 007 terminal and drift',async t=>{
  const {db,client}=await fixture(t);
  const before=await fingerprint(db);
  assert.equal(await readiness(db),6);
  for(const mode of ['status','dry-run','preflight']) {
    const state=await apply(client,mode);
    assert.equal(state.pending.length,10);
  }
  await assert.rejects(apply(client,'verify'));
  for(const argv of [args('apply').slice(0,-1),['--atlas-sandbox',...args('apply').slice(1)],
    ['--local-028','status','--from=005','--to='+migrationId]])
    await assert.rejects(runIncremental(client,argv,env,proof));
  await assert.rejects(runIncremental(client,args('apply'),env,{...proof,writersStopped:false}));
  await assert.rejects(runIncremental(client,args('apply'),env,{...proof,approvedChecksum:'incorrect'}));
  await assert.rejects(runIncremental(client,args('apply'),{NODE_ENV:'development'},proof));
  const other=new mongo.MongoClient('mongodb://127.0.0.1:27017/pointpal_test_028_invalid',{directConnection:true,replicaSet:'rs0'});
  try {await assert.rejects(apply(other),/local-target/)} finally {await other.close();}
  assert.equal(await fingerprint(db),before);
  const result=await apply(client);
  assert.deepEqual(result.inventory,{application:28,ledger:1,automatic:29,secondary:65,indexes:94,validators:13,deferred:15,applied:7});
  assert.equal(result.recorded,10);
  assert.deepEqual(result.pending,[]);
  assert.equal(await readiness(db),7);
  const after=await fingerprint(db);
  for(const mode of ['status','verify','apply'])assert((await apply(client,mode)).completed);
  assert.equal(await fingerprint(db),after);
  await db.collection(ledger).insertOne({_id:'008-unapproved',appliedAt:new Date()});
  await assert.rejects(readiness(db));
});
test('resume each boundary including high-water, unrecorded DDL and lost acknowledgement',async t=>{
  const {db,client,one}=await fixture(t);
  const rows=Array.from({length:115},(_,i)=>({...mutable(),tenantId:one.tenantId,...minimal('Buyer '+i),
    active:i%2===0,phone:'98765 43210',email:'fixture@example.test'}));
  await db.collection('customers').insertMany(rows);
  const preserved=async()=>Promise.all(['auditLogs','idempotencyKeys'].map(name=>db.collection(name).find({},{raw:true}).sort({_id:1}).toArray()));
  const history=await preserved();
  const untouched=await fingerprint(db,['settings','outlets','users']);
  await assert.rejects(apply(client,'apply',until('batch',0)),/Interrupted/);
  assert.equal(await db.collection('customers').countDocuments({nameKey:{$exists:true}}),100);
  assert((await current(db)).highWater);
  await assert.rejects(readiness(db));
  await assert.rejects(apply(client));
  await assert.rejects(apply(client,'apply',undefined,require('node:crypto').randomUUID()));
  for(let i=0;i<10;i++) {
    const prior=await current(db);
    await assert.rejects(apply(client,'apply',until('installed',i),prior.runId),/Interrupted/);
    const failed=await current(db);
    assert.equal(failed.ordinal,i);
    assert.equal(failed.state,'failed');
    await assert.rejects(readiness(db));
  }
  await assert.rejects(apply(client,'apply',until('finalizing',10),(await current(db)).runId),/Interrupted/);
  const prior=await current(db);
  assert.equal(prior.history.length,10);
  await assert.rejects(apply(client,'apply',until('committed',10),prior.runId),/Interrupted/);
  assert((await apply(client,'verify')).completed);
  assert.deepEqual(await preserved(),history);
  assert.equal(await fingerprint(db,['settings','outlets','users']),untouched);
  const actual=await db.collection('customers').find().sort({_id:1}).toArray();
  assert.equal(actual.length,115);
  for(const [i,row] of actual.entries()) {
    const {nameKey,emailKey,phoneKey,...base}=row;
    assert.equal(phoneKey,'+919876543210');
    assert.equal(emailKey,base.email);
    assert.equal(nameKey,base.name.toLowerCase());
    assert.deepEqual(base,rows[i]);
  }
});
test('an active owner excludes a second runner and losing ownership stops work',async t=>{
  const {client,db}=await fixture(t);
  await assert.rejects(apply(client,'apply',async(p,i)=>{
    if(p==='before'&&i===1) {
      await assert.rejects(apply(client),/recovery-review-required/);
      await db.collection(ledger).updateOne({_id:migrationId},{$set:{runId:require('node:crypto').randomUUID()}});
    }
  }),/ownership-lost/);
  assert.equal((await current(db)).ordinal,1);
  assert.equal((await current(db)).state,'applying');
});
test('incompatible customer data and source drift block before additional operations',async t=>{
  const {client,db,one}=await fixture(t);
  const invalid={...mutable(),...minimal('Example'),active:true,tenantId:one.tenantId,nameKey:'unrelated'};
  await db.collection('customers').insertOne(invalid);
  await assert.rejects(apply(client));
  assert.equal(await current(db),null);
  await db.collection('customers').updateOne({_id:invalid._id},{$set:{nameKey:'example',archivedAt:new Date()}});
  await assert.rejects(apply(client,'preflight'),/customer-lifecycle/);
  assert.equal(await current(db),null);
  await db.collection('customers').updateOne({_id:invalid._id},{$unset:{archivedAt:''}});
  await assert.rejects(apply(client,'apply',until('recorded',0)),/Interrupted/);
  await db.collection('customers').updateOne({_id:invalid._id},{$set:{notes:'post-interruption change'}});
  await assert.rejects(apply(client,'apply',undefined,(await current(db)).runId),/data-changed/);
});
test('strict validators isolate settings, customer and legacy branches and reject drift with equal counts',async t=>{
  const {client,db,one}=await fixture(t);
  await apply(client);
  await checkValidators(client,db,one);
});

test('terminal 007 inventory and readiness recovery after an incomplete ledger entry',async t=>{
  const {client,db,account,getCustomer,get,write}=await require('./helpers.cjs').harness(t);
  const verified=await apply(client,'verify');
  assert.deepEqual(verified.inventory,{application:28,ledger:1,automatic:29,secondary:65,indexes:94,validators:13,deferred:15,applied:7});
  assert.deepEqual(verified.pending,[]);
  const owner=await account();
  const terminal=await current(db);
  const book=db.collection(ledger);
  await book.replaceOne({_id:migrationId},{_id:migrationId,state:'applying'});
  await assert.rejects(readiness(db));
  await getCustomer(owner).expect(503);
  await get(owner).expect(503);
  await write(owner,'',minimal('Blocked')).expect(503);
  assert.equal(await db.collection('customers').countDocuments(),0);
  await book.replaceOne({_id:migrationId},terminal);
  assert.equal(await readiness(db),7);
  await getCustomer(owner).expect(200);
  await get(owner).expect(200);
});

async function checkValidators(client,db,one){
  const row={...mutable(),tenantId:one.tenantId,...minimal('Valid'),nameKey:'valid',active:true};
  const modelType=models.TestCustomer028??model('TestCustomer028',schemas.customers);
  await new modelType(row).validate();
  await assert.rejects(new modelType({...row,nameKey:'wrong'}).validate());
  await db.collection('customers').insertOne(row);
  for(const delta of [{nameKey:null},{phone:'9876543210'},{registrationType:'regular'},{gstin:'invalid'},
    {archivedAt:new Date()},{active:true,archivedAt:new Date(),archivedBy:one.userId},{version:1.25},
    {creditDays:366},{tenantId:'forged'},{balance:0},{billingAddress:{country:'IN'}},{notes:'x'.repeat(2001)}])
    await assert.rejects(db.collection('customers').insertOne({...row,_id:oid(),...delta}),e=>e.code===121);
  const common={tenantId:one.tenantId,actorId:one.userId,createdAt:new Date()};
  const event={...common,occurredAt:new Date(),targetId:row._id,domain:'customers',targetType:'customer',
    action:'customer.update',changedFields:['name'],customerVersion:1,correlationId:'synthetic'};
  const receipt={...common,operation:'customers.v1',resultId:row._id,customerVersion:1,responseCode:201,changed:true,
    digestKeyId:'test',key:'a'.repeat(24),requestHash:'b'.repeat(64)};
  for(const delta of [{before:{}},{domain:'settings'},{customerVersion:0},{changedFields:['password']},{reason:'raw'},
    {domain:undefined,customerVersion:undefined,changedFields:undefined}])
    await assert.rejects(db.collection('auditLogs').insertOne({...event,...delta}),e=>e.code===121);
  for(const delta of [{operation:'settings.v1'},{changed:false},{settingsVersion:1},{customerVersion:3}])
    await assert.rejects(db.collection('idempotencyKeys').insertOne({...receipt,...delta}),e=>e.code===121);
  await db.collection('auditLogs').insertOne({...event,targetId:oid()});
  await assert.rejects(apply(client,'verify'),/customer-history-reference/);
  await db.command({collMod:'customers',validator:{ $and:[require('../../dist/database/migrations/incremental/customer-validators').customerValidators.customers,{active:true}]},validationLevel:'strict',validationAction:'error'});
  await assert.rejects(readiness(db),/drift/);
}
