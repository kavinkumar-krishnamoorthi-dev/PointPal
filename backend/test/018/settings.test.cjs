const {test}=require('node:test');
const assert=require('node:assert/strict');
const {Types}=require('mongoose');
const {setup,base,key,profile}=require('../017/helpers.cjs');
const {syntheticGstin}=require('../../../test-support/gstin.cjs');
const {indiaDay}=require('../../dist/modules/settings/tax-rate.service');
const {SettingsRepository}=require('../../dist/modules/settings/settings.repository');
const {ReceiptService}=require('../../dist/modules/settings/receipt.service');
const {SettingsAuditService}=require('../../dist/modules/settings/audit.service');
const {reserveFiscalUse}=require('../../dist/modules/settings/fiscal-use');
const financial=(version,changes)=>({version,section:'financial',changes});
const reg=(v,gstin,stateCode='33')=>({
  section:'registration',version:v.version,outletVersion:v.outlet.version,
  changes:{registrationType:gstin?'regular':'unregistered',...(gstin?{gstin}:{}),
    address:{...v.profile.address,stateCode},outletAddress:{...v.outlet.address,stateCode}},
});
const indiaPlus=n=>indiaDay(new Date(Date.now()+n*86400000));
const category=(version,days=0)=>({version,categoryName:'Synthetic',treatment:'taxable',
  rate:'5.100000',sourceRef:'Fixture',effectiveFrom:indiaPlus(days)});
const scope=a=>({tenantId:a.tenant._id});
const view=async(h,a)=>(await h.get(a).expect(200)).body;
const rates=base+'/tax-rates';
async function harness(t) {
  const h=await setup(t);
  const grant=async(a,v,purpose='registration')=>(await h.verify(a,v.version,purpose).expect(200)).body.grant;
  const submit=(a,c,g,k=key())=>h.change(a,c,k).set('Settings-Grant',g);
  const post=(a,c,k=key())=>h.send(a,'post',rates).set('Idempotency-Key',k).send(c);
  const retire=(a,id,c,k=key())=>h.send(a,'patch',rates+'/'+id).set('Idempotency-Key',k).send(c);
  const list=(a,q={})=>h.send(a,'get',rates).query(q);
  const events=a=>h.db.collection('auditLogs').find({...scope(a),domain:'settings'}).toArray();
  const saved=a=>h.db.collection('settings').findOne(scope(a));
  const receipts=a=>h.db.collection('idempotencyKeys').countDocuments(scope(a));
  const pending=a=>h.db.collection('refreshSessions').countDocuments({...scope(a),settingsGrant:{$exists:true}});
  return {...h,grant,submit,post,retire,list,events,saved,receipts,pending};
}

test('regular registration, same-entity correction, state move and deregistration keep history and redact GSTIN',async t=>{
  const h=await harness(t),a=await h.account(),b=await h.account(true);
  let v=await view(h,a);
  assert.equal(v.registrationType,'unregistered');
  assert.equal((await view(h,b)).registrationType,'regular');
  const first=reg(v,syntheticGstin('33')),k=key();
  const g=await h.grant(a,v);
  const receipt=(await h.submit(a,first,g,k).expect(200)).body;
  assert.deepEqual(receipt,{changed:true,version:v.version+1,outletVersion:v.outlet.version});
  assert.deepEqual((await h.change(a,first,k).expect(200)).body,receipt);
  assert.equal(await h.pending(a),0);
  v=await view(h,a);
  assert.equal(v.gstinPresent,true);
  assert(!JSON.stringify(v).includes(first.changes.gstin));
  const corrected=syntheticGstin('33').slice(0,-1)+'1';
  await h.submit(a,reg(v,corrected),g).expect(403);
  const proof=await h.grant(a,v);
  await h.submit(a,reg(v,corrected.replace('X','Y')),proof).expect(409);
  await h.submit(a,reg(v,corrected),proof).expect(200);
  assert.equal((await h.saved(a)).gstin,corrected);
  v=await view(h,a);
  const move=reg(v,syntheticGstin('07'),'07');
  const moved=(await h.submit(a,move,await h.grant(a,v)).expect(200)).body;
  assert.equal(moved.outletVersion,v.outlet.version+1);
  v=await view(h,a);
  assert.equal(v.profile.address.stateCode,'07');
  assert.equal(v.outlet.address.stateCode,'07');
  await h.change(a,financial(v.version,{priceMode:'inclusive'})).expect(200);
  await h.post(a,category(v.version+1)).expect(201);
  v=await view(h,a);
  await h.submit(a,reg(v,null,'07'),await h.grant(a,v)).expect(200);
  const saved=await h.saved(a);
  assert.equal(saved.registrationRevision,5);
  assert(!('priceMode' in saved || 'gstin' in saved));
  assert.equal((await h.list(a).expect(200)).body.items.length,1);
  await h.post(a,category(saved.version)).expect(422);
  assert.equal((await h.saved(b)).registrationType,'regular');
  const history=(await h.audit(a,{action:'settings.registration.change'}).expect(200)).body;
  assert.equal(history.items.length,4);
  const events=await h.events(a);
  assert.equal(events.filter(e=>e.action==='settings.outlet.update').length,1);
  assert.equal(events.filter(e=>e.action==='settings.financial.update').length,2);
  for(const secret of [g,corrected,first.changes.gstin,move.changes.gstin])
    assert(!JSON.stringify([events,history,h.logs]).includes(secret));
});

