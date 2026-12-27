'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {fresh,invoke,businesses,oid,fingerprint,ledger}=require('../016/helpers.cjs');
const {apply,args,proof,migrationId,inventory,harness,bill,balance,dec,paise,defined,minimal,key}=require('./helpers.cjs');
const {products,item,opening,decrease}=inventory;
const {runIncremental}=require('../../dist/database/migrations/incremental/run');
const {readiness}=require('../../dist/database/migrations/incremental/schema-version');
const env={NODE_ENV:'test'};
const terminal={application:28,ledger:1,automatic:29,secondary:86,indexes:115,validators:21,deferred:7,applied:10};
const steps=21, five=['suppliers','purchases','supplierPayments','purchaseReturns','documentBalances'];
const current=db=>db.collection(ledger).findOne({_id:migrationId});
const until=(phase,n)=>async(p,i)=>{if(p===phase&&i===n) throw new Error('Interrupted')};
async function fixture(t,nine=true) {
  const h=await fresh(t);
  const [one,two]=await businesses(h.db);
  await invoke(h.client);
  await products.customers.apply(h.client);
  await products.apply(h.client);
  if(nine) await inventory.apply(h.client);
  return {...h,one,two};
}
const supplier=(o,change={})=>{
  const at=new Date();
  return defined({_id:oid(),tenantId:o.tenantId,name:'Mill',nameKey:'mill',registrationType:'unregistered',active:true,version:1,
    createdAt:at,updatedAt:at,createdBy:o.userId,updatedBy:o.userId,...change});
};
const {syntheticGstin}=require('../../../test-support/gstin.cjs');

