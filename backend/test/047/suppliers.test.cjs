'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomBytes,randomUUID}=require('node:crypto');
const {mongo}=require('mongoose');
const {harness,base,minimal,registered,balance,paise,key,indiaDay}=require('./helpers.cjs');
const {oid}=require('../016/helpers.cjs');
const {syntheticGstin}=require('../../../test-support/gstin.cjs');
const {RecoveryService}=require('../../dist/modules/auth/recovery.service');
const {DeliveryEncryption}=require('../../dist/modules/auth/security');
const {SuppliersController}=require('../../dist/modules/suppliers/suppliers.controller');
const {SupplierCommandService}=require('../../dist/modules/suppliers/supplier-command.service');
const {SupplierRepository}=require('../../dist/modules/suppliers/supplier.repository');
const {confirmation}=require('../../dist/modules/suppliers/supplier-security');
const {command}=require('../../dist/modules/suppliers/supplier.dto');
const {PROTECTED_POLICY,Permission}=require('../../dist/common/authorization-policy');
const {readConfig}=require('../../dist/config/config');
const {testEnv}=require('../config-fixture.cjs');
const {keys}=require('./helpers.cjs');
const address={country:'IN',line1:'Hidden address',city:'Example',stateCode:'33'};
const mill=registered('  Sri Mill ',{phone:'98765 43210',email:'Named@Example.test',address,paymentDays:0,notes:'sensitive note'});
const statuses=rows=>rows.map(r=>r.status).sort();
const clean=(value,extra=[])=>{
  const data=JSON.stringify(value).toLowerCase();
  for(const marker of [mill.gstin,mill.phone,mill.email,mill.notes,address.line1,...extra]) assert(!data.includes(marker.toLowerCase()),'private data escaped');
};
const refused=async(req,status,code)=>{
  const res=await req;
  assert.equal(res.status,status,JSON.stringify(res.body));
  if(code) assert.equal(res.body.code,code);
  return res;
};