test('registration grants bind scope, purpose, expiration, outlet and Settings versions including no-op',async t=>{
  const h=await harness(t),a=await h.account(),b=await h.account();
  const v=await view(h,a),c=reg(v,syntheticGstin('33'));
  await h.change(a,c).expect(403).expect(r=>assert.equal(r.body.code,'RECENT_PASSWORD_REQUIRED'));
  await h.submit(a,c,await h.grant(a,v,'payment')).expect(403);
  const expired=await h.grant(a,v);
  await h.db.collection('refreshSessions').updateOne({...scope(a),settingsGrant:{$exists:true}},
    {$set:{'settingsGrant.issuedAt':new Date(Date.now()-60000),'settingsGrant.expiresAt':new Date(Date.now()-1)}});
  await h.submit(a,c,expired).expect(403);
  const g=await h.grant(a,v);
  await h.submit(b,c,g).expect(403);
  await h.submit(a,{...c,outletVersion:v.outlet.version+1},g).expect(409);
  await h.submit(a,{...c,version:v.version+1},g).expect(409);
  assert.equal(await h.pending(a),1);
  const noop=reg(v);
  assert.equal((await h.submit(a,noop,g).expect(200)).body.changed,false);
  await h.submit(a,c,g).expect(403);
  assert.equal(await h.pending(a),0);
  assert.equal((await h.events(a)).length,0);
  assert.equal(await h.receipts(a),1);
  assert.equal((await view(h,a)).version,v.version);
});

test('each relevant tenant history blocks the protected change and rolls back consumption',async t=>{
  const h=await harness(t),a=await h.account(),b=await h.account();
  const v=await view(h,a),c=reg(v,syntheticGstin('33')),g=await h.grant(a,v);
  const fixtures=[
    ['invoices',{status:'draft'}],['invoices',{status:'voided'}],['creditNotes',{}],['purchases',{}],
    ['purchaseReturns',{}],['expenses',{}],['payments',{}],['supplierPayments',{}],
    ['counters',{lastNumber:1,documentType:'invoice'}],['counters',{lastNumber:2,documentType:'other'}],
    ['products',{taxCategoryId:new Types.ObjectId()}],['stockMovements',{kind:'opening'}],
    ['stockAdjustments',{}],['stockBalances',{sequence:1}],['documentBalances',{}],
  ];
  // Isolated synthetic records only, never invoke a posting service.
  for(const [name,fields] of fixtures){
    const coll=h.db.collection(name);
    const {insertedId}=await coll.insertOne({...scope(a),outletId:new Types.ObjectId(),...fields});
    assert.equal((await view(h,a)).registrationLocked,true,name);
    await h.submit(a,c,g).expect(409);
    assert.equal(await h.pending(a),1);
    await coll.deleteOne({...scope(a),_id:insertedId});
  }
  assert.equal((await h.events(a)).length,0);
  assert.equal(await h.receipts(a),0);
  assert.equal((await h.saved(a)).version,v.version);
  await h.db.collection('invoices').insertOne({...scope(b),status:'issued'});
  await h.db.collection('counters').insertOne({...scope(a),documentType:'invoice',lastNumber:0});
  await h.submit(a,c,g).expect(200);
});

