'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {mongo}=require('mongoose');
const {fresh,invoke,businesses,oid,fingerprint,ledger}=require('../016/helpers.cjs');
const {apply,args,proof,migrationId,products,harness,item,opening,decrease,key}=require('./helpers.cjs');
const {runIncremental}=require('../../dist/database/migrations/incremental/run');
const {readiness}=require('../../dist/database/migrations/incremental/schema-version');
const env={NODE_ENV:'test'};
const terminal={application:28,ledger:1,automatic:29,secondary:73,indexes:102,validators:17,deferred:11,applied:9};
const steps=9, dec=v=>mongo.Decimal128.fromString(v), day='2026-01-05';
const stock=['stockBalances','stockMovements','stockAdjustments'];
const current=db=>db.collection(ledger).findOne({_id:migrationId});
const until=(phase,n)=>async(p,i)=>{if(p===phase&&i===n) throw new Error('Interrupted')};
async function fixture(t,eight=true) {
  const h=await fresh(t);
  const [one,two]=await businesses(h.db);
  await invoke(h.client);
  await products.customers.apply(h.client);
  if(eight) await products.apply(h.client);
  return {...h,one,two};
}
// One consistent opening of ten at 100.
function records(o,change={}) {
  const at=new Date(), scope={tenantId:o.tenantId,outletId:o.outletId,productId:oid(),...change}, sourceId=oid();
  return {
    stockBalances:{_id:oid(),...scope,quantity:dec('10'),value:dec('1000'),averageCost:dec('100'),lastMovementDate:day,sequence:1,createdAt:at,updatedAt:at},
    stockMovements:{_id:oid(),...scope,sourceType:'stockAdjustment',sourceId,sourceLineId:'1',kind:'opening',businessDate:day,sequence:1,
      deltaQty:dec('10'),deltaValue:dec('1000'),unitCost:dec('100'),quantityAfter:dec('10'),valueAfter:dec('1000'),actorId:o.userId,createdAt:at},
    stockAdjustments:{_id:sourceId,...scope,kind:'opening',quantity:dec('10'),unitCost:dec('100'),businessDate:day,actorId:o.userId,createdAt:at},
  };
}

