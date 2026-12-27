'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {mongo}=require('mongoose');
const {harness,opening,increase,decrease,fails,key,base,indiaDay,item,apply}=require('./helpers.cjs');
const {InventoryRepository}=require('../../dist/modules/inventory/inventory.repository');
const {InventoryCommandService}=require('../../dist/modules/inventory/inventory-command.service');
const {ProductStock}=require('../../dist/modules/products/product-stock.service');
const {RecoveryService}=require('../../dist/modules/auth/recovery.service');
const {DeliveryEncryption}=require('../../dist/modules/auth/security');
const taxes=require('../../dist/modules/settings/tax-rate.service');
const before=(days,from=indiaDay())=>new Date(Date.parse(from)-days*86400000).toISOString().slice(0,10);
const statuses=r=>r.map(x=>x.status).sort();
const held=s=>[s.quantity,s.value,s.averageCost,s.version];
const verified=async h=>assert((await apply(h.client,'verify')).completed);

test('opening, add, remove, clear and restock follow the FRD with permanent private history',async t=>{
  const h=await harness(t),a=await h.account(),id=await h.goods(a,'TEA',{lowStockThreshold:'5'}),k=key(),d=before(3);
  let s=await h.stock(a,id);
  assert.deepEqual([s.recorded,s.low,s.version,s.firstEntry,s.registrationType,'quantity' in s],[false,false,0,true,'unregistered',false]);
  await fails(h.save(a,increase(id,1,'1','1')),409,'STOCK_NOT_RECORDED');
  const receipt=(await h.save(a,opening(id,'10','100',{businessDate:d,note:'Shelf count',acknowledge:['registrationLock']}),k).expect(201)
    .expect('Cache-Control','private, no-store')).body;
  assert.deepEqual({...receipt,resultId:0},{kind:'stock',resultId:0,productId:id,sequence:1});
  await fails(h.save(a,opening(id,'10','100')),409,'STOCK_ALREADY_OPENED');
  await h.save(a,increase(id,1,'10','140',{businessDate:d})).expect(201);
  s=await h.stock(a,id);
  assert.deepEqual([...held(s),s.firstEntry,s.lastEntryDate],['20','2400','120',2,false,d]);
  await h.save(a,decrease(id,2,'5')).expect(201);
  assert.deepEqual(held(await h.stock(a,id)),['15','1800','120',3]);
  await fails(h.save(a,decrease(id,3,'16')),409,'STOCK_INSUFFICIENT');
  await h.save(a,decrease(id,3,'15',{reason:'other',note:'Donated'})).expect(201);
  s=await h.stock(a,id);
  assert.deepEqual([...held(s),s.recorded,s.low],['0','0','0',4,true,true]);
  await fails(h.save(a,increase(id,4,'1','0')),409,'STOCK_CONFIRMATION_REQUIRED');
  await h.save(a,increase(id,4,'6','2.5')).expect(201);
  const items=(await h.stockGet(a,'/movements',{productId:id}).expect(200)).body.items;
  assert.deepEqual(items.map(m=>[m.sequence,m.kind,m.reason,m.note,m.deltaQuantity,m.deltaValue,m.unitCost,m.quantityAfter,m.valueAfter]),[
    [5,'adjustment','found',undefined,'6','15','2.5','6','15'],[4,'adjustment','other','Donated','-15','-1800','120','0','0'],
    [3,'adjustment','damaged',undefined,'-5','-600','120','15','1800'],[2,'adjustment','found',undefined,'10','1400','140','20','2400'],
    [1,'opening',undefined,'Shelf count','10','1000','100','10','1000']]);
  assert(items.every(m=>m.actorId===String(a.user._id) && m.name && m.unit==='pack'));
  for(const method of ['patch','delete','put']) await h.send(a,method,base+'/adjustments').expect(404);
  // The audit record and logs carry no stock facts.
  const events=await h.db.collection('auditLogs').find({domain:'inventory'}).toArray();
  assert.deepEqual([events.length,...new Set(events.flatMap(e=>e.changedFields))],[5,'stock']);
  assert(!/Donated|Shelf|1800|damaged/.test(JSON.stringify([events,h.logs])));
  assert.equal((await h.audit(a).expect(200)).body.items.length,0);
  assert((await h.db.collection('settings').findOne({tenantId:a.tenant._id})).firstFiscalUseAt);
  await verified(h);
});
test('zero opening, confirmations and unit rules',async t=>{
  const h=await harness(t),a=await h.account(true),mk=(sku,x)=>h.goods(a,sku,{priceMode:'inclusive',...x});
  const id=await mk('A',{lowStockThreshold:'0',indicativePurchaseCost:'9.5'}), kilo=await mk('K',{unit:'kilogram'});
  const service=await mk('S',{type:'service',unit:'hour'});
  assert.deepEqual((await h.stock(a,id)).referenceCost,'9.5');
  for(const acknowledge of [[],['zeroCost']]) await fails(h.save(a,opening(id,'0',undefined,{acknowledge})),409,'STOCK_CONFIRMATION_REQUIRED');
  assert.equal((await h.stockGet(a,'/alerts')).body.items.length,0);
  await h.save(a,opening(id,'0',undefined,{acknowledge:['registrationLock']})).expect(201);
  assert.deepEqual((await h.stockGet(a,'/alerts')).body.items.map(s=>s.productId),[id]);
  await fails(h.save(a,opening(kilo,'2.5','0',{acknowledge:['registrationLock']})),409,'STOCK_CONFIRMATION_REQUIRED');
  await h.save(a,opening(kilo,'2.5','0',{acknowledge:['zeroCost']})).expect(201);
  await h.save(a,decrease(kilo,1,'0.125')).expect(201);
  assert.deepEqual(held(await h.stock(a,kilo)),['2.375','0','0',2]);
  for(const [i,unit] of ['piece','pair','dozen','box','pack','bag','bottle'].entries())
    await fails(h.save(a,opening(await mk('W'+i,{unit}),'2.5','1')),422);
  await fails(h.save(a,opening(service,'1','1')),422);
  await h.stockGet(a,'/products/'+service).expect(404);
  const gone=await mk('G');
  await h.write(a,'/'+gone+'/archive',{version:1}).expect(200);
  await fails(h.save(a,opening(gone,'1','1')),409,'PRODUCT_STATE_CONFLICT');
  await fails(h.save(a,increase(id,1,'10000','9999999999.999999')),201);
  await fails(h.save(a,increase(id,2,'999999999','1')),422);
  await verified(h);
});
test('preview equals the saved result and writes nothing',async t=>{
  const h=await harness(t),a=await h.account(),id=await h.goods(a,'A',{unit:'kilogram'});
  const count=async()=>Promise.all(['stockBalances','stockMovements','stockAdjustments','auditLogs','idempotencyKeys'].map(n=>h.db.collection(n).countDocuments()));
  const fence=async()=>(await h.db.collection('products').findOne({_id:new mongo.ObjectId(id)})).stockFence;
  const start=await count();
  const p=(await h.preview(a,opening(id,'3','0',{acknowledge:[]})).expect(200)).body;
  assert.deepEqual([p.required,p.version,'before' in p,p.after],[['registrationLock','zeroCost'],0,false,{quantity:'3',averageCost:'0',value:'0'}]);
  assert.deepEqual([await count(),await fence()],[start,undefined]);
  await h.save(a,opening(id,'2','1')).expect(201);
  for(const [i,body] of [increase(id,1,'1','2'),decrease(id,2,'1'),decrease(id,3,'0.333'),decrease(id,4,'1.667')].entries()) {
    const q=(await h.preview(a,body).expect(200)).body;
    assert.deepEqual([q.required,q.version],[[],i+1]);
    await h.save(a,body).expect(201);
    const s=await h.stock(a,id);
    assert.deepEqual(q.after,{quantity:s.quantity,averageCost:s.averageCost,value:s.value});
  }
  assert.deepEqual(held(await h.stock(a,id)),['0','0','0',5]);
  await fails(h.preview(a,decrease(id,4,'1')),409,'STALE_VERSION');
  await fails(h.preview(a,decrease(id,5,'1')),409,'STOCK_INSUFFICIENT');
  await h.preview(a,increase(id,5,'1','1')).set('Idempotency-Key',key()).expect(400);
  await verified(h);
});
test('dates follow India time and never precede the latest entry',async t=>{
  const h=await harness(t),a=await h.account(),id=await h.goods(a,'A'),today=indiaDay();
  await fails(h.save(a,opening(id,'5','1',{businessDate:before(-1)})),422);
  await h.save(a,opening(id,'5','1',{businessDate:before(5)})).expect(201);
  await h.save(a,decrease(id,1,'1',{businessDate:before(2)})).expect(201);
  await fails(h.save(a,decrease(id,2,'1',{businessDate:before(3)})),409,'STOCK_DATE_CONFLICT');
  await h.save(a,decrease(id,2,'1',{businessDate:before(2)})).expect(201);
  await h.save(a,decrease(id,3,'1',{businessDate:today})).expect(201);
  assert.deepEqual([taxes.indiaDay(new Date('2026-01-01T18:29:59Z')),taxes.indiaDay(new Date('2026-01-01T18:30:00Z'))],['2026-01-01','2026-01-02']);
});
test('parallel openings, last-unit removals and mixed entries never oversell or duplicate',async t=>{
  const h=await harness(t),a=await h.account(),id=await h.goods(a,'A'),count=q=>h.db.collection('stockMovements').countDocuments(q);
  assert.deepEqual(statuses(await Promise.all(Array.from({length:4},()=>h.save(a,opening(id,'1','10'))))),[201,409,409,409]);
  assert.deepEqual(statuses(await Promise.all(Array.from({length:5},()=>h.save(a,decrease(id,1,'1'))))),[201,409,409,409,409]);
  assert.deepEqual(held(await h.stock(a,id)),['0','0','0',2]);
  const k=key(),body=increase(id,2,'7','3'),same=await Promise.all(Array.from({length:4},()=>h.save(a,body,k)));
  assert.deepEqual(statuses(same),[201,201,201,201]);
  assert.equal(new Set(same.map(r=>r.body.resultId)).size,1);
  assert.equal(await count({}),3);
  // Each worker reloads and retries, so every accepted removal must be real.
  const ids=[id,await h.stocked(a,'B','20','2')];
  let sold=0;
  await Promise.all(Array.from({length:8},async(_,w)=>{
    for(let i=0;i<6;i++) {
      const s=await h.stock(a,ids[w%2]), r=await h.save(a,decrease(ids[w%2],s.version,'1'));
      if(r.status===201) sold++; else assert(['STALE_VERSION','STOCK_INSUFFICIENT'].includes(r.body.code),JSON.stringify(r.body));
    }
  }));
  const left=(await Promise.all(ids.map(i=>h.stock(a,i)))).reduce((n,s)=>n+Number(s.quantity),0);
  assert.equal(left+sold,27);
  await verified(h);
});
test('a first entry cannot race an archive, a unit change or a type change',async t=>{
  const h=await harness(t);
  for(const [suffix,change,code] of [['/archive',{},'PRODUCT_HAS_STOCK'],['',{unit:'piece'},'PRODUCT_IN_USE'],['',{type:'service'},'PRODUCT_IN_USE']])
    for(let round=0;round<3;round++) {
      const a=await h.account(),id=await h.goods(a,'A',{unit:'kilogram'});
      const [stock,product]=await Promise.all([h.save(a,opening(id,'2.5','1')),h.write(a,'/'+id+suffix,{version:1,...change})]);
      if(stock.status===201) assert.equal(product.body.code,code);
      else assert.deepEqual([product.status,stock.status],[200,suffix?409:422]);
    }
  // The fence itself is a write, so it conflicts even without the tenant lock.
  const a=await h.account(),id=await h.goods(a,'F'),products=h.db.collection('products'),_id=new mongo.ObjectId(id);
  const one=h.client.startSession(),two=h.client.startSession();
  t.after(()=>Promise.all([one.endSession(),two.endSession()]));
  one.startTransaction(); two.startTransaction();
  const service=h.app.get(ProductStock),scope={db:h.db,session:one,tenantId:a.tenant._id};
  await service.reserve(scope,await service.require(scope,id));
  await assert.rejects(products.updateOne({_id},{$set:{active:false}},{session:two}),e=>e.code===112);
  await two.abortTransaction(); await one.commitTransaction();
  const row=await products.findOne({_id});
  assert.deepEqual([row.stockFence,row.version],[1,1]);
  await verified(h);
});
test('stock locks registration permanently and serializes with a competing change',async t=>{
  const h=await harness(t);
  const leave=async a=>{
    const v=(await h.get(a).expect(200)).body,{body:{grant}}=await h.verify(a,v.version,'registration').expect(200);
    return ()=>h.change(a,{section:'registration',version:v.version,outletVersion:v.outlet.version,changes:{registrationType:'unregistered',
      address:v.profile.address,outletAddress:v.outlet.address}}).set('Settings-Grant',grant);
  };
  for(let round=0;round<4;round++) {
    const a=await h.account(true),id=await h.goods(a,'A',{priceMode:'inclusive'}),change=await leave(a);
    const [stock,registration]=await Promise.all([h.save(a,opening(id,'1','1')),change()]);
    assert.equal(stock.status,201);
    assert([200,409].includes(registration.status));
    // Both may commit only when registration changed first.
    if(registration.status===200) {
      const event=await h.db.collection('auditLogs').findOne({tenantId:a.tenant._id,action:'settings.registration.change'});
      const entry=await h.db.collection('stockMovements').findOne({tenantId:a.tenant._id});
      assert(event.occurredAt<=entry.createdAt);
    } else assert.equal((await (await leave(a))()).status,409);
  }
  const a=await h.account(true),id=await h.stocked(a,'Z','1','1',{priceMode:'inclusive'});
  await h.save(a,decrease(id,1,'1')).expect(201);
  await h.write(a,'/'+id+'/archive',{version:1}).expect(200);
  assert.equal((await (await leave(a))()).status,409);
});
test('product screens show quantity only, lock used products and refuse archiving stock',async t=>{
  const h=await harness(t),a=await h.account(),id=await h.stocked(a,'A','4','321.5',{lowStockThreshold:'5'}),empty=await h.goods(a,'B');
  await h.add(a,item('S',{type:'service',unit:'hour'}));
  const list=(await h.read(a).expect(200)).body.items,by=sku=>list.find(p=>p.sku===sku);
  assert.deepEqual([by('A').stock,by('B').stock,by('S').stock],[{recorded:true,quantity:'4',low:true},{recorded:false,low:false},undefined]);
  assert(!/321|1286|lowStockThreshold/.test(JSON.stringify(list)));
  const detail=(await h.read(a,'/'+id)).body;
  assert.deepEqual([detail.used,detail.version,detail.stock.quantity,'stockFence' in detail],[true,1,'4',false]);
  assert.equal((await h.read(a,'/'+empty)).body.used,false);
  await fails(h.write(a,'/'+id+'/archive',{version:1}),409,'PRODUCT_HAS_STOCK');
  await fails(h.write(a,'/'+id,{version:1,unit:'box'}),409,'PRODUCT_IN_USE');
  await h.write(a,'/'+id,{version:1,lowStockThreshold:'3'}).expect(200);
  assert.equal((await h.stock(a,id)).low,false);
  await h.save(a,decrease(id,1,'4')).expect(201);
  await h.write(a,'/'+id+'/archive',{version:2}).expect(200);
  assert.equal((await h.stockGet(a,'/alerts')).body.items.length,0);
  assert.equal((await h.stockGet(a)).body.items.length,1);
  assert.deepEqual([(await h.stock(a,id)).active,(await h.stock(a,id)).low],[false,false]);
  assert.equal((await h.stockGet(a,'/movements',{productId:id})).body.items.length,2);
  await h.write(a,'/'+id+'/restore',{version:3}).expect(200);
  await h.save(a,increase(id,2,'1','1')).expect(201);
  await verified(h);
});
test('lists, alerts and history filter, page and bind cursors',async t=>{
  const h=await harness(t),a=await h.account(),b=await h.account(),ids=[];
  for(let i=0;i<7;i++) ids.push(await h.goods(a,'P'+i,{name:i<4?'Same':'Other '+i,lowStockThreshold:'5',...(i%2?{category:'Tea'}:{}),barcode:'B'+i}));
  await h.stocked(b,'P0','1','1',{name:'Same',lowStockThreshold:'5'});
  // 0 to 4 are stocked with 0, 3, 5, 6 and 9 units. 5 and 6 are not recorded.
  for(const [i,n] of ['0','3','5','6','9'].entries()) await h.save(a,opening(ids[i],n,n==='0'?undefined:'2',{businessDate:before(9-i)})).expect(201);
  const pages=async(path,query)=>{
    const out=[]; let cursor;
    do {
      const body=(await h.stockGet(a,path,{...query,limit:2,...(cursor?{cursor}:{})}).expect(200)).body;
      assert(body.items.length<=2); out.push(...body.items); cursor=body.nextCursor;
    } while(cursor);
    return out;
  };
  const index=rows=>rows.map(r=>ids.indexOf(r.productId)), sorted=rows=>index(rows).sort();
  assert.deepEqual(sorted(await pages('')),[0,1,2,3,4,5,6]);
  for(const [q,want] of [[{stock:'inStock'},[1,2,3,4]],[{stock:'zero'},[0]],[{stock:'notRecorded'},[5,6]],[{category:'tea'},[1,3,5]],
    [{category:'tea',stock:'inStock'},[1,3]],[{mode:'name',term:'same'},[0,1,2,3]],[{mode:'sku',term:'p6'},[6]],[{mode:'barcode',term:'B3'},[3]]])
    assert.deepEqual(sorted(await pages('',q)),want,JSON.stringify(q));
  assert.deepEqual(sorted(await pages('/alerts')),[0,1,2]);
  await h.save(a,increase(ids[1],1,'3','2',{businessDate:before(8)})).expect(201);
  assert.deepEqual(sorted(await pages('/alerts')),[0,2]);
  const all=await pages('/movements');
  assert.deepEqual(index(all),[4,3,2,1,1,0]);
  assert.deepEqual(all.map(m=>m.sequence),[1,1,1,2,1,1]);
  assert.deepEqual(index(await pages('/movements',{kind:'opening'})),[4,3,2,1,0]);
  assert.deepEqual((await pages('/movements',{productId:ids[1]})).map(m=>m.sequence),[2,1]);
  assert.deepEqual(index(await pages('/movements',{from:before(8),to:before(7)})),[2,1,1]);
  assert.deepEqual(index(await pages('/movements',{kind:'adjustment',from:before(8)})),[1]);
  const cursor=(await h.stockGet(a,'',{limit:2})).body.nextCursor;
  await h.stockGet(a,'',{limit:2,cursor}).expect(200);
  for(const [path,q] of [['',{limit:3,cursor}],['',{limit:2,cursor,stock:'zero'}],['/alerts',{limit:2,cursor}],['/movements',{limit:2,cursor}],['',{limit:2,cursor:cursor.slice(0,-2)+'xx'}]])
    await h.stockGet(a,path,q).expect(400);
  await h.stockGet(b,'',{limit:2,cursor}).expect(400);
  for(const [path,q] of [['',{stock:'low'}],['',{type:'service'}],['',{term:'x'}],['',{limit:101}],['/alerts',{stock:'zero'}],['/movements',{kind:'sale'}],
    ['/movements',{from:'2026-02-30'}],['/movements',{from:before(1),to:before(2)}],['/movements',{productId:'x'}]]) await h.stockGet(a,path,q).expect(400);
});
test('isolation, ingress and rate limits',async t=>{
  const h=await harness(t),a=await h.account(),b=await h.account(),pending=await h.account(false,false),k=key(),id=await h.goods(a,'A');
  await h.save(a,opening(id,'5','77'),k).expect(201);
  await h.stockGet(b,'/products/'+id).expect(404);
  await h.stockGet(b,'/movements',{productId:id}).expect(404);
  for(const body of [opening(id,'1','1'),increase(id,1,'1','1'),decrease(id,1,'1')]) {
    await h.save(b,body).expect(404);
    await h.preview(b,body).expect(404);
  }
  await h.stockGet(b,'/receipt').set('Inventory-Receipt-Key',k).expect(404);
  for(const path of ['','/alerts','/movements']) assert.deepEqual((await h.stockGet(b,path).expect(200)).body.items,[]);
  // The same key belongs to each business separately.
  const own=await h.goods(b,'B');
  await h.save(b,opening(own,'1','1'),k).expect(201);
  await fails(h.save(a,opening(id,'6','77'),k),409,'IDEMPOTENCY_CONFLICT');
  await h.stockGet(null).expect(401);
  await h.save(null,opening(id,'1','1')).expect(401);
  await h.stockGet(pending).expect(403);
  await h.save(pending,opening(id,'1','1')).expect(403);
  await h.stockGet(a).set('Origin','https://foreign.example.test').expect(403);
  await h.stockGet(a).set('X-Outlet-Id',id).expect(400);
  await h.stockGet(a).set('Idempotency-Key',key()).expect(400);
  await h.stockGet(a,'/products/bad').expect(400);
  await h.stockGet(a,'/products/'+id,{x:'1'}).expect(400);
  await h.stockGet(a,'/receipt').expect(400);
  await h.send(a,'post',base+'/adjustments').send(increase(id,1,'1','1')).expect(400);
  await h.save(a,{...increase(id,1,'1','1'),tenantId:String(b.tenant._id)}).expect(400);
  await h.save(a,increase(id,1,'1','1',{note:'a'.repeat(33000)})).expect(413);
  await h.send(a,'post',base+'/adjustments').type('text').send('x').expect(415);
  const repo=h.app.get(InventoryRepository);
  await assert.rejects(repo.run({...a.actor},'read',()=>assert.fail('unbranded context')));
  h.config.rates.inventoryRead.limit=1; h.config.rates.inventoryWrite.limit=1;
  const c=await h.account(),cid=await h.goods(c,'C');
  await h.stockGet(c).expect(200);
  await h.stockGet(c).expect(429);
  await h.save(c,opening(cid,'1','1')).expect(201);
  await h.preview(c,decrease(cid,1,'1')).expect(429);
});
test('failures roll back completely and a lost reply is resolved by receipt',async t=>{
  const h=await harness(t),a=await h.account(),id=await h.goods(a,'A'),input=opening(id,'5','10');
  const state=async()=>{
    const s=await h.db.collection('settings').findOne({tenantId:a.tenant._id}),p=await h.db.collection('products').findOne();
    return [s.fiscalFence,s.firstFiscalUseAt,p.stockFence,...await Promise.all(['stockBalances','stockAdjustments','stockMovements'].map(n=>h.db.collection(n).countDocuments())),
      await h.db.collection('auditLogs').countDocuments({domain:'inventory'}),await h.db.collection('idempotencyKeys').countDocuments({operation:'inventory.v1'})];
  };
  const start=await state();
  assert.deepEqual(start.slice(1),[undefined,undefined,0,0,0,0,0]);
  for(const collection of ['stockBalances','stockAdjustments','stockMovements','auditLogs','idempotencyKeys']) {
    const db=h.connection.db,original=db.collection;
    db.collection=function(name,...args) {
      const c=original.call(this,name,...args);
      if(name===collection) c.insertOne=async()=>{throw new Error('synthetic abort')};
      return c;
    };
    try { await h.save(a,input).expect(500); } finally { db.collection=original; }
    assert.deepEqual(await state(),start,collection);
  }
  const svc=h.app.get(InventoryCommandService),run=svc.execute,k=key();
  svc.execute=async function(...args) { await run.apply(this,args); throw new Error('Synthetic lost reply'); };
  try { await h.save(a,input,k).expect(500); } finally { svc.execute=run; }
  const receipt=(await h.stockGet(a,'/receipt').set('Inventory-Receipt-Key',k).expect(200)).body;
  assert.deepEqual((await h.save(a,input,k).expect(201)).body,receipt);
  // Later entries do not disturb a replay.
  await h.save(a,decrease(id,1,'1')).expect(201);
  assert.deepEqual((await h.save(a,input,k).expect(201)).body,receipt);
  assert.equal((await h.stock(a,id)).quantity,'4');
  assert(!JSON.stringify(h.logs).includes(k));
  h.config.inventory.receipts.keys.delete('test');
  await h.save(a,input,k).expect(503);
  await verified(h);
});
test('a paused entry cannot outlive logout, reset, outlet or membership changes',async t=>{
  const h=await harness(t);
  for(const event of ['logout','reset','outlet','membership']) {
    const a=await h.account(),id=await h.goods(a,'A'),authorize=h.sessions.authorizeWrite.bind(h.sessions);
    let enter,release;
    const wait=new Promise(r=>enter=r),resume=new Promise(r=>release=r);
    h.sessions.authorizeWrite=async(...args)=>{enter();await resume;return authorize(...args);};
    const request=h.save(a,opening(id,'1','1')).then(r=>r.status);
    await Promise.race([wait,request.then(()=>assert.fail('Command did not reach authorization'))]);
    h.sessions.authorizeWrite=authorize;
    try {
      if(event==='logout') await h.sessions.logout(a.login.token,randomUUID());
      if(event==='reset') {
        const service=h.app.get(RecoveryService);
        await service.requestReset(a.input.email,randomUUID());
        const job=await h.db.collection('outbox').findOne({aggregateId:a.user._id,eventType:'auth.reset',status:'pending'});
        await service.reset(h.app.get(DeliveryEncryption).decrypt(job.deliverySecret,String(job._id)),key(),randomUUID());
      }
      if(event==='membership') await h.db.collection('memberships').updateOne({tenantId:a.tenant._id},{$set:{status:'disabled'}});
      if(event==='outlet') await h.db.collection('outlets').updateOne({tenantId:a.tenant._id},{$set:{active:false}});
    } finally { release(); }
    assert.equal(await request,401);
    assert.equal(await h.db.collection('stockMovements').countDocuments({tenantId:a.tenant._id}),0);
  }
});
test('low-stock paging stays complete when many near misses lie between alerts',async t=>{
  const h=await harness(t),a=await h.account(),tenantId=a.tenant._id,actor=a.user._id,now=new Date();
  const outletId=(await h.db.collection('outlets').findOne({tenantId}))._id,dec=v=>mongo.Decimal128.fromString(String(v));
  const low=new Set([0,199,200,201,399,400,649]),products=[],balances=[];
  for(let i=0;i<650;i++) {
    const _id=new mongo.ObjectId(),sku='N'+String(i).padStart(3,'0');
    // One very high level makes every product a candidate.
    products.push({_id,tenantId,sku,skuNormalized:sku,name:sku,nameKey:sku.toLowerCase(),type:'goods',unit:'piece',retailPrice:dec(1),
      lowStockThreshold:dec(i===0?1000:5),active:true,version:1,createdAt:now,updatedAt:now,createdBy:actor,updatedBy:actor});
    balances.push({tenantId,outletId,productId:_id,quantity:dec(low.has(i)?5:6),value:dec(low.has(i)?5:6),averageCost:dec(1),
      lastMovementDate:indiaDay(),sequence:1,createdAt:now,updatedAt:now});
  }
  await h.db.collection('products').insertMany(products);
  await h.db.collection('stockBalances').insertMany(balances);
  const found=[]; let cursor,pages=0;
  do {
    const body=(await h.stockGet(a,'/alerts',{limit:3,...(cursor?{cursor}:{})}).expect(200)).body;
    found.push(...body.items.map(s=>Number(s.sku.slice(1)))); cursor=body.nextCursor; pages++;
  } while(cursor);
  assert.deepEqual([found,pages],[[...low],3]);
});