test('financial defaults, no-op, authorization, scope rejection and lost-response recovery',async t=>{
  const h=await harness(t),a=await h.account(),b=await h.account(),pending=await h.account(false,false);
  const v=await view(h,a),k=key();
  const command=financial(v.version,{dateFormat:'YYYY-MM-DD',indianGrouping:false,defaultPriceTier:'wholesale'});
  await h.change(a,financial(v.version,{priceMode:'exclusive'})).expect(422);
  await h.change(a,financial(v.version,{currency:'USD'})).expect(400);
  await h.change(a,financial(v.version,{dateFormat:'invalid'})).expect(400);
  await h.change(a,financial(v.version,{tenantId:b.actor.tenantId})).expect(400);
  await h.change(pending,command).expect(403);
  await h.change(a,command).set('Origin','https://example.invalid').expect(403);
  const no=(await h.change(a,financial(v.version,v.financial)).expect(200)).body;
  assert.deepEqual(no,{version:v.version,changed:false});
  const r=(await h.change(a,command,k).expect(200)).body;
  assert.deepEqual((await h.change(a,command,k).expect(200)).body,r);
  assert.deepEqual((await h.get(a,k)).body.receipt,r);
  await h.change(a,command).expect(409);
  const next=await view(h,a);
  assert.deepEqual(next.financial,command.changes);
  assert.equal(next.timezone,'Asia/Kolkata');
  assert.equal(next.currency,'INR');
  assert.deepEqual((await view(h,b)).financial,v.financial);
  assert.deepEqual((await h.events(a)).map(e=>e.action),['settings.financial.update']);
});