test('planning is read-only and only an exact local 008 reaches the exact 009 terminal',async t=>{
  const {db,client}=await fixture(t),before=await fingerprint(db);
  assert.equal(await readiness(db),8);
  for(const mode of ['status','dry-run','preflight']) assert.equal((await apply(client,mode)).pending.length,steps);
  await assert.rejects(apply(client,'verify'),/incomplete/);
  for(const argv of [args('apply').slice(0,-1),['--atlas-sandbox',...args('apply').slice(1)],['--local-034',...args('apply').slice(1)],
    ['--local-041','status','--from=007','--to='+migrationId]]) await assert.rejects(runIncremental(client,argv,env,proof));
  for(const change of [{writersStopped:false},{approvedChecksum:'incorrect'},{restoreVerified:false}])
    await assert.rejects(runIncremental(client,args('apply'),env,{...proof,...change}),/apply-prerequisites/);
  await assert.rejects(runIncremental(client,args('apply'),{NODE_ENV:'development'},proof));
  assert.equal(await fingerprint(db),before);
  const result=await apply(client);
  assert.deepEqual(result.inventory,terminal);
  assert.equal(await readiness(db),9);
  const after=await fingerprint(db);
  for(const mode of ['status','verify','apply']) assert((await apply(client,mode)).completed);
  assert.equal(await fingerprint(db),after);
  await assert.rejects(products.apply(client,'verify'));
  await db.collection(ledger).insertOne({_id:'010-unapproved',appliedAt:new Date()});
  await assert.rejects(readiness(db));
});
test('007 is refused as a predecessor',async t=>{
  const {client,db}=await fixture(t,false),before=await fingerprint(db);
  await assert.rejects(apply(client));
  assert.equal(await fingerprint(db),before);
});
test('any stock row or early stock history blocks before a control is claimed',async t=>{
  const {client,db,one}=await fixture(t),rows=records(one);
  for(const name of stock) {
    await db.collection(name).insertOne(rows[name]);
    for(const mode of ['preflight','apply']) await assert.rejects(apply(client,mode),/stock-not-empty 1/);
    await db.collection(name).deleteMany({});
  }
  assert.equal(await current(db),null);
  await assert.rejects(apply(client,'apply',until('recorded',2)),/Interrupted/);
  await db.collection('stockBalances').insertOne(rows.stockBalances);
  await assert.rejects(apply(client,'apply',undefined,(await current(db)).runId),/stock-not-empty/);
});
test('a populated 008 resumes from every boundary with other data unchanged',async t=>{
  const h=await products.harness(t),{client,db}=h,a=await h.account(true),tax=await h.category(a);
  await h.add(a,products.gst('A',{taxCategoryId:tax.id,lowStockThreshold:'2.5'}));
  const names=(await db.listCollections().toArray()).map(c=>c.name).filter(n=>n!==ledger);
  const kept=async()=>Promise.all(names.map(async n=>[n,await db.collection(n).find().sort({_id:1}).toArray()]));
  const before=await kept();
  await assert.rejects(apply(client,'apply',until('installed',0)),/Interrupted/);
  await assert.rejects(readiness(db));
  await assert.rejects(apply(client),/recovery-review-required/);
  await assert.rejects(apply(client,'apply',undefined,randomUUID()),/recovery-review-required/);
  for(let i=1;i<steps;i++) {
    await assert.rejects(apply(client,'apply',until('installed',i),(await current(db)).runId),/Interrupted/);
    const failed=await current(db);
    assert.deepEqual([failed.ordinal,failed.state],[i,'failed']);
    await assert.rejects(readiness(db));
  }
  await assert.rejects(apply(client,'apply',until('committed',steps),(await current(db)).runId),/Interrupted/);
  assert.deepEqual((await apply(client,'verify')).inventory,terminal);
  assert.deepEqual(await kept(),before);
});
test('a second runner is excluded, lost ownership stops the first',async t=>{
  const {client,db}=await fixture(t);
  await assert.rejects(apply(client,'apply',async(p,i)=>{
    if(p!=='before'||i!==1) return;
    await assert.rejects(apply(client),/recovery-review-required/);
    await db.collection(ledger).updateOne({_id:migrationId},{$set:{runId:randomUUID()}});
  }),/ownership-lost/);
  assert.equal((await current(db)).ordinal,1);
});
test('a product changed during the upgrade stops it',async t=>{
  const h=await products.harness(t),a=await h.account(),path=await h.add(a,item('A'));
  await assert.rejects(apply(h.client,'apply',until('recorded',3)),/Interrupted/);
  await h.db.collection('products').updateOne({_id:new mongo.ObjectId(path.slice(1))},{$set:{retailPrice:dec('1')}});
  await assert.rejects(apply(h.client,'apply',undefined,(await current(h.db)).runId),/data-changed/);
});
test('strict validators refuse impossible stock rows, events and receipts',async t=>{
  const {client,db,one,two}=await fixture(t);
  await apply(client);
  const insert=(c,doc)=>db.collection(c).insertOne(doc), present=doc=>Object.fromEntries(Object.entries(doc).filter(([,v])=>v!==undefined)),
    refused=(c,doc)=>assert.rejects(insert(c,present(doc)),e=>e.code===121,JSON.stringify([c,doc]));
  const good=records(one);
  for(const name of stock) await insert(name,good[name]);
  const move={sequence:2,kind:'adjustment',reason:'found',deltaQty:dec('1'),deltaValue:dec('5'),unitCost:dec('5'),quantityAfter:dec('11'),valueAfter:dec('1005')};
  const away={...move,reason:'damaged',deltaQty:dec('-1'),deltaValue:dec('-5')};
  const bad={
    stockBalances:[{quantity:dec('-1')},{quantity:dec('0')},{quantity:dec('0'),value:dec('0')},{quantity:dec('1.50')},{quantity:dec('NaN')},{quantity:10},
      {value:dec('-1')},{averageCost:dec('99')},{averageCost:dec('100.000001')},{lastMovementDate:undefined},{lastMovementDate:'2026-13-01'},
      {sequence:0},{version:1},{updatedAt:new Date(0)},{quantity:dec('1000000000'),value:dec('0'),averageCost:dec('0')}],
    stockMovements:[{sequence:2},{kind:'adjustment'},{kind:'purchase'},{sourceType:'purchase'},{sourceLineId:'2'},{reason:'found'},{deltaQty:dec('9')},
      {deltaValue:dec('-0')},{note:'x'},{...move,sequence:1},{...move,reason:undefined},{...move,reason:'damaged'},{...move,deltaQty:dec('0')},
      {...move,deltaValue:dec('-5')},{...away,reason:'found'},{...away,deltaValue:dec('5')},{...away,quantityAfter:dec('0')},{...away,quantityAfter:dec('-1')}],
    stockAdjustments:[{quantity:dec('0')},{unitCost:undefined},{reason:'found'},{kind:'increase'},{kind:'increase',reason:'damaged'},
      {kind:'decrease',reason:'damaged'},{kind:'increase',reason:'other'},{kind:'increase',reason:'found',quantity:dec('0')},{note:'x'.repeat(201)},{quantity:dec('-1')}],
  };
  for(const name of stock) for(const change of bad[name]) await refused(name,{...records(one)[name],...change});
  for(const extra of [move,away]) await insert('stockMovements',{...records(one).stockMovements,...extra});
  for(const extra of [{kind:'increase',reason:'other',note:'counted'},{kind:'decrease',reason:'expired',unitCost:undefined},{quantity:dec('0'),unitCost:undefined}]) {
    await insert('stockAdjustments',present({...records(one).stockAdjustments,...extra}));
  }
  // The unique sequence is what allows only one opening.
  await assert.rejects(insert('stockMovements',{...records(one).stockMovements,productId:good.stockMovements.productId}),e=>e.code===11000);
  await assert.rejects(insert('stockBalances',{...good.stockBalances,_id:oid()}),e=>e.code===11000);
  await insert('stockBalances',{...records(two).stockBalances,productId:good.stockBalances.productId});
  const common={tenantId:one.tenantId,actorId:one.userId,createdAt:new Date()}, target=good.stockAdjustments;
  const event={...common,occurredAt:new Date(),targetId:target._id,productId:target.productId,domain:'inventory',targetType:'stockAdjustment',
    action:'inventory.opening',changedFields:['stock'],stockSequence:1,correlationId:'synthetic'};
  for(const change of [{domain:'products'},{targetType:'product'},{action:'product.update'},{action:'inventory.delete'},{changedFields:['quantity']},{changedFields:[]},
    {quantity:'10'},{reason:'found'},{note:'x'},{after:{}},{productId:undefined},{stockSequence:0},{productVersion:1},
    {domain:undefined,changedFields:undefined,stockSequence:undefined,productId:undefined}]) {
    await refused('auditLogs',{...event,...change});
  }
  await insert('auditLogs',event);
  const receipt={...common,resultId:target._id,productId:target.productId,key:'a'.repeat(24),requestHash:'b'.repeat(64),digestKeyId:'test',
    operation:'inventory.v1',responseCode:201,stockSequence:1};
  for(const change of [{responseCode:200},{operation:'products.v1'},{productVersion:1},{changed:true},{stockSequence:0},{quantity:'1'}]) await refused('idempotencyKeys',{...receipt,...change});
  await insert('idempotencyKeys',receipt);
});
test('verification rebuilds every balance from its history',async t=>{
  const h=await harness(t),{db,client}=h,a=await h.account(),id=await h.stocked(a,'A','10','100');
  await h.save(a,decrease(id,1,'3')).expect(201);
  const verify=()=>apply(client,'verify');
  assert((await verify()).completed);
  const tamper=async(name,filter,update,reason)=>{
    const row=await db.collection(name).findOne(filter);
    await db.collection(name).updateOne({_id:row._id},update);
    await assert.rejects(verify(),reason);
    await db.collection(name).replaceOne({_id:row._id},row);
    assert((await verify()).completed);
  };
  await tamper('stockBalances',{},{$set:{quantity:dec('8'),value:dec('800')}},/stock-balance/);
  await tamper('stockBalances',{},{$set:{lastMovementDate:day}},/stock-balance/);
  await tamper('stockMovements',{sequence:2},{$set:{deltaQty:dec('-2')}},/stock-source/);
  await tamper('stockMovements',{sequence:2},{$set:{valueAfter:dec('701')}},/stock-history/);
  await tamper('stockAdjustments',{kind:'decrease'},{$set:{reason:'expired'}},/stock-source/);
  await tamper('stockAdjustments',{kind:'decrease'},{$set:{actorId:oid()}},/stock-reference/);
  await tamper('products',{},{$set:{active:false,archivedAt:new Date(),archivedBy:a.user._id,updatedAt:new Date()}},/stock-archived/);
  await tamper('auditLogs',{domain:'inventory'},{$set:{targetId:oid()}},/stock-history-reference/);
  await db.collection('stockMovements').dropIndex('im009_kind');
  await assert.rejects(readiness(db),/drift/);
});
test('all earlier modules run on 008 and 009, Inventory only on 009, and none during an incomplete 009',async t=>{
  const h=await harness(t,false),a=await h.account(),id=await h.goods(a,'A');
  const probe=async(earlier,inventory)=>{
    await h.get(a).expect(earlier);
    await h.send(a,'get','/api/v1/customers').expect(earlier);
    await h.read(a).expect(earlier);
    await h.stockGet(a).expect(inventory);
  };
  await probe(200,503);
  await h.save(a,opening(id,'1','1')).expect(503);
  assert.equal((await h.read(a,'/'+id)).body.stock,undefined);
  await apply(h.client);
  await probe(200,200);
  assert.deepEqual((await h.read(a,'/'+id)).body.stock,{recorded:false,low:false});
  await h.send(a,'post','/api/v1/customers').set('Idempotency-Key',key()).send(products.customers.minimal('Buyer')).expect(201);
  await h.write(a,'',item('B')).expect(201);
  const entry=await current(h.db);
  await h.db.collection(ledger).replaceOne({_id:migrationId},{_id:migrationId,state:'applying'});
  await probe(503,503);
  await h.db.collection(ledger).replaceOne({_id:migrationId},entry);
  await probe(200,200);
  h.config.inventory=undefined;
  await probe(200,503);
});
