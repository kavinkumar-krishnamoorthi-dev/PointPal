'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {mongo,model,models}=require('mongoose');
const {fresh,invoke,businesses,oid,mutable,fingerprint,ledger}=require('../016/helpers.cjs');
const {apply,args,proof,migrationId,customers,harness,item}=require('./helpers.cjs');
const {runIncremental}=require('../../dist/database/migrations/incremental/run');
const {readiness}=require('../../dist/database/migrations/incremental/schema-version');
const {schemas}=require('../../dist/database/schemas');
const env={NODE_ENV:'test'};
const terminal={application:28,ledger:1,automatic:29,secondary:71,indexes:100,validators:14,deferred:14,applied:8};
const money=v=>mongo.Decimal128.fromString(v);
const current=db=>db.collection(ledger).findOne({_id:migrationId});
const until=(phase,n)=>async(p,i)=>{if(p===phase&&i===n) throw new Error('Interrupted')};
async function fixture(t,seven=true) {
  const h=await fresh(t);
  const [one,two]=await businesses(h.db);
  await invoke(h.client);
  if(seven) await customers.apply(h.client);
  return {...h,one,two};
}
const row=(owner,extra={})=>({...mutable(),tenantId:owner.tenantId,sku:'Tea-1',skuNormalized:'TEA-1',name:'Tea',nameKey:'tea',
  type:'goods',unit:'pack',retailPrice:money('180.5'),active:true,createdBy:owner.userId,updatedBy:owner.userId,...extra});