test('tax intervals, Decimal128, scheduled and retired status, immutable receipts and scoped references',async t=>{
  const h=await harness(t),a=await h.account(true),b=await h.account(true);
  const v=(await view(h,a)).version,k=key(),first=category(v);
  assert.deepEqual((await h.list(a).expect(200)).body,{version:v,items:[]});
  await h.post(a,category(v,-1)).expect(422);
  await h.post(a,{...first,rate:'-1'}).expect(400);
  await h.post(a,{...first,rate:'0'}).expect(422);
  const r=(await h.post(a,first,k).expect(201)).body;
  assert.deepEqual((await h.post(a,{...first,rate:'5.1'},k).expect(201)).body,r);
  assert.deepEqual((await h.get(a,k)).body.receipt,r);
  await h.post(a,{...first,rate:'1'},k).expect(409);
  const rows=h.db.collection('taxRates'),id=new Types.ObjectId(r.resultId);
  const stored=await rows.findOne({...scope(a),_id:id});
  assert.equal(stored.rate._bsontype,'Decimal128');
  assert.equal(stored.rate.toString(),'5.1');
  const ref={...scope(a),taxCategoryId:stored.categoryId,skuNormalized:'SYNTHETIC'};
  const product=await h.db.collection('products').insertOne(ref);
  const next={version:v+1,categoryId:String(stored.categoryId),rateVersion:1,
    sourceRef:'Review',treatment:'nil',rate:'0',effectiveFrom:indiaPlus(2)};
  await h.post(b,{...next,version:v}).expect(404);
  await h.retire(b,r.resultId,{version:v,rateVersion:1,effectiveTo:indiaPlus(3)}).expect(404);
  await h.post(a,{...next,effectiveFrom:first.effectiveFrom}).expect(409);
  await h.post(a,{...next,rateVersion:2}).expect(409);
  const successor=(await h.post(a,next).expect(201)).body;
  assert.notEqual(successor.resultId,r.resultId);
  const previous=await rows.findOne({_id:id});
  assert.equal(previous.effectiveTo,next.effectiveFrom);
  assert.equal(previous.version,2);
  assert.equal(previous.rate.toString(),'5.1');
  assert.equal((await h.list(a,{status:'scheduled'})).body.items[0].id,successor.resultId);
  const boundary=(await h.list(a,{asOf:next.effectiveFrom,categoryId:next.categoryId}).expect(200)).body.items;
  assert.deepEqual(boundary.map(i=>[i.status,i.rate]),[['active','0'],['inactive','5.1']]);
  const stop={version:v+2,rateVersion:1,effectiveTo:indiaPlus(4)},rk=key();
  await h.retire(a,successor.resultId,{...stop,effectiveTo:next.effectiveFrom}).expect(409);
  await h.retire(a,successor.resultId,{...stop,rateVersion:42}).expect(409);
  const result=(await h.retire(a,successor.resultId,stop,rk).expect(200)).body;
  assert.deepEqual(result,{version:v+3,rateVersion:2,resultId:successor.resultId,changed:true});
  assert.deepEqual((await h.retire(a,successor.resultId,stop,rk).expect(200)).body,result);
  await h.retire(a,r.resultId,stop,rk).expect(409);
  await h.retire(a,successor.resultId,{...stop,version:v+3,rateVersion:2}).expect(409);
  await h.post(a,{...next,version:v+3,rateVersion:2,effectiveFrom:indiaPlus(6)}).expect(409);
  assert.equal((await h.list(a,{asOf:stop.effectiveTo,status:'inactive'})).body.items.length,2);
  assert.equal((await h.list(b)).body.items.length,0);
  assert.equal((await rows.countDocuments(scope(a))),2);
  assert(await h.db.collection('products').findOne({...ref,_id:product.insertedId}));
  assert.equal(await h.receipts(a),3);
  const events=await h.events(a);
  assert.equal(events.length,6);
  assert.equal(events.filter(e=>e.targetType==='settings'&&e.action==='settings.tax.update').length,3);
  for(const action of ['create','supersede','retire']){
    const event='settings.tax.'+action;
    assert.equal((await h.audit(a,{action:event}).expect(200)).body.items.length,1);
    assert(events.some(e=>e.action===event&&e.targetType==='taxRate'&&e.actorId.equals(a.user._id)&&e.correlationId));
  }
});

test('rate cursors seek within effective dates and reject changed filters, tampering and other tenants',async t=>{
  const h=await harness(t),a=await h.account(true),b=await h.account(true);
  const v=(await view(h,a)).version;
  for(const [i,days] of [2,2,1,0].entries())
    await h.post(a,{...category(v+i,days),categoryName:'Category '+i}).expect(201);
  const all=(await h.list(a).expect(200)).body.items;
  assert.deepEqual(all.map(r=>r.effectiveFrom),[2,2,1,0].map(indiaPlus));
  assert(all[0].id>all[1].id);
  const query={asOf:indiaPlus(3),status:'active',limit:2};
  const start=(await h.list(a,query).expect(200)).body;
  const cursor=start.nextCursor;
  assert(cursor);
  const end=(await h.list(a,{...query,cursor}).expect(200)).body;
  assert.equal(end.nextCursor,undefined);
  assert.deepEqual([...start.items,...end.items].map(r=>r.id),all.map(r=>r.id));
  await h.list(b,{...query,cursor}).expect(404);
  await h.list(a,{...query,cursor:cursor+'A'}).expect(400);
  await h.list(a,{...query,cursor,asOf:indiaPlus(4)}).expect(400);
  await h.list(a,{...query,cursor,status:'scheduled'}).expect(400);
  await h.list(a,{...query,cursor,categoryId:all[0].categoryId}).expect(400);
  await h.audit(a,{cursor}).expect(400);
  await h.list(a,{tenantId:b.actor.tenantId}).expect(400);
  await h.list().expect(401).expect('Cache-Control','private, no-store');
  await h.post(a,{...category(v+4),tenantId:b.actor.tenantId}).expect(400);
  await h.post(a,category(v+4)).set('X-Outlet-Id','foreign').expect(400);
  await h.post(a,category(v+4)).set('Origin','https://example.invalid').expect(403);
});