test('each endpoint requires its exact business grant set and keys are independent',()=>{
  const r=Permission.SuppliersRead,w=Permission.SuppliersWrite;
  for(const [method,required] of Object.entries({list:[r],detail:[r],activity:[r],search:[r],review:[r,w],receipt:[r,w],
    create:[w],update:[w],archive:[w],restore:[w]}))
    assert.deepEqual(Reflect.getMetadata(PROTECTED_POLICY,SuppliersController.prototype[method]),{scope:'business',required});
  const env=testEnv(),params=keys();
  assert.equal(readConfig(env).purchases,undefined);
  assert(readConfig({...env,...params}).purchases);
  for(const change of [{PURCHASES_CURSOR_KEY:undefined},{PURCHASES_REVIEW_KEY:params.PURCHASES_CURSOR_KEY},{PURCHASES_CURSOR_KEY:env.JWT_SIGNING_KEY},
    {PURCHASES_ACTIVE_KID:undefined,PURCHASES_RECEIPT_KEYRING:undefined}]) assert.throws(()=>readConfig({...env,...params,...change}));
});
test('fields normalize, and registration rules apply to the resulting supplier',()=>{
  const create=v=>command('create',v).changes, tax=syntheticGstin('33');
  assert.deepEqual(create(mill),{name:'Sri Mill',registrationType:'regular',gstin:tax,stateCode:'33',phone:'98765 43210',email:'Named@example.test',address,paymentDays:0,notes:'sensitive note'});
  assert.equal(create(registered('A',{registrationType:'composition',gstin:tax.toLowerCase()})).gstin,tax);
  assert.equal(create(minimal('A',{stateCode:'07',address:{...address,stateCode:'07'}})).stateCode,'07');
  for(const bad of [{name:''},{name:'a'.repeat(201)},{registrationType:'other'},{registrationType:'composition'},{registrationType:'regular',gstin:tax},{gstin:tax},
    {stateCode:'25'},{phone:'12'},{email:'none'},{paymentDays:366},{paymentDays:-1},{paymentDays:'3'},{paymentDays:null},{notes:'a'.repeat(2001)},{address:{}},{address:{...address,extra:1}},
    {address:{...address,postalCode:'000001'}},{stateCode:'07',address},{creditDays:3},{billingAddress:address},{outstandingMinor:'0'},{active:true},{tenantId:'x'},{version:1}])
    assert.throws(()=>create(minimal('A',bad)),JSON.stringify(bad));
  assert.throws(()=>create(registered('A',{stateCode:'07'})));
  assert.throws(()=>command('update',{version:1},'0'.repeat(24)));
});
test('a supplier can be added, read, edited, archived and restored, privately and once',async t=>{
  const h=await harness(t),a=await h.account(true),b=await h.account(),pending=await h.account(false,false),read=h.suppliers;
  await read(null).expect(401);
  await read(pending).expect(403);
  await read(a).set('Origin','https://foreign.example.test').expect(403);
  for(const header of ['X-Tenant-Id','X-Outlet-Id']) await read(a).set(header,String(b.tenant._id)).expect(400);
  await read(a,'',{tenantId:String(a.tenant._id)}).expect(400);
  await h.supplierWrite(a,'',{...mill,notes:'a'.repeat(33000)}).expect(413);
  await h.supplierPost(a,'',mill).expect(400);
  await h.send(a,'post',base).type('text').send('x').expect(415);
  const k=key(),r=(await h.supplierWrite(a,'',mill,k).expect(201)).body,path='/'+r.resultId;
  assert.deepEqual(r,{resultId:r.resultId,version:1,changed:true});
  const detail=(await read(a,path).expect(200).expect('Cache-Control','private, no-store')).body;
  assert.equal(detail.name,'Sri Mill');
  assert.deepEqual([detail.paymentDays,detail.outstandingMinor,detail.overdueMinor],[0,'0','0']);
  for(const field of ['tenantId','nameKey','createdBy','purchaseFence']) assert(!(field in detail));
  for(const req of [read(b,path),read(b,path+'/activity'),h.supplierWrite(b,path,{version:1,name:'Other'}),h.supplierWrite(b,path+'/archive',{version:1}),
    h.supplierWrite(b,path+'/restore',{version:1}),read(b,'/receipt').set('Supplier-Receipt-Key',k),h.supplierReview(b,'update',{version:1,name:'X'},key(),r.resultId)]) await req.expect(404);
  assert.deepEqual((await read(b).expect(200)).body,{items:[]});
  assert.equal((await h.supplierReview(b,'create',mill,key()).expect(200)).body.level,'none');
  assert.deepEqual((await read(a,'/receipt').set('Supplier-Receipt-Key',k).expect(200)).body,r);
  await refused(h.supplierWrite(a,'',minimal('Other'),k),409,'IDEMPOTENCY_CONFLICT');
  assert.deepEqual((await h.supplierWrite(a,path,{version:1,paymentDays:0}).expect(200)).body,{resultId:r.resultId,version:1,changed:false});
  await h.supplierWrite(a,path,{version:1,registrationType:'unregistered'}).expect(422);
  await h.supplierWrite(a,path,{version:1,registrationType:'unregistered',gstin:null,address:null,paymentDays:30}).expect(200);
  await refused(h.supplierWrite(a,path,{version:1,name:'Late'}),409,'STALE_VERSION');
  const changed=(await read(a,path).expect(200)).body;
  assert.deepEqual([changed.version,changed.gstin,changed.address,changed.paymentDays],[2,undefined,undefined,30]);
  await h.supplierWrite(a,path+'/archive',{version:2}).expect(200);
  await refused(h.supplierWrite(a,path,{version:3,name:'Other'}),409,'SUPPLIER_STATE_CONFLICT');
  assert.equal((await read(a)).body.items.length,0);
  assert.equal((await read(a,'',{status:'archived'})).body.items.length,1);
  assert.deepEqual(statuses(await Promise.all([0,1].map(()=>h.supplierWrite(a,path+'/restore',{version:3})))),[200,409]);
  assert.deepEqual((await h.supplierWrite(a,'',mill,k).expect(201)).body,r);
  const logs=(await read(a,path+'/activity').expect(200)).body.items;
  assert.deepEqual(logs.map(e=>[e.action,e.version]),[['supplier.restore',4],['supplier.archive',3],['supplier.update',2],['supplier.create',1]]);
  const stored=await Promise.all([h.db.collection('auditLogs').find({domain:'suppliers'}).toArray(),h.db.collection('idempotencyKeys').find({operation:'suppliers.v1'}).toArray()]);
  clean([logs,stored,(await read(a)).body,h.logs]);
  assert(!JSON.stringify(h.logs).includes(k));
  await h.send(a,'delete',base+path).expect(404);
  assert.deepEqual((await read(a,path+'/transactions').expect(200)).body,{items:[]});
  // Suppliers alone never lock the GST registration.
  assert.equal((await h.db.collection('settings').findOne({tenantId:a.tenant._id})).firstFiscalUseAt,undefined);
  await h.db.collection('memberships').updateOne({tenantId:a.tenant._id},{$set:{status:'disabled'}});
  await read(a).expect(401);
  await read(b).expect(200);
});
test('composition suppliers are ordinary active records',async t=>{
  const h=await harness(t),a=await h.account(),path=await h.supplier(a,registered('Small Mill',{registrationType:'composition'}));
  await h.supplierWrite(a,path,{version:1,paymentDays:7}).expect(200);
  assert.equal((await h.suppliers(a,'',{registrationType:'composition'}).expect(200)).body.items.length,1);
  await h.supplierWrite(a,path+'/archive',{version:2}).expect(200);
  await h.supplierWrite(a,path+'/restore',{version:3}).expect(200);
});
test('duplicate review binds the exact request and never crosses into customers',async t=>{
  const h=await harness(t),a=await h.account(),b=await h.account(true);
  // The same party can be a buyer and a supplier without a warning.
  await h.send(a,'post','/api/v1/customers').set('Idempotency-Key',key()).send(minimal('Sri Mill',{phone:'98765 43210'})).expect(201);
  const first=await h.supplier(a,mill), id=first.slice(1);
  for(const [field,value] of [['email','Named@EXAMPLE.test'],['phone','+919876543210'],['name','SRI  MILL']]) {
    const review=(await h.supplierReview(a,'create',{...minimal('Different'),[field]:value},key()).expect(200)).body;
    assert.deepEqual([review.level,review.matches[0].fields],['warning',[field]]);
    clean(review);
  }
  const k=key(),review=async()=>(await h.supplierReview(a,'create',mill,k).expect(200)).body, initial=await review();
  assert.equal(initial.level,'strong');
  assert.deepEqual(initial.matches[0].fields,['gstin','phone','email','name']);
  const proof=initial.confirmation;
  for(const req of [h.supplierWrite(a,'',mill,k),h.supplierWrite(a,'',{...mill,paymentDays:1},k,proof),h.supplierWrite(a,'',mill,key(),proof),
    h.supplierWrite(b,'',mill,k,proof),h.supplierWrite(a,'',mill,k,'A'.repeat(54))]) clean((await refused(req,409,'DUPLICATE_REVIEW_REQUIRED')).body);
  await h.supplierWrite(a,first+'/archive',{version:1}).expect(200);
  await refused(h.supplierWrite(a,'',mill,k,proof),409,'DUPLICATE_REVIEW_REQUIRED');
  const repo=h.app.get(SupplierRepository),service=h.app.get(SupplierCommandService);
  const {binding}=await repo.run(a.actor,'both',s=>service.prepare(s,command('create',mill),k));
  await refused(h.supplierWrite(a,'',mill,k,confirmation(h.config.purchases.review,binding,Date.now()-10)),409,'DUPLICATE_REVIEW_REQUIRED');
  const fresh=(await review()).confirmation, made=(await h.supplierWrite(a,'',mill,k,fresh).expect(201)).body;
  assert.deepEqual((await h.supplierWrite(a,'',mill,k,fresh).expect(201)).body,made);
  const rk=key(),input={version:2};
  await refused(h.supplierWrite(a,first+'/restore',input,rk),409,'DUPLICATE_REVIEW_REQUIRED');
  await h.supplierWrite(a,first+'/restore',input,rk,(await h.supplierReview(a,'restore',input,rk,id).expect(200)).body.confirmation).expect(200);
  assert.equal(await h.db.collection('auditLogs').countDocuments({action:'supplier.duplicateOverride'}),2);
  // Editing something else does not ask again.
  await h.supplierWrite(a,first,{version:3,notes:null}).expect(200);
  // A retained old key still resolves the command. A missing one fails closed.
  const {receipts}=h.config.purchases;
  receipts.active='next';
  receipts.keys.set('next',randomBytes(32));
  assert.deepEqual((await h.supplierWrite(a,'',mill,k,fresh).expect(201)).body,made);
  receipts.keys.delete('test');
  await h.supplierWrite(a,'',mill,k,fresh).expect(503);
});
test('simultaneous requests, failed writes and lost replies leave one supplier',async t=>{
  const h=await harness(t),a=await h.account(),k=key(),count=(name,filter={})=>h.db.collection(name).countDocuments(filter);
  for(const [collection,op] of [['auditLogs','insertMany'],['idempotencyKeys','insertOne']]) {
    const db=h.connection.db,original=db.collection;
    db.collection=function(name,...args) {
      const result=original.call(this,name,...args);
      if(name===collection) result[op]=async()=>{throw new Error('synthetic abort')};
      return result;
    };
    try { await h.supplierWrite(a,'',mill).expect(500); } finally {db.collection=original;}
    assert.deepEqual([await count('suppliers'),await count('auditLogs',{domain:'suppliers'}),await count('idempotencyKeys',{operation:'suppliers.v1'})],[0,0,0]);
  }
  const pair=await Promise.all([0,1].map(()=>h.supplierWrite(a,'',mill,k)));
  assert.deepEqual(statuses(pair),[201,201]);
  assert.deepEqual(pair[0].body,pair[1].body);
  assert.deepEqual(statuses(await Promise.all([0,1].map(()=>h.supplierWrite(a,'',minimal('Twin'))))),[201,409]);
  const path='/'+pair[0].body.resultId;
  assert.deepEqual(statuses(await Promise.all([1,2].map(paymentDays=>h.supplierWrite(a,path,{version:1,paymentDays})))),[200,409]);
  assert.deepEqual(statuses(await Promise.all([h.supplierWrite(a,path,{version:2,name:'next'}),h.supplierWrite(a,path+'/archive',{version:2})])),[200,409]);
  const service=h.app.get(SupplierCommandService),run=service.execute,lost=key(),input=minimal('Lost reply');
  service.execute=async function(...args) { await run.apply(this,args); throw new Error('Synthetic response failure'); };
  try { clean((await h.supplierWrite(a,'',input,lost).expect(500)).body,[input.name,lost]); } finally {service.execute=run;}
  const receipt=(await h.suppliers(a,'/receipt').set('Supplier-Receipt-Key',lost).expect(200)).body;
  assert.deepEqual((await h.supplierWrite(a,'',input,lost).expect(201)).body,receipt);
  assert.equal(await count('suppliers'),3);
  clean(h.logs);
});
test('a paused write cannot outlive logout, reset, outlet disablement or membership removal',async t=>{
  const h=await harness(t);
  for(const event of ['logout','reset','outlet','membership']) {
    const a=await h.account(),authorize=h.sessions.authorizeWrite.bind(h.sessions);
    let enter,release;
    const wait=new Promise(resolve=>enter=resolve),resume=new Promise(resolve=>release=resolve);
    h.sessions.authorizeWrite=async(...args)=>{enter();await resume;return authorize(...args)};
    const request=h.supplierWrite(a,'',minimal('Blocked')).then(r=>r.status);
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
    } finally {release();}
    assert.equal(await request,401);
    assert.equal(await h.db.collection('suppliers').countDocuments({tenantId:a.tenant._id}),0);
  }
});
test('pages are complete, ordered and bound to their owner and filters',async t=>{
  const h=await harness(t),a=await h.account(true),b=await h.account(),ids=[];
  for(let i=0;i<4;i++) {
    const k=key(),body=minimal('Same sample'),proof=(await h.supplierReview(a,'create',body,k)).body.confirmation;
    ids.push((await h.supplierWrite(a,'',body,k,proof).expect(201)).body.resultId);
  }
  const extra=(await h.supplier(a,registered('Other',{phone:'98765 43210'}))).slice(1);
  const q={limit:2,registrationType:'unregistered'},list=(query,actor=a)=>h.suppliers(actor,'',query),search=body=>h.supplierPost(a,'/search',body);
  const first=(await list(q).expect(200)).body,cursor=first.nextCursor,next=(await list({...q,cursor}).expect(200)).body;
  assert.deepEqual([...first.items,...next.items].map(x=>x.id),ids);
  assert(!next.nextCursor);
  await list({...q,cursor},b).expect(400);
  for(const change of [{limit:1},{sort:'nameDesc'},{status:'archived'},{cursor:cursor+'x'}]) await list({...q,cursor,...change}).expect(400);
  for(const query of [{limit:0},{limit:101},{status:'all'},{sort:'idAsc'},{name:'x'}]) await list(query).expect(400);
  const prefix={mode:'name',term:'SaMe',sort:'nameDesc',limit:2},page=(await search(prefix).expect(200)).body;
  assert.deepEqual([...page.items,...(await search({...prefix,cursor:page.nextCursor}).expect(200)).body.items].map(x=>x.id),ids.toReversed());
  await search({...prefix,term:'Other',cursor:page.nextCursor}).expect(400);
  for(const query of [{mode:'gstin',term:mill.gstin},{mode:'phone',term:'+919876543210'}]) {
    const result=(await search(query).expect(200)).body;
    assert.deepEqual(result.items.map(x=>x.id),[extra]);
    clean(result);
  }
  assert.deepEqual((await search({mode:'name',term:'.*'}).expect(200)).body.items,[]);
  const history=(await h.suppliers(a,'/'+ids[1]+'/activity',{limit:1}).expect(200)).body;
  assert.equal((await h.suppliers(a,'/'+ids[1]+'/activity',{limit:1,cursor:history.nextCursor}).expect(200)).body.items.length,1);
  await h.suppliers(a,'/'+ids[0]+'/activity',{limit:1,cursor:history.nextCursor}).expect(400);
  // Issue an old cursor. Moving the clock forward instead makes Mongoose treat a live connection as stale.
  const original=Date.now,filter={limit:'2',registrationType:'unregistered'};
  let stale;
  Date.now=()=>original()-901000;
  try { stale=(await h.app.get(require('../../dist/modules/suppliers/supplier-query.service').SupplierQueryService).list(a.actor,filter)).nextCursor; }
  finally { Date.now=original; }
  assert(stale);
  await h.suppliers(a,'',{...filter,cursor}).expect(200);
  await h.suppliers(a,'',{...filter,cursor:stale}).expect(400);
  h.config.rates.supplierRead.limit=1;
  h.config.rates.supplierWrite.limit=1;
  const c=await h.account();
  await list({},c).expect(200);
  await list({},c).expect(429);
  await h.supplierWrite(c,'',minimal('Probe')).expect(201);
  await h.supplierWrite(c,'',minimal('Again')).expect(429);
});
test('amounts owed and overdue are exact, per supplier, shop and India day',async t=>{
  const h=await harness(t),a=await h.account(),b=await h.account(true),today=indiaDay();
  const outlet=async o=>({tenantId:o.tenant._id,outletId:(await h.db.collection('outlets').findOne({tenantId:o.tenant._id}))._id});
  const A=await outlet(a),B=await outlet(b),one=new mongo.ObjectId((await h.supplier(a,minimal('One'))).slice(1)),two=new mongo.ObjectId((await h.supplier(a,minimal('Two'))).slice(1));
  const past={documentDate:'2026-01-01',lastEventDate:'2026-01-01'};
  await h.db.collection('documentBalances').insertMany([
    balance(A,one,100000,{...past,dueDate:'2026-01-31'}),balance(A,one,5000,{...past,dueDate:today}),balance(A,one,700,past),
    balance(A,one,900,{...past,dueDate:'2026-01-31',settledMinor:paise(900),outstandingMinor:paise(0),open:false}),
    balance(A,two,999999999999999,past),balance(A,two,999999999999999,past),balance(A,two,1,past),
    ...Array.from({length:10},()=>balance(A,two,999999999999999,past)),
    balance({...A,outletId:oid()},one,123,past),balance(B,one,456,past),
  ]);
  const rows=(await h.suppliers(a).expect(200)).body.items;
  assert.deepEqual(rows.map(r=>[r.name,r.outstandingMinor,r.overdueMinor]),[['One','105700','100000'],['Two','11999999999999989','0']]);
  assert.deepEqual([(await h.suppliers(a,'/'+one)).body.outstandingMinor,(await h.suppliers(a,'/'+two)).body.outstandingMinor],['105700','11999999999999989']);
  // An archived supplier still shows what is owed.
  await h.supplierWrite(a,'/'+one+'/archive',{version:1}).expect(200);
  assert.equal((await h.suppliers(a,'',{status:'archived'})).body.items[0].outstandingMinor,'105700');
  const plan=await h.db.collection('documentBalances').find({...A,sourceType:'purchase',partyId:{$in:[one]},open:true},
    {projection:{_id:0,partyId:1,outstandingMinor:1,dueDate:1}}).hint('pu010_party').explain('executionStats');
  assert.equal(plan.executionStats.totalDocsExamined,0);
});
test('lists, searches and duplicate checks stay on their indexes with 1,000 suppliers',async t=>{
  const h=await harness(t),a=await h.account(),{listPlan,directory}=require('../../dist/common/party');
  const at=new Date(),tenantId=a.tenant._id,tax=syntheticGstin('33'),owner={createdAt:at,updatedAt:at,createdBy:a.user._id,updatedBy:a.user._id};
  await h.db.collection('suppliers').insertMany(Array.from({length:1000},(_,i)=>{
    const n=String(i).padStart(4,'0');
    return {_id:oid(),tenantId,name:'Mill '+n,nameKey:'mill '+n,...(i%2?{registrationType:'regular',gstin:tax,stateCode:'33'}:{registrationType:'unregistered'}),
      phone:'+91987654'+n,phoneKey:'+91987654'+n,active:true,version:1,...owner};
  }));
  const walk=plan=>[plan.stage,...[plan.inputStage,...(plan.inputStages??[])].filter(Boolean).flatMap(walk)];
  for(const [raw,index,most] of [[{limit:'25'},'pu010_browse',26],[{limit:'25',sort:'nameDesc'},'pu010_browse',26],[{limit:'25',registrationType:'regular'},'pu010_registration',26],
    [{mode:'name',term:'Mill 05',limit:25,sort:'nameAsc'},'pu010_browse',26],[{mode:'phone',term:'9876540500',limit:25},'pu010_phone',1],[{mode:'gstin',term:tax,limit:25},'pu010_gstin',26]]) {
    const d=directory(raw,!!raw.mode),{filter,sort,hint}=listPlan('pu010_',tenantId,d);
    assert.equal(hint,index);
    const {executionStats:s}=await h.db.collection('suppliers').find(filter,{hint}).sort(sort).limit(d.limit+1).explain('executionStats');
    assert(s.nReturned>0 && s.totalDocsExamined<=most && s.totalKeysExamined<=most+1,JSON.stringify([raw,s.nReturned,s.totalDocsExamined,s.totalKeysExamined]));
    assert(!walk(s.executionStages).some(x=>['SORT','COLLSCAN'].includes(x)),JSON.stringify(raw));
  }
  const review=(await h.supplierReview(a,'create',registered('Another'),key()).expect(200)).body;
  assert.deepEqual([review.level,review.matches.length,review.more],['strong',10,true]);
});