test('planning is read-only and only an exact local 009 reaches the exact 010 terminal',async t=>{
  const {db,client}=await fixture(t),before=await fingerprint(db);
  assert.equal(await readiness(db),9);
  for(const mode of ['status','dry-run','preflight']) assert.equal((await apply(client,mode)).pending.length,steps);
  await assert.rejects(apply(client,'verify'),/incomplete/);
  for(const argv of [args('apply').slice(0,-1),['--atlas-sandbox',...args('apply').slice(1)],['--local-041',...args('apply').slice(1)],
    ['--local-047','status','--from=008','--to='+migrationId]]) await assert.rejects(runIncremental(client,argv,env,proof));
  for(const change of [{writersStopped:false},{approvedChecksum:'incorrect'},{restoreVerified:false}])
    await assert.rejects(runIncremental(client,args('apply'),env,{...proof,...change}),/apply-prerequisites/);
  await assert.rejects(runIncremental(client,args('apply'),{NODE_ENV:'development'},proof));
  assert.equal(await fingerprint(db),before);
  const result=await apply(client);
  assert.deepEqual(result.inventory,terminal);
  assert.equal(await readiness(db),10);
  const after=await fingerprint(db);
  for(const mode of ['status','verify','apply']) assert((await apply(client,mode)).completed);
  assert.equal(await fingerprint(db),after);
  await assert.rejects(inventory.apply(client,'verify'));
  await db.collection(ledger).insertOne({_id:'011-unapproved',appliedAt:new Date()});
  await assert.rejects(readiness(db));
});
test('008 is refused as a predecessor',async t=>{
  const {client,db}=await fixture(t,false),before=await fingerprint(db);
  await assert.rejects(apply(client));
  assert.equal(await fingerprint(db),before);
});
test('any supplier, purchase or balance row blocks before a control is claimed',async t=>{
  const {client,db,one}=await fixture(t);
  for(const name of five) {
    await db.collection(name).insertOne({_id:oid(),tenantId:one.tenantId});
    for(const mode of ['preflight','apply']) await assert.rejects(apply(client,mode),/purchases-not-empty 1/);
    await db.collection(name).deleteMany({});
  }
  assert.equal(await current(db),null);
  await assert.rejects(apply(client,'apply',until('recorded',2)),/Interrupted/);
  await db.collection('suppliers').insertOne(supplier(one));
  await assert.rejects(apply(client,'apply',undefined,(await current(db)).runId),/purchases-not-empty/);
});
test('a populated 009 resumes from every boundary with stock and other data unchanged',async t=>{
  const h=await inventory.harness(t),{client,db}=h,a=await h.account(true);
  const id=await h.stocked(a,'A','10','100',{priceMode:'inclusive'});
  await h.save(a,decrease(id,1,'3')).expect(201);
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
test('a second runner is excluded, lost ownership and changed stock stop the first',async t=>{
  const {client,db}=await fixture(t);
  await assert.rejects(apply(client,'apply',async(p,i)=>{
    if(p!=='before'||i!==1) return;
    await assert.rejects(apply(client),/recovery-review-required/);
    await db.collection(ledger).updateOne({_id:migrationId},{$set:{runId:randomUUID()}});
  }),/ownership-lost/);
  const h=await inventory.harness(t),a=await h.account();
  await h.stocked(a,'A','10','100');
  await assert.rejects(apply(h.client,'apply',until('recorded',3)),/Interrupted/);
  await h.db.collection('stockAdjustments').updateOne({},{$set:{note:'edited'}});
  await assert.rejects(apply(h.client,'apply',undefined,(await current(h.db)).runId),/data-changed/);
});
test('strict validators refuse malformed suppliers, bills, payments and balances',async t=>{
  const {client,db,one}=await fixture(t);
  await apply(client);
  const insert=(c,doc)=>db.collection(c).insertOne(doc);
  const refused=(c,doc)=>assert.rejects(insert(c,defined(doc)),e=>e.code===121,JSON.stringify([c,doc]));
  const tax=syntheticGstin('33'), gst={registrationType:'regular',gstin:tax,stateCode:'33'};
  for(const change of [{},gst,{...gst,registrationType:'composition'},{phone:'98765 43210',phoneKey:'+919876543210',paymentDays:0,purchaseFence:1},
    {active:false,archivedAt:new Date(),archivedBy:one.userId}]) await insert('suppliers',supplier(one,change));
  for(const change of [{gstin:tax},{registrationType:'composition'},{...gst,stateCode:'07'},{...gst,stateCode:undefined},{phone:'98765 43210'},
    {paymentDays:366},{paymentDays:1.5},{purchaseFence:0},{creditDays:1},{outletId:oid()},{active:false,archivedAt:new Date()},{archivedAt:new Date(),archivedBy:one.userId},
    {createdBy:undefined},{nameKey:undefined},{version:0},{notes:''},{updatedAt:new Date(0)},{email:'a@b.test',emailKey:'c@d.test'}]) await refused('suppliers',supplier(one,change));

  const good=()=>bill(one), at=new Date();
  const line=change=>{const b=good();b.lines[0]=defined({...b.lines[0],...change});return b};
  const totals=change=>{const b=good();Object.assign(b.totals,change);return b};
  const without=(b,...names)=>{for(const n of names) delete b[n];return b};
  const cancellation={date:'2026-06-11',reason:'Wrong bill',valuationDifference:dec('-12.5'),actorId:one.userId,createdAt:at};
  const draft=change=>{
    const b=without(good(),'supplier','buyer','placeOfSupply','totals','postedAt','postedBy');
    const {lineId,productId,quantity,unitPrice}=b.lines[0];
    return defined({...b,status:'draft',lines:[{lineId,productId,quantity,unitPrice}],version:1,...change});
  };
  await insert('purchases',good());
  await insert('purchases',{...good(),supplierId:oid(),status:'cancelled',cancellation});
  for(const change of [{},{lines:[]},{billDiscountMinor:paise(1),roundOffMinor:paise(-44),dueDate:'2026-07-10'}]) await insert('purchases',draft(change));
  // A cancelled bill frees its number. A posted one does not.
  const party=oid(), same=change=>({...good(),supplierId:party,...change});
  await insert('purchases',same({status:'cancelled',cancellation}));
  await insert('purchases',same());
  await assert.rejects(insert('purchases',same()),e=>e.code===11000);
  const bad=[...['supplier','buyer','placeOfSupply','totals','postedAt','postedBy','receivedDate','priceMode','createdBy'].map(n=>without(good(),n)),
    {...good(),status:'cancelled'},{...good(),cancellation},{...good(),status:'cancelled',cancellation:{...cancellation,date:'2026-06-09'}},
    {...good(),status:'cancelled',cancellation:{...cancellation,valuationDifference:dec('-0')}},{...good(),status:'cancelled',cancellation:without({...cancellation},'reason')},
    {...good(),status:'returned'},{...good(),attachmentId:oid()},{...good(),fiscalYear:'2025-26'},{...good(),businessDate:'2026-03-31',fiscalYear:'2026-27'},
    {...good(),dueDate:'2026-06-09'},{...good(),billNumberNormalized:'INV 7'},{...good(),lines:[]},{...good(),roundOffMinor:paise(5)},{...good(),roundOffMinor:paise(101)},
    line({lineId:'2'}),line({quantity:dec('0')}),line({quantity:dec('10.0')}),line({unitPrice:dec('-1')}),line({unitPrice:100}),line({inventoryValue:dec('999')}),
    line({inventoryValue:undefined}),line({type:'service'}),line({totalMinor:paise(118001)}),line({grossMinor:100000}),line({sku:undefined}),line({cost:dec('1')}),
    line({tax:{...good().lines[0].tax,recoverableMinor:paise(9000)}}),line({tax:{...good().lines[0].tax,cessMinor:paise(1)}}),line({gst:{treatment:'cess'}}),
    totals({taxableMinor:paise(99999)}),totals({totalMinor:paise(118001)}),totals({discountMinor:paise(1)}),totals({igstMinor:paise(1)}),totals({roundingMinor:paise(101)}),
    draft({totals:good().totals}),draft({postedAt:at}),draft({lines:good().lines}),draft({cancellation})];
  for(const b of bad) await refused('purchases',b);

  const pay=change=>defined({_id:oid(),tenantId:one.tenantId,outletId:one.outletId,purchaseId:oid(),supplierId:oid(),actorId:one.userId,kind:'payment',
    amountMinor:paise(40000),businessDate:'2026-06-11',method:'UPI',createdAt:at,...change});
  const first=oid();
  for(const change of [{},{reference:'R1'},{kind:'reversal',reversesId:first,reason:'Typing mistake'}]) await insert('supplierPayments',pay(change));
  await assert.rejects(insert('supplierPayments',pay({kind:'reversal',reversesId:first,reason:'Again'})),e=>e.code===11000);
  for(const change of [{kind:'refund'},{amountMinor:paise(0)},{amountMinor:paise(-1)},{amountMinor:1},{method:'cheque'},{reason:'x'},{reversesId:oid()},{actorId:undefined},
    {kind:'reversal',reversesId:oid()},{kind:'reversal',reason:'x'},{kind:'reversal',reversesId:oid(),reason:'x',reference:'R'},{purchaseReturnId:oid()}]) await refused('supplierPayments',pay(change));

  const owed=(total,change)=>balance(one,oid(),total,change);
  for(const doc of [owed(1000),owed(0),owed(1000,{settledMinor:paise(400),outstandingMinor:paise(600),dueDate:'2026-06-10',version:2}),
    owed(1000,{adjustedMinor:paise(1000),outstandingMinor:paise(0),open:false}),owed(1000,{settledMinor:paise(1000),outstandingMinor:paise(0),open:false})]) await insert('documentBalances',doc);
  for(const change of [{sourceType:'invoice'},{open:false},{outstandingMinor:paise(999)},{outstandingMinor:paise(-1)},{settledMinor:paise(1001),outstandingMinor:paise(-1)},
    {adjustedMinor:paise(1),outstandingMinor:paise(999)},{refundedMinor:paise(1)},{creditMinor:paise(1)},{returnedLines:[{}]},{partyId:undefined},{documentDate:undefined},
    {lastEventDate:'2026-06-09'},{dueDate:'2026-06-09'},{version:0},{originalMinor:1000}]) await refused('documentBalances',owed(1000,change));
});
test('strict validators separate stock kinds, events and receipts',async t=>{
  const {client,db,one}=await fixture(t);
  await apply(client);
  const insert=(c,doc)=>db.collection(c).insertOne(defined(doc));
  const refused=(c,doc)=>assert.rejects(insert(c,doc),e=>e.code===121,JSON.stringify([c,doc]));
  const common={tenantId:one.tenantId,actorId:one.userId,createdAt:new Date()};
  const move=change=>({_id:oid(),...common,outletId:one.outletId,productId:oid(),sourceType:'purchase',sourceId:oid(),sourceLineId:'100',kind:'purchase',
    businessDate:'2026-06-10',sequence:1,deltaQty:dec('3'),deltaValue:dec('990.08'),unitCost:dec('330.026667'),quantityAfter:dec('3'),valueAfter:dec('990.08'),...change});
  const away={sourceType:'purchaseCancellation',kind:'purchaseCancellation',sourceLineId:'1',sequence:2,deltaQty:dec('-1'),deltaValue:dec('-330.026667')};
  const manual={sourceType:'stockAdjustment',sourceLineId:'1',kind:'opening'};
  for(const change of [{},{sequence:2,quantityAfter:dec('9')},{deltaValue:dec('0'),unitCost:dec('0'),valueAfter:dec('0')},away,manual,
    {...manual,kind:'adjustment',sequence:2,reason:'found'}]) await insert('stockMovements',move(change));
  for(const change of [{reason:'found'},{sourceLineId:'101'},{sourceLineId:'0'},{unitCost:dec('330.02')},{quantityAfter:dec('4')},{deltaQty:dec('0')},{deltaQty:dec('-3')},
    {sourceType:'stockAdjustment'},{sourceType:'purchaseCancellation'},{kind:'sale'},{sourceType:'invoice',kind:'sale'},{...away,sequence:1},{...away,sourceLineId:'2'},{...away,reason:'x'},
    {...away,deltaQty:dec('1')},{...manual,sourceLineId:'2'},{...manual,sourceType:'purchase'},{...manual,kind:'adjustment',sequence:2}]) await refused('stockMovements',move(change));

  const event={...common,occurredAt:new Date(),targetId:oid(),correlationId:'synthetic'};
  const supplierEvent={...event,domain:'suppliers',targetType:'supplier',action:'supplier.create',changedFields:['name','registrationType','active'],supplierVersion:1};
  const purchaseEvent={...event,domain:'purchases',targetType:'purchase',action:'purchase.post',changedFields:['purchase'],purchaseVersion:1};
  await insert('auditLogs',supplierEvent);
  await insert('auditLogs',purchaseEvent);
  await insert('auditLogs',{...purchaseEvent,action:'purchase.payment',paymentId:oid()});
  for(const change of [{changedFields:['name']},{changedFields:['name','registrationType','active','creditDays']},{action:'customer.create'},{targetType:'customer'},{domain:'customers'},
    {customerVersion:1},{after:{}},{supplierVersion:0},{action:'supplier.delete'},{domain:undefined,changedFields:undefined,supplierVersion:undefined}]) await refused('auditLogs',{...supplierEvent,...change});
  for(const change of [{paymentId:oid()},{action:'purchase.payment'},{action:'purchase.refund'},{changedFields:['totals']},{amountMinor:paise(1)},{reason:'x'},{targetType:'supplier'},
    {domain:undefined,changedFields:undefined,purchaseVersion:undefined}]) await refused('auditLogs',{...purchaseEvent,...change});

  const receipt={...common,requestHash:'b'.repeat(64),digestKeyId:'test',resultId:oid()};
  const supplierReceipt=()=>({...receipt,key:key(),operation:'suppliers.v1',responseCode:201,supplierVersion:1,changed:true});
  const purchaseReceipt=()=>({...receipt,key:key(),operation:'purchases.v1',kind:'draft',purchaseId:receipt.resultId,purchaseVersion:1,responseCode:201,changed:true});
  for(const change of [{},{responseCode:200,supplierVersion:3,changed:false}]) await insert('idempotencyKeys',{...supplierReceipt(),...change});
  for(const change of [{},{responseCode:200,purchaseVersion:2,changed:false},{kind:'post',responseCode:200},{kind:'payment',purchaseId:oid(),purchaseVersion:2}])
    await insert('idempotencyKeys',{...purchaseReceipt(),...change});
  for(const change of [{changed:false},{supplierVersion:2},{responseCode:202},{operation:'customers.v1'},{customerVersion:1},{supplierVersion:undefined}]) await refused('idempotencyKeys',{...supplierReceipt(),...change});
  for(const change of [{kind:'post'},{kind:'payment'},{purchaseId:oid()},{kind:'refund'},{purchaseVersion:2},{amountMinor:paise(1)},{changed:false}]) await refused('idempotencyKeys',{...purchaseReceipt(),...change});
});
test('verification checks supplier keys, people and history',async t=>{
  const h=await harness(t),{db,client}=h,a=await h.account();
  await h.supplier(a,minimal('Mill',{phone:'98765 43210'}));
  const verify=()=>apply(client,'verify');
  assert((await verify()).completed);
  const tamper=async(name,filter,update,reason)=>{
    const row=await db.collection(name).findOne(filter);
    await db.collection(name).updateOne({_id:row._id},update);
    await assert.rejects(verify(),reason);
    await db.collection(name).replaceOne({_id:row._id},row);
    assert((await verify()).completed);
  };
  await tamper('suppliers',{},{$set:{nameKey:'other'}},/supplier-key/);
  await tamper('suppliers',{},{$set:{phoneKey:'+911111111111'}},/supplier-key/);
  await tamper('suppliers',{},{$set:{updatedBy:oid()}},/supplier-reference/);
  await tamper('auditLogs',{domain:'suppliers'},{$set:{targetId:oid()}},/supplier-history-reference/);
  await tamper('idempotencyKeys',{operation:'suppliers.v1'},{$set:{resultId:oid()}},/supplier-history-reference/);
  await db.collection('purchases').dropIndex('pu010_number');
  await assert.rejects(readiness(db),/drift/);
});
test('earlier modules run on 009 and 010, suppliers only on 010, and none during an incomplete 010',async t=>{
  const h=await harness(t,false),a=await h.account(),id=await h.stocked(a,'A','1','1');
  const probe=async(earlier,later)=>{
    await h.get(a).expect(earlier);
    await h.send(a,'get','/api/v1/customers').expect(earlier);
    await h.read(a).expect(earlier);
    await h.stockGet(a).expect(earlier);
    await h.suppliers(a).expect(later);
  };
  await probe(200,503);
  await h.supplierWrite(a,'',minimal('Early')).expect(503);
  await apply(h.client);
  await probe(200,200);
  await h.send(a,'post','/api/v1/customers').set('Idempotency-Key',key()).send(products.customers.minimal('Buyer')).expect(201);
  const other=(await h.write(a,'',item('B')).expect(201)).body.resultId;
  await h.save(a,opening(other,'5','2')).expect(201);
  await h.save(a,decrease(id,1,'1')).expect(201);
  await h.supplier(a,minimal('Mill'));
  assert((await apply(h.client,'verify')).completed);
  const entry=await current(h.db);
  await h.db.collection(ledger).replaceOne({_id:migrationId},{_id:migrationId,state:'applying'});
  await probe(503,503);
  await h.db.collection(ledger).replaceOne({_id:migrationId},entry);
  await probe(200,200);
  h.config.purchases=undefined;
  await probe(200,503);
});