test('concurrent creates, retirement and cross-section conflicts leave exactly one change per V',async t=>{
  const h=await harness(t),a=await h.account(true);
  const v=(await view(h,a)).version;
  const race=async (pair,ok)=>{
    const results=await Promise.all(pair);
    assert.deepEqual(results.map(r=>r.status).sort(),[ok,409]);
    return results.find(r=>r.status===ok).body;
  };
  const r=await race([h.post(a,category(v)),h.post(a,category(v))],201);
  const patch={version:v+1,rateVersion:1,effectiveTo:indiaPlus(2)};
  await race([h.retire(a,r.resultId,patch),h.retire(a,r.resultId,patch)],200);
  const financial1=financial(v+2,{indianGrouping:false});
  await race([h.change(a,financial1),h.change(a,financial(v+2,{priceMode:'exclusive'}))],200);
  await race([h.change(a,financial(v+3,{defaultPriceTier:'wholesale'})),h.change(a,profile(v+3,{tradeName:'Other'}))],200);
  const k=key();
  const same=await Promise.all([h.post(a,category(v+4),k),h.post(a,category(v+4),k)]);
  assert.deepEqual(same.map(r=>r.status),[201,201]);
  assert.deepEqual(same[0].body,same[1].body);
  assert.equal((await h.saved(a)).version,v+5);
  assert.equal(await h.db.collection('taxRates').countDocuments(scope(a)),2);
  assert.equal((await h.events(a)).length,8);
  assert.equal(await h.receipts(a),5);
});

test('registration competes for one proof and version across simultaneous updates',async t=>{
  const h=await harness(t),a=await h.account(),v=await view(h,a),g=await h.grant(a,v);
  const results=await Promise.all([h.submit(a,reg(v,syntheticGstin('33')),g),
    h.submit(a,reg(v,syntheticGstin('07'),'07'),g)]);
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
  const saved=await h.saved(a);
  assert.equal(saved.registrationRevision,2);
  assert.equal(saved.version,v.version+1);
  assert.equal(saved.stateCode,(await view(h,a)).outlet.address.stateCode);
  assert.equal((await h.events(a)).filter(e=>e.action==='settings.registration.change').length,1);
  assert.equal(await h.receipts(a),1);
  assert.equal(await h.pending(a),0);
});

test('failure before audit and after receipt rolls back grant, addresses, tax interval, preferences and events',async t=>{
  const h=await harness(t),a=await h.account(true),v=await view(h,a);
  const created=(await h.post(a,category(v.version)).expect(201)).body;
  const next=await view(h,a),g=await h.grant(a,next);
  const rows=h.db.collection('taxRates'),prior=await rows.findOne(scope(a));
  const successor={version:next.version,categoryId:String(prior.categoryId),rateVersion:1,rate:'9',
    treatment:'taxable',sourceRef:'Synthetic',effectiveFrom:indiaPlus(2)};
  for(const [service,method] of [[SettingsAuditService,'append'],[ReceiptService,'record']]){
    const obj=h.app.get(service),original=obj[method].bind(obj);
    obj[method]=async(...args)=>{
      if(method==='record')await original(...args);
      throw new Error('private injected failure');
    };
    try{
      await h.submit(a,reg(next,syntheticGstin('07'),'07'),g).expect(500);
      await h.post(a,successor).expect(500);
      await h.retire(a,created.resultId,{version:next.version,rateVersion:1,effectiveTo:indiaPlus(3)}).expect(500);
      await h.change(a,financial(next.version,{dateFormat:'YYYY-MM-DD'})).expect(500);
    }finally{obj[method]=original;}
    assert.deepEqual(await view(h,a),next);
    assert.equal(await h.pending(a),1);
    assert.equal(await h.receipts(a),1);
    assert.equal((await h.events(a)).length,2);
    assert.deepEqual(await rows.find(scope(a)).toArray(),[prior]);
  }
});