test('planning is read-only and only an exact local 007 reaches the exact 008 terminal',async t=>{
  const {db,client}=await fixture(t);
  const before=await fingerprint(db);
  assert.equal(await readiness(db),7);
  for(const mode of ['status','dry-run','preflight']) assert.equal((await apply(client,mode)).pending.length,10);
  await assert.rejects(apply(client,'verify'),/incomplete/);
  for(const argv of [args('apply').slice(0,-1),['--atlas-sandbox',...args('apply').slice(1)],['--local-028',...args('apply').slice(1)],
    ['--local-034','status','--from=006','--to='+migrationId]]) await assert.rejects(runIncremental(client,argv,env,proof));
  for(const change of [{writersStopped:false},{approvedChecksum:'incorrect'},{restoreVerified:false}])
    await assert.rejects(runIncremental(client,args('apply'),env,{...proof,...change}),/apply-prerequisites/);
  await assert.rejects(runIncremental(client,args('apply'),{NODE_ENV:'development'},proof));
  assert.equal(await fingerprint(db),before);
  const result=await apply(client);
  assert.deepEqual(result.inventory,terminal);
  assert.deepEqual(result.pending,[]);
  assert.equal(await readiness(db),8);
  const after=await fingerprint(db);
  for(const mode of ['status','verify','apply']) assert((await apply(client,mode)).completed);
  assert.equal(await fingerprint(db),after);
  await assert.rejects(customers.apply(client,'verify'));
  await db.collection(ledger).insertOne({_id:'009-unapproved',appliedAt:new Date()});
  await assert.rejects(readiness(db));
});
test('006 is refused as a predecessor',async t=>{
  const {client,db}=await fixture(t,false);
  const before=await fingerprint(db);
  await assert.rejects(apply(client));
  assert.equal(await fingerprint(db),before);
});
test('any existing product or early product history blocks before a control is claimed',async t=>{
  const {client,db,one}=await fixture(t);
  const product=row(one);
  await db.collection('products').insertOne(product);
  for(const mode of ['preflight','apply']) await assert.rejects(apply(client,mode),/products-not-empty 1/);
  assert.equal(await current(db),null);
  await db.collection('products').deleteOne({_id:product._id});
  await assert.rejects(apply(client,'apply',until('recorded',2)),/Interrupted/);
  await db.collection('products').insertOne(product);
  await assert.rejects(apply(client,'apply',undefined,(await current(db)).runId),/products-not-empty/);
});
test('resume from every boundary keeps other data and history unchanged',async t=>{
  const {client,db}=await fixture(t);
  const kept=async()=>Promise.all(['settings','users','customers','auditLogs','idempotencyKeys','taxRates'].map(n=>
    db.collection(n).find().sort({_id:1}).toArray()));
  const before=await kept();
  await assert.rejects(apply(client,'apply',until('installed',0)),/Interrupted/);
  await assert.rejects(readiness(db));
  await assert.rejects(apply(client),/recovery-review-required/);
  await assert.rejects(apply(client,'apply',undefined,randomUUID()),/recovery-review-required/);
  for(let i=1;i<10;i++) {
    await assert.rejects(apply(client,'apply',until('installed',i),(await current(db)).runId),/Interrupted/);
    const failed=await current(db);
    assert.equal(failed.ordinal,i);
    assert.equal(failed.state,'failed');
    await assert.rejects(readiness(db));
  }
  await assert.rejects(apply(client,'apply',until('committed',10),(await current(db)).runId),/Interrupted/);
  assert.deepEqual((await apply(client,'verify')).inventory,terminal);
  assert.deepEqual(await kept(),before);
});
test('a second runner is excluded and lost ownership stops the first',async t=>{
  const {client,db}=await fixture(t);
  await assert.rejects(apply(client,'apply',async(p,i)=>{
    if(p!=='before'||i!==1) return;
    await assert.rejects(apply(client),/recovery-review-required/);
    await db.collection(ledger).updateOne({_id:migrationId},{$set:{runId:randomUUID()}});
  }),/ownership-lost/);
  assert.equal((await current(db)).ordinal,1);
});
test('strict validators keep products, events and receipts apart and drift is refused',async t=>{
  const {client,db,one,two}=await fixture(t);
  await apply(client);
  const products=db.collection('products'), valid=row(one);
  const Model=models.TestProduct034??model('TestProduct034',schemas.products);
  await new Model(valid).validate();
  for(const change of [{nameKey:'other'},{unit:'hour'},{retailPrice:money('1.1234567')},{skuNormalized:'TEA'}])
    await assert.rejects(new Model({...valid,...change}).validate());
  await products.insertOne(valid);
  const refused=(c,doc)=>assert.rejects(db.collection(c).insertOne(doc),e=>e.code===121);
  const next=extra=>row(one,{sku:'B',skuNormalized:'B',...extra});
  for(const extra of [{retailPrice:money('-1')},{retailPrice:money('NaN')},{retailPrice:money('1.50')},{retailPrice:money('1.1234567')},
    {retailPrice:180},{retailPrice:money('10000000000')},{lowStockThreshold:money('1.0001')},{skuNormalized:'b'},{nameKey:undefined},
    {type:'service',unit:'hour',lowStockThreshold:money('1')},{unit:'carton'},{hsnSac:'9983'},{hsnSac:'123'},
    {taxCategoryId:null},{category:'Tea'},{barcode:'has space'},{priceMode:'auto'},{active:true,archivedAt:new Date(),archivedBy:one.userId},
    {archivedAt:new Date()},{quantity:money('1')},{version:1.5},{createdBy:undefined}]) await refused('products',next(extra));
  await products.insertOne(next({type:'service',unit:'hour',hsnSac:'998311'}));
  await assert.rejects(products.insertOne(row(one)),e=>e.code===11000);
  await products.insertOne(row(two));
  const common={tenantId:one.tenantId,actorId:one.userId,createdAt:new Date()};
  const event={...common,occurredAt:new Date(),targetId:valid._id,domain:'products',targetType:'product',action:'product.update',
    changedFields:['name'],productVersion:2,correlationId:'synthetic'};
  for(const change of [{domain:'customers'},{targetType:'customer'},{productVersion:0},{changedFields:['cost']},{reason:'raw'},{after:{}},
    {action:'product.create'},{action:'product.archive',changedFields:['active'],importId:oid()},{customerVersion:1},
    {domain:undefined,productVersion:undefined,changedFields:undefined}]) await refused('auditLogs',{...event,...change});
  await db.collection('auditLogs').insertOne({...event,importId:oid()});
  const receipt={...common,resultId:valid._id,key:'a'.repeat(24),requestHash:'b'.repeat(64),digestKeyId:'test'};
  const imported={...receipt,operation:'products.import.v1',responseCode:201,created:1,updated:2,unchanged:0};
  for(const doc of [{...receipt,operation:'products.v1',responseCode:201,changed:true,productVersion:2},
    {...receipt,operation:'products.v1',responseCode:200,changed:true,customerVersion:1},{...imported,created:0,updated:0},
    {...imported,created:400,updated:101},{...imported,changed:true},{...receipt,operation:'customers.v1',responseCode:200,changed:true,productVersion:1}])
    await refused('idempotencyKeys',doc);
  await db.collection('idempotencyKeys').insertMany([imported,{...receipt,operation:'products.v1',responseCode:201,changed:true,productVersion:1}]);
  assert((await apply(client,'verify')).completed);
  await db.collection('auditLogs').insertOne({...event,_id:oid(),targetId:oid()});
  await assert.rejects(apply(client,'verify'),/product-history-reference/);
  await db.collection('auditLogs').deleteOne({productVersion:2,importId:{$exists:false}});
  await products.updateOne({_id:valid._id},{$set:{taxCategoryId:oid()}});
  await assert.rejects(apply(client,'verify'),/product-reference/);
  await products.dropIndex('pm008_tax');
  await products.createIndex({tenantId:1,name:1},{name:'pm008_tax'});
  await assert.rejects(readiness(db),/drift/);
});
test('Settings and Customers run on 007 and 008, Products only on 008, and none during an incomplete 008',async t=>{
  const h=await harness(t,false),a=await h.account();
  const probe=async(settings,customer,product)=>{
    await h.get(a).expect(settings);
    await h.send(a,'get','/api/v1/customers').expect(customer);
    await h.read(a).expect(product);
  };
  await probe(200,200,503);
  await h.write(a,'',item()).expect(503);
  await apply(h.client);
  await probe(200,200,200);
  await h.send(a,'post','/api/v1/customers').set('Idempotency-Key',customers.key()).send(customers.minimal('Buyer')).expect(201);
  await h.write(a,'',item()).expect(201);
  assert((await apply(h.client,'verify')).completed);
  const entry=await current(h.db);
  await h.db.collection(ledger).replaceOne({_id:migrationId},{_id:migrationId,state:'applying'});
  await probe(503,503,503);
  await h.db.collection(ledger).replaceOne({_id:migrationId},entry);
  await probe(200,200,200);
  const keys=h.config.products;
  h.config.products=undefined;
  await probe(200,200,503);
  h.config.products=keys;
});
