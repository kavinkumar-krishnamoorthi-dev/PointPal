'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {mongo}=require('mongoose');
const {harness,item,gst,key,base,indiaDay}=require('./helpers.cjs');
const {mutable,oid}=require('../016/helpers.cjs');
const {ProductRepository}=require('../../dist/modules/products/product.repository');
const {ProductCommandService}=require('../../dist/modules/products/product-command.service');
const {ProductTax}=require('../../dist/modules/settings/product-tax.service');
const {Transactions}=require('../../dist/database/database.module');
const {RecoveryService}=require('../../dist/modules/auth/recovery.service');
const {DeliveryEncryption}=require('../../dist/modules/auth/security');
const {confirmation}=require('../../dist/common/record-security');
const {command}=require('../../dist/modules/products/product.dto');
const money=v=>mongo.Decimal128.fromString(v);
const statuses=r=>r.map(x=>x.status).sort();
const codes=r=>r.map(x=>x.body.code).filter(Boolean);
const fails=async(request,status,code)=>{
  const r=await request.expect(status);
  if(code) assert.equal(r.body.code,code);
  return r.body;
};

test('create, exact edit, clearing, archive and restore with private activity',async t=>{
  const h=await harness(t),a=await h.account(),k=key();
  const input=item('tea-250',{category:'Tea',barcode:'8901234567890',retailPrice:'180.50',indicativePurchaseCost:'120.123456',lowStockThreshold:'5'});
  const receipt=(await h.write(a,'',input,k).expect(201).expect('Cache-Control','private, no-store')).body;
  assert.deepEqual({...receipt,resultId:0},{kind:'product',resultId:0,version:1,changed:true});
  const path='/'+receipt.resultId, detail=async()=>(await h.read(a,path).expect(200)).body;
  const first=await detail();
  assert.deepEqual([first.retailPrice,first.effectiveWholesalePrice,first.wholesalePrice,first.indicativePurchaseCost,first.used,first.active],
    ['180.5','180.5',undefined,'120.123456',false,true]);
  for(const hidden of ['tenantId','nameKey','skuNormalized','createdBy','priceMode','taxCategory','quantity']) assert(!(hidden in first));
  const list=(await h.read(a).expect(200)).body.items;
  assert.equal(list.length,1);
  for(const hidden of ['indicativePurchaseCost','lowStockThreshold','stock','quantity']) assert(!(hidden in list[0]));
  assert.deepEqual((await h.write(a,path,{version:1,retailPrice:'180.500'}).expect(200)).body,{...receipt,changed:false});
  await h.write(a,path,{version:1,wholesalePrice:'165',lowStockThreshold:null,retailPrice:'200'}).expect(200);
  const second=await detail();
  assert.deepEqual([second.version,second.wholesalePrice,second.effectiveWholesalePrice,second.lowStockThreshold],[2,'165','165',undefined]);
  await h.write(a,path,{version:2,wholesalePrice:null,category:null}).expect(200);
  assert.equal((await detail()).effectiveWholesalePrice,'200');
  const raw=await h.db.collection('products').findOne();
  assert(!('categoryKey' in raw) && !('category' in raw) && !('wholesalePrice' in raw));
  await fails(h.write(a,path,{version:2,name:'Late'}),409,'STALE_VERSION');
  await fails(h.write(a,path+'/restore',{version:3}),409,'PRODUCT_STATE_CONFLICT');
  await h.write(a,path+'/archive',{version:3}).expect(200);
  await fails(h.write(a,path,{version:4,name:'Archived'}),409,'PRODUCT_STATE_CONFLICT');
  assert((await detail()).archivedAt);
  assert.equal((await h.read(a)).body.items.length,0);
  assert.equal((await h.read(a,'',{status:'archived'})).body.items.length,1);
  await h.write(a,path+'/restore',{version:4}).expect(200);
  assert.equal((await detail()).archivedAt,undefined);
  assert.deepEqual((await h.write(a,'',input,k).expect(201)).body,receipt);
  assert.deepEqual((await h.read(a,'/receipt').set('Product-Receipt-Key',k).expect(200)).body,receipt);
  await fails(h.write(a,'',item('OTHER'),k),409,'IDEMPOTENCY_CONFLICT');
  const activity=(await h.read(a,path+'/activity').expect(200)).body.items;
  assert.deepEqual(activity.map(e=>e.action.slice(8)),['restore','archive','update','update','create']);
  assert.deepEqual(activity.map(e=>e.version),[5,4,3,2,1]);
  assert(!/120\.123456|180\.5|8901234567890/.test(JSON.stringify([activity,h.logs])));
  assert.equal((await h.audit(a).expect(200)).body.items.length,0);
  await h.send(a,'delete',base+path).expect(404);
  for(const c of ['stockBalances','stockMovements','invoices','purchases','counters']) assert.equal(await h.db.collection(c).countDocuments(),0);
});
test('SKU is unique across case, archive and races, and a clash is never a replay',async t=>{
  const h=await harness(t),a=await h.account(),b=await h.account();
  const race=await Promise.all(['Tea 1','TEA 1','tea  1'].map(sku=>h.write(a,'',item(sku))));
  assert.deepEqual(statuses(race),[201,409,409]);
  assert.deepEqual(codes(race),['PRODUCT_SKU_EXISTS','PRODUCT_SKU_EXISTS']);
  const path='/'+race.find(r=>r.status===201).body.resultId;
  await h.write(a,path+'/archive',{version:1}).expect(200);
  await fails(h.write(a,'',item('tea 1')),409,'PRODUCT_SKU_EXISTS');
  await fails(h.review(a,'create',item('tea 1'),key()),409,'PRODUCT_SKU_EXISTS');
  await h.write(b,'',item('tea 1')).expect(201);
  const other=await h.add(a,item('OTHER'));
  await fails(h.write(a,other,{version:1,sku:'TEA 1'}),409,'PRODUCT_SKU_EXISTS');
  await h.write(a,other,{version:1,sku:'other'}).expect(200);
  // Force only the unique index to detect the clash.
  const db=h.connection.db,original=db.collection;
  db.collection=function(name,...args) {
    const c=original.call(this,name,...args);
    if(name==='products') {
      const find=c.findOne;
      c.findOne=function(filter,...rest) { return filter.skuNormalized?Promise.resolve(null):find.call(this,filter,...rest); };
    }
    return c;
  };
  try { await fails(h.write(a,'',item('OTHER')),409,'PRODUCT_SKU_EXISTS'); } finally { db.collection=original; }
  const k=key(),same=await Promise.all([0,1].map(()=>h.write(a,'',item('SAME'),k)));
  assert.deepEqual(statuses(same),[201,201]);
  assert.deepEqual(same[0].body,same[1].body);
  const edits=await Promise.all(['1','2'].map(retailPrice=>h.write(a,'/'+same[0].body.resultId,{version:1,retailPrice})));
  assert.deepEqual(statuses(edits),[200,409]);
  assert.equal(await h.db.collection('products').countDocuments({tenantId:a.tenant._id}),3);
});
test('barcode review binds one submission and restore rechecks it',async t=>{
  const h=await harness(t),a=await h.account(),b=await h.account(),code='8901';
  const first=await h.add(a,item('A',{barcode:code})),k=key(),input=item('B',{barcode:code});
  assert.equal((await h.review(b,'create',input,key()).expect(200)).body.level,'none');
  const review=async()=>(await h.review(a,'create',input,k).expect(200)).body;
  const found=await review();
  assert.deepEqual(found.matches,[{id:first.slice(1),name:'Assam Tea A',sku:'A',active:true}]);
  for(const request of [h.write(a,'',input,k),h.write(a,'',{...input,retailPrice:'1'},k,found.confirmation),
    h.write(a,'',input,key(),found.confirmation),h.write(b,'',input,k,found.confirmation),h.write(a,'',input,k,'A'.repeat(54)),
    h.write(a,'',item('C'),key(),found.confirmation)]) await fails(request,409,'DUPLICATE_REVIEW_REQUIRED');
  await h.write(a,first+'/archive',{version:1}).expect(200);
  await fails(h.write(a,'',input,k,found.confirmation),409,'DUPLICATE_REVIEW_REQUIRED');
  const prepared=await h.app.get(ProductRepository).run(a.actor,'both',s=>h.app.get(ProductCommandService).prepare(s,command('create',input),k));
  await fails(h.write(a,'',input,k,confirmation(h.config.products.review,prepared.binding,Date.now()-1)),409,'DUPLICATE_REVIEW_REQUIRED');
  const proof=(await review()).confirmation,created=(await h.write(a,'',input,k,proof).expect(201)).body;
  assert.deepEqual((await h.write(a,'',input,k,proof).expect(201)).body,created);
  await h.write(a,'/'+created.resultId,{version:1,name:'Unrelated edit'}).expect(200);
  const rk=key();
  await fails(h.write(a,first+'/restore',{version:2},rk),409,'DUPLICATE_REVIEW_REQUIRED');
  const restore=(await h.review(a,'restore',{version:2},rk,first.slice(1)).expect(200)).body;
  await h.write(a,first+'/restore',{version:2},rk,restore.confirmation).expect(200);
  assert.equal(await h.db.collection('auditLogs').countDocuments({action:'product.duplicateOverride'}),2);
  assert(!JSON.stringify(h.logs).includes(proof));
});
test('seller state governs price basis and Settings changes never alter a product',async t=>{
  const h=await harness(t),a=await h.account(true),b=await h.account();
  assert.deepEqual((await fails(h.write(a,'',item()),422)).fieldErrors.map(e=>e.field),['priceMode']);
  const path=await h.add(a,gst('A'));
  await h.change(a,{section:'financial',version:await h.settingsVersion(a),changes:{priceMode:'exclusive'}}).expect(200);
  assert.equal((await h.read(a,'/options').expect(200)).body.defaultPriceMode,'exclusive');
  assert.equal((await h.read(a,path)).body.priceMode,'inclusive');
  await fails(h.write(a,path,{version:1,priceMode:null}),422);
  await fails(h.write(b,'',gst('A')),422);
  await fails(h.write(b,'',item('A',{taxCategoryId:String(oid())})),422);
  const options=(await h.read(b,'/options').expect(200)).body;
  assert.deepEqual([options.registrationType,options.taxCategories,options.taxCategoryAssigned,options.defaultPriceMode,options.units.length],
    ['unregistered',[],false,undefined,15]);
});
test('tax categories are current, same-business and hold the registration lock until cleared everywhere',async t=>{
  const h=await harness(t),a=await h.account(true),b=await h.account(true);
  const tax=await h.category(a),foreign=await h.category(b,'Foreign');
  for(const id of [foreign.id,String(oid())]) await fails(h.write(a,'',gst('X',{taxCategoryId:id})),422);
  const plain=await h.add(a,gst('PLAIN')), path=await h.add(a,gst('A',{taxCategoryId:tax.id,category:'Tea'}));
  const view=(await h.read(a,path).expect(200)).body;
  assert.deepEqual(view.taxCategory,{id:tax.id,name:'Synthetic 18',status:'active',treatment:'taxable',rate:'18'});
  assert(!('taxCategoryId' in view));
  const options=(await h.read(a,'/options')).body;
  assert.deepEqual([options.taxCategoryAssigned,options.taxCategories.map(c=>c.id),options.categories],[true,[tax.id],['Tea']]);
  assert.deepEqual((await h.read(a,'',{taxStatus:'notSet'})).body.items.map(p=>'/'+p.id),[plain]);
  assert.deepEqual((await h.read(a,'',{taxStatus:'set',category:' tea '})).body.items.map(p=>'/'+p.id),[path]);
  const leave=async()=>{
    const v=(await h.get(a).expect(200)).body, {body:{grant}}=await h.verify(a,v.version,'registration').expect(200);
    return h.change(a,{section:'registration',version:v.version,outletVersion:v.outlet.version,changes:{registrationType:'unregistered',
      address:v.profile.address,outletAddress:v.outlet.address}}).set('Settings-Grant',grant);
  };
  assert.equal((await leave()).status,409);
  await h.write(a,path+'/archive',{version:1}).expect(200);
  assert.equal((await leave()).status,409);
  await h.write(a,path+'/restore',{version:2}).expect(200);
  await h.write(a,path,{version:3,taxCategoryId:null}).expect(200);
  await h.write(a,path+'/archive',{version:4}).expect(200);
  assert.equal((await leave()).status,200);
  assert.equal((await h.read(a,plain)).body.priceMode,'inclusive');
  await h.write(a,plain,{version:1,name:'Still editable'}).expect(200);
  await fails(h.write(a,plain,{version:2,taxCategoryId:tax.id}),422);
});
test('registration change and first assignment cannot both commit',async t=>{
  const h=await harness(t);
  for(let round=0;round<3;round++) {
    const a=await h.account(true),tax=await h.category(a),path=await h.add(a,gst('A'));
    const v=(await h.get(a)).body,{body:{grant}}=await h.verify(a,v.version,'registration').expect(200);
    const results=await Promise.all([
      h.write(a,path,{version:1,taxCategoryId:tax.id}),
      h.change(a,{section:'registration',version:v.version,outletVersion:v.outlet.version,changes:{registrationType:'unregistered',
        address:v.profile.address,outletAddress:v.outlet.address}}).set('Settings-Grant',grant),
    ]);
    assert.equal(results.filter(r=>r.status===200).length,1,JSON.stringify(results.map(r=>[r.status,r.body.code])));
    const seller=await h.db.collection('settings').findOne({tenantId:a.tenant._id});
    const linked=await h.db.collection('products').countDocuments({tenantId:a.tenant._id,taxCategoryId:{$exists:true}});
    assert.equal(linked,seller.registrationType==='regular'?1:0);
  }
});
test('the fiscal guard alone refuses a stale seller snapshot',async t=>{
  const h=await harness(t),a=await h.account(true),tax=h.app.get(ProductTax),repo=h.app.get(ProductRepository);
  const stale=await repo.run(a.actor,'read',s=>tax.seller(s));
  await h.add(a,gst('A'));
  await assert.rejects(repo.run(a.actor,'write',s=>tax.reserve(s,stale)));
});
test('retired and scheduled categories: only new links to a retired one are refused',async t=>{
  const h=await harness(t),a=await h.account(true);
  const day=n=>indiaDay(new Date(Date.now()+n*86400000));
  const future=await h.category(a,'Future',{effectiveFrom:day(2)});
  const scheduled=await h.add(a,gst('F',{taxCategoryId:future.id}));
  assert.deepEqual((await h.read(a,scheduled)).body.taxCategory,{id:future.id,name:'Future',status:'scheduled'});
  const old=await h.category(a,'Old'),path=await h.add(a,gst('O',{taxCategoryId:old.id}));
  await h.db.collection('taxRates').updateOne({_id:new mongo.ObjectId(old.rateId)},{$set:{effectiveFrom:'2026-01-01',effectiveTo:day(0)}});
  assert.equal((await h.read(a,path)).body.taxCategory.status,'retired');
  await h.write(a,path,{version:1,name:'Edited'}).expect(200);
  await h.write(a,path,{version:2,taxCategoryId:old.id,name:'Same link'}).expect(200);
  await fails(h.write(a,'',gst('N',{taxCategoryId:old.id})),422);
  assert.deepEqual((await h.read(a,'/options')).body.taxCategories.map(c=>c.id),[future.id]);
});
test('used products lock type and unit but accept other edits',async t=>{
  const h=await harness(t),a=await h.account(),b=await h.account();
  const rows={
    stockBalances:id=>({productId:id}),stockMovements:id=>({productId:id}),stockAdjustments:id=>({productId:id}),
    invoices:id=>({lines:[{productId:id}]}),purchases:id=>({lines:[{productId:oid()},{productId:id}]}),
  };
  for(const [i,[name,make]] of Object.entries(rows).entries()) {
    const path=await h.add(a,item('P'+i)),id=new mongo.ObjectId(path.slice(1));
    await h.db.collection(name).insertOne({...mutable(),tenantId:b.tenant._id,...make(id)});
    assert.equal((await h.read(a,path)).body.used,false);
    await h.db.collection(name).insertOne({...mutable(),tenantId:a.tenant._id,...make(id)});
    assert.equal((await h.read(a,path)).body.used,true);
    await fails(h.write(a,path,{version:1,unit:'box'}),409,'PRODUCT_IN_USE');
    await fails(h.write(a,path,{version:1,type:'service'}),409,'PRODUCT_IN_USE');
    await h.write(a,path,{version:1,unit:'pack',retailPrice:'99'}).expect(200);
  }
});
test('search, filters and paging are bounded, ordered and bound to the request',async t=>{
  const h=await harness(t),a=await h.account(),b=await h.account();
  const paths=[];
  for(const [i,sku] of ['TEA-1','TEA-2','TEA-10','CUP 1','FIX'].entries())
    paths.push(await h.add(a,item(sku,{name:i<3?'Same':'Other '+i,...(sku==='FIX'?{type:'service',unit:'hour'}:{}),...(i<2?{category:'Tea'}:{}),barcode:'B'+i})));
  const list=async(q,owner=a)=>(await h.read(owner,'',q).expect(200)).body;
  const walk=async q=>{
    const out=[];
    for(let cursor;;) {
      const page=await list({...q,limit:2,...(cursor?{cursor}:{})});
      out.push(...page.items.map(p=>p.sku));
      if(!(cursor=page.nextCursor)) return out;
    }
  };
  const up=await walk({});
  assert.equal(new Set(up).size,5);
  assert.deepEqual(up.slice(2),['TEA-1','TEA-2','TEA-10']);
  assert.deepEqual(await walk({sort:'nameDesc'}),up.slice().reverse());
  assert.deepEqual(await walk({mode:'name',term:'SAME'}),['TEA-1','TEA-2','TEA-10']);
  assert.deepEqual(await walk({mode:'sku',term:'tea-'}),['TEA-1','TEA-10','TEA-2']);
  assert.deepEqual(await walk({mode:'barcode',term:'B3'}),['CUP 1']);
  assert.deepEqual(await walk({mode:'barcode',term:'b3'}),[]);
  assert.deepEqual(await walk({type:'service'}),['FIX']);
  assert.deepEqual(await walk({category:'TEA',type:'goods'}),['TEA-1','TEA-2']);
  assert.deepEqual((await list({},b)).items,[]);
  const {nextCursor:cursor}=await list({limit:2});
  for(const [owner,q] of [[b,{limit:2,cursor}],[a,{limit:3,cursor}],[a,{limit:2,cursor,type:'goods'}],[a,{limit:2,cursor:cursor+'x'}],
    [a,{limit:2,cursor,status:'archived'}],[a,{stock:'1'}],[a,{limit:101}]]) await h.read(owner,'',q).expect(400);
  await h.write(a,paths[0],{version:1,name:'Renamed'}).expect(200);
  const history=(await h.read(a,paths[0]+'/activity',{limit:1}).expect(200)).body;
  assert.equal(history.items[0].action,'product.update');
  assert.equal((await h.read(a,paths[0]+'/activity',{limit:1,cursor:history.nextCursor}).expect(200)).body.items[0].action,'product.create');
  await h.read(a,paths[1]+'/activity',{limit:1,cursor:history.nextCursor}).expect(400);
});
test('isolation, ingress and rate limits',async t=>{
  const h=await harness(t),a=await h.account(),b=await h.account(),pending=await h.account(false,false),k=key();
  const path='/'+(await h.write(a,'',item(),k).expect(201)).body.resultId;
  for(const suffix of ['','/activity']) await h.read(b,path+suffix).expect(404);
  for(const [suffix,body] of [['',{version:1,name:'X'}],['/archive',{version:1}],['/restore',{version:1}]]) await h.write(b,path+suffix,body).expect(404);
  await h.review(b,'update',{version:1,name:'X'},key(),path.slice(1)).expect(404);
  await h.read(b,'/receipt').set('Product-Receipt-Key',k).expect(404);
  await h.read(null).expect(401);
  await h.read(pending).expect(403);
  await h.write(pending,'',item('P')).expect(403);
  await h.read(a).set('Origin','https://foreign.example.test').expect(403);
  await h.read(a).set('X-Tenant-Id',String(a.tenant._id)).expect(400);
  await h.read(a).send({}).expect(400);
  await h.read(a,'/options',{x:'1'}).expect(400);
  await h.read(a,'/bad-id').expect(400);
  await h.read(a,'/receipt').expect(400);
  await h.post(a,'',item('B')).expect(400);
  await h.write(a,'',item('B',{tenantId:String(b.tenant._id)})).expect(400);
  await h.write(a,'',item('B',{name:'a'.repeat(33000)})).expect(413);
  await h.send(a,'post',base).type('text').send('x').expect(415);
  await h.send(a,'post',base).type('json').send('{').expect(400);
  const repo=h.app.get(ProductRepository),tx=h.app.get(Transactions),select=(owner,ids)=>tx.run(s=>repo.activeProducts(owner.actor,ids,s));
  const [chosen]=await select(a,[path.slice(1)]);
  assert.deepEqual([chosen.version,chosen.retailPrice,'indicativePurchaseCost' in chosen],[1,'180',false]);
  await assert.rejects(select(b,[path.slice(1)]));
  await h.write(a,path+'/archive',{version:1}).expect(200);
  await assert.rejects(select(a,[path.slice(1)]));
  await assert.rejects(repo.run({...a.actor},'read',()=>assert.fail('unbranded context')));
  h.config.rates.productRead.limit=1;
  h.config.rates.productWrite.limit=1;
  const c=await h.account();
  await h.read(c).expect(200);
  await h.read(c).expect(429);
  await h.write(c,'',item('C')).expect(201);
  await h.write(c,'',item('D')).expect(429);
});
test('failures roll back completely and a lost reply is resolved by receipt',async t=>{
  const h=await harness(t),a=await h.account(true),tax=await h.category(a),input=gst('A',{taxCategoryId:tax.id});
  const fence=async()=>(await h.db.collection('settings').findOne({tenantId:a.tenant._id})).fiscalFence;
  const start=await fence();
  for(const [collection,op] of [['auditLogs','insertMany'],['idempotencyKeys','insertOne']]) {
    const db=h.connection.db,original=db.collection;
    db.collection=function(name,...args) {
      const c=original.call(this,name,...args);
      if(name===collection) c[op]=async()=>{throw new Error('synthetic abort')};
      return c;
    };
    try { await h.write(a,'',input).expect(500); } finally { db.collection=original; }
    assert.equal(await h.db.collection('products').countDocuments(),0);
    assert.equal(await h.db.collection('auditLogs').countDocuments({domain:'products'}),0);
    assert.equal(await fence(),start);
  }
  const svc=h.app.get(ProductCommandService),run=svc.execute,k=key();
  svc.execute=async function(...args) { await run.apply(this,args); throw new Error('Synthetic lost reply'); };
  try { await h.write(a,'',input,k).expect(500); } finally { svc.execute=run; }
  const receipt=(await h.read(a,'/receipt').set('Product-Receipt-Key',k).expect(200)).body;
  assert.deepEqual((await h.write(a,'',input,k).expect(201)).body,receipt);
  assert.equal(await h.db.collection('auditLogs').countDocuments({action:'product.create'}),1);
  const settings=await h.db.collection('settings').findOne({tenantId:a.tenant._id});
  assert.equal(settings.firstFiscalUseAt,undefined);
  assert(!JSON.stringify(h.logs).includes(k));
  const {receipts}=h.config.products;
  receipts.keys.delete('test');
  await h.write(a,'',input,k).expect(503);
});
test('a paused write cannot outlive logout, reset, outlet or membership changes',async t=>{
  const h=await harness(t);
  for(const event of ['logout','reset','outlet','membership']) {
    const a=await h.account(),authorize=h.sessions.authorizeWrite.bind(h.sessions);
    let enter,release;
    const wait=new Promise(r=>enter=r),resume=new Promise(r=>release=r);
    h.sessions.authorizeWrite=async(...args)=>{enter();await resume;return authorize(...args);};
    const request=h.write(a,'',item()).then(r=>r.status);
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
    assert.equal(await h.db.collection('products').countDocuments({tenantId:a.tenant._id}),0);
  }
});