test('fiscal fence rejects a registration loser on snapshot retry and a stale posting after registration wins',async t=>{
  const h=await harness(t),a=await h.account(),b=await h.account();
  const repo=h.app.get(SettingsRepository),revise=repo.revise.bind(repo);
  const owner=await view(h,a),grant=await h.grant(a,owner);
  const touch=(who,version,consume)=>h.client.withSession(session=>session.withTransaction(async()=>{
    const seller=await h.db.collection('settings').findOne(scope(who),{session});
    await reserveFiscalUse({db:h.db,session,seller,...scope(who)},{version,registrationRevision:1,consume});
  }));
  let raced=false;
  repo.revise=async(...args)=>{
    if(!raced){
      raced=true;
      await touch(a,owner.version,true);
    }
    return revise(...args);
  };
  try{await h.submit(a,reg(owner,syntheticGstin('33')),grant).expect(409);}
  finally{repo.revise=revise;}
  const blocked=await h.saved(a);
  assert(raced&&blocked.firstFiscalUseAt);
  assert.equal(blocked.fiscalFence,1);
  assert.equal(blocked.registrationType,'unregistered');
  assert.equal(blocked.version,owner.version);
  assert.equal(await h.pending(a),1);
  assert.equal(await h.receipts(a),0);
  assert.equal((await h.events(a)).length,0);
  const old=await view(h,b);
  await touch(b,old.version,false);
  assert.equal((await h.saved(b)).firstFiscalUseAt,undefined);
  await h.submit(b,reg(old,syntheticGstin('33')),await h.grant(b,old)).expect(200);
  await assert.rejects(touch(b,old.version,true),{status:409});
  const winner=await h.saved(b);
  assert.equal(winner.registrationRevision,2);
  assert.equal(winner.fiscalFence,1);
  assert.equal(winner.firstFiscalUseAt,undefined);
});

test('rate endpoints recheck current account, tenant, membership, onboarding and revocation',async t=>{
  const h=await harness(t),a=await h.account(true),v=await view(h,a);
  const pending=await h.account(false,false);
  await h.list(pending).expect(403);
  for(const [name,match,status] of [
    ['memberships',scope(a),'disabled'],['tenants',{_id:a.tenant._id},'suspended'],['users',{_id:a.user._id},'disabled'],
  ]){
    const coll=h.db.collection(name);
    await coll.updateOne(match,{$set:{status}});
    try{
      const response=await h.post(a,category(v.version));
      assert.equal(response.status,401);
    }finally{await coll.updateOne(match,{$set:{status:'active'}});}
  }
  await h.db.collection('refreshSessions').updateMany(scope(a),{$set:{revokedAt:new Date()}});
  await h.list(a).expect(401);
  await h.post(a,category(v.version)).expect(401);
  assert.equal(await h.receipts(a),0);
  assert.equal((await h.events(a)).length,0);
  assert.equal(await h.db.collection('taxRates').countDocuments(scope(a)),0);
});

test('two successors cannot fork a timeline or leave an overlap after a stale retry',async t=>{
  const h=await harness(t),a=await h.account(true),v=await view(h,a);
  const initial=category(v.version,1);
  await h.post(a,initial).expect(201);
  const page=(await h.list(a)).body,first=page.items[0];
  const next={version:page.version,categoryId:first.categoryId,rateVersion:first.version,
    treatment:'taxable',rate:'0.000001',sourceRef:'Synthetic successor',effectiveFrom:indiaPlus(2)};
  const results=await Promise.all([h.post(a,next),h.post(a,{...next,rate:'100.000000'})]);
  assert.deepEqual(results.map(r=>r.status).sort(),[201,409]);
  const after=(await h.list(a,{categoryId:first.categoryId})).body;
  assert.equal(after.items.length,2);
  const [current,closed]=after.items;
  assert.equal(closed.effectiveTo,current.effectiveFrom);
  assert.equal(closed.version,2);
  assert.equal(current.version,1);
  assert.equal(current.effectiveTo,undefined);
  assert.equal(after.version,page.version+1);
  assert.equal(await h.receipts(a),2);
  assert.equal((await h.events(a)).length,4);
});
