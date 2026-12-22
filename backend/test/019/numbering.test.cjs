const {test}=require('node:test');
const assert=require('node:assert/strict');
const {Types}=require('mongoose');
const {setup,base,key,profile}=require('../017/helpers.cjs');
const {SettingsRepository}=require('../../dist/modules/settings/settings.repository');
const {ReceiptService}=require('../../dist/modules/settings/receipt.service');
const {reserveFiscalUse}=require('../../dist/modules/settings/fiscal-use');
const action='settings.numbering.update';
const scope=a=>({tenantId:a.tenant._id});
const invoice={prefix:'INV',year:'YYZZ',padding:6,separator:'-'};
const credit={prefix:'CN',year:'none',padding:3,separator:''};
const body=(version,changes={})=>({version,invoice,credit,...changes});
const counter=(a,changes={})=>({...scope(a),registrationKey:'old',documentType:'invoice',series:'OLD',
  fiscalYear:'2020',lastNumber:1,version:1,...changes});

async function harness(t){
  const h=await setup(t);
  const view=async a=>(await h.get(a).expect(200)).body;
  const grant=async(a,v,purpose='numbering')=>(await h.verify(a,v,purpose).expect(200)).body.grant;
  const send=a=>h.send(a,'patch',base+'/numbering');
  const edit=(a,c,g,k=key())=>{
    const request=send(a).set('Idempotency-Key',k);
    if(g)request.set('Settings-Grant',g);
    return request.send(c);
  };
  const saved=a=>h.db.collection('settings').findOne(scope(a));
  const events=async a=>(await h.audit(a,{action}).expect(200)).body.items;
  const pending=a=>h.db.collection('refreshSessions').countDocuments({...scope(a),settingsGrant:{$exists:true}});
  const receipts=a=>h.db.collection('idempotencyKeys').countDocuments({...scope(a),operation:'settings.v1'});
  return {...h,view,grant,sendNumbering:send,edit,saved,events,pending,receipts};
}

test('GST owner configures both legacy series, reconciles a lost result and proves a canonical no-op',async t=>{
  const h=await harness(t),a=await h.account(true),b=await h.account();
  const before=await h.view(a),v=before.version,other=await h.saved(b);
  assert.deepEqual(before.invoiceSeries,{prefix:'INV',locked:false});
  assert.deepEqual(before.creditSeries,{prefix:'CN',locked:false});
  const g=await h.grant(a,v),k=key();
  const first=await h.edit(a,body(v,{invoice:{...invoice,prefix:' inv '}}),g,k)
    .expect(200).expect('Cache-Control','private, no-store');
  assert.deepEqual(first.body,{version:v+1,changed:true});
  const updated=await h.view(a);
  assert.deepEqual(updated.invoiceSeries,{...invoice,locked:false});
  assert.deepEqual(updated.creditSeries,{...credit,locked:false});
  assert.equal(updated.registrationLocked,false);
  assert.deepEqual(await h.saved(b),other);
  assert.equal((await h.get(b,k).expect(200)).body.receipt,undefined);
  const event=await h.events(a);
  assert.equal(event.length,1);
  assert.deepEqual(event[0].changedFields,['invoiceSeries','creditSeries']);
  assert.equal(event[0].version,v+1);
  assert.equal((await h.events(b)).length,0);
  const saved=await h.saved(a);
  assert.equal(await h.pending(a),0);
  await h.edit(a,body(v+1),g).expect(403);
  const next=await h.grant(a,v+1);
  assert.deepEqual((await h.edit(a,body(v),g,k).expect(200)).body,first.body);
  assert.deepEqual((await h.get(a,k).expect(200)).body.receipt,first.body);
  await h.edit(a,body(v),undefined,k).expect(403);
  await h.edit(a,body(v+1),next,k).expect(409).expect(r=>assert.equal(r.body.code,'IDEMPOTENCY_CONFLICT'));
  await h.change(a,profile(v+1,{legalName:'Other'}),k).expect(409);
  await h.edit(a,body(v),next).expect(409);
  assert.equal(await h.pending(a),1);
  const noop=key();
  assert.deepEqual((await h.edit(a,body(v+1),next,noop).expect(200)).body,{version:v+1,changed:false});
  assert.equal(await h.pending(a),0);
  assert.equal(await h.receipts(a),2);
  assert.deepEqual(await h.saved(a),saved);
  assert.deepEqual(await h.events(a),event);
  for(const collection of ['counters','invoices','creditNotes','purchaseReturns'])
    assert.equal(await h.db.collection(collection).countDocuments(),0);
  const evidence=JSON.stringify([h.logs,event,await h.db.collection('idempotencyKeys').find(scope(a)).toArray()]);
  for(const secret of [g,next,a.input.password])assert(!evidence.includes(secret));
  await h.sessions.logout(a.login.token,key());
  await h.edit(a,body(v),g,k).expect(401);
});

test('policy, closed formats, purpose, expiry and owner binding deny unauthorized changes',async t=>{
  const h=await harness(t),a=await h.account(),b=await h.account(),pending=await h.account(false,false);
  const before=await h.saved(a),v=before.version,c=body(v);
  await h.edit(null,c).expect(401);
  await h.edit(pending,c).expect(403);
  await h.edit(a,c).expect(403).expect(r=>assert.equal(r.body.code,'RECENT_PASSWORD_REQUIRED'));
  await h.edit(a,c,'invalid').expect(400);
  await h.edit(a,c,await h.grant(a,v,'registration')).expect(403);
  const g=await h.grant(a,v);
  await h.edit(b,body((await h.view(b)).version),g).expect(403);
  await h.edit(a,c,g).set('Origin','https://example.invalid').expect(403);
  await h.edit(a,c,g).set('X-Outlet-Id',b.actor.outletId).expect(400);
  await h.edit(a,c,g).query({tenantId:b.actor.tenantId}).expect(400);
  await h.sendNumbering(a).set('Settings-Grant',g).send(c).expect(400);
  await h.sendNumbering(a).type('text').send('invalid').expect(415);
  await h.edit(a,{...c,tenantId:b.actor.tenantId},g).expect(400);
  await h.edit(a,body(v,{invoice:{...invoice,startingNumber:1}}),g).expect(400);
  await h.edit(a,body(v,{invoice:{...invoice,padding:8}}),g).expect(422);
  await h.edit(a,body(v,{credit:{...credit,prefix:'pr'}}),g).expect(422);
  await h.edit(a,body(v,{credit:{...credit,prefix:'inv'}}),g).expect(422);
  assert.equal(await h.pending(a),1);
  await h.db.collection('refreshSessions').updateOne({...scope(a),settingsGrant:{$exists:true}},{$set:{
    'settingsGrant.issuedAt':new Date(Date.now()-60000),'settingsGrant.expiresAt':new Date(Date.now()-1)}});
  await h.edit(a,c,g).expect(403);
  const renewed=await h.grant(a,v);
  await h.db.collection('memberships').updateOne(scope(a),{$set:{status:'disabled'}});
  await h.edit(a,c,renewed).expect(401);
  assert.deepEqual(await h.saved(a),before);
  assert.equal(await h.receipts(a),0);
});

test('historical use locks a whole kind across prefixes, registrations and years without affecting other tenants',async t=>{
  const h=await harness(t),a=await h.account(),b=await h.account(true);
  const v=(await h.view(a)).version;
  await h.edit(a,body(v),await h.grant(a,v)).expect(200);
  const counters=h.db.collection('counters');
  await counters.insertMany([counter(a),counter(a,{documentType:'creditNote',lastNumber:0})]);
  const before=await counters.find().toArray();
  const locked=await h.view(a);
  assert(locked.invoiceSeries.locked&&!locked.creditSeries.locked);
  assert.equal((await h.view(b)).invoiceSeries.locked,false);
  const g=await h.grant(a,v+1),changedCredit={...credit,prefix:'CR'};
  for(const change of [{prefix:'OLD'},{prefix:'NEW'},{separator:'/'},{year:'none'},{padding:5}]){
    await h.edit(a,body(v+1,{invoice:{...invoice,...change},credit:changedCredit}),g).expect(409);
  }
  assert.deepEqual(await h.view(a),locked);
  await h.edit(a,body(v+1,{credit:changedCredit}),g).expect(200);
  assert.deepEqual((await h.events(a))[0].changedFields,['creditSeries']);
  assert.deepEqual(await counters.find().toArray(),before);
  await counters.insertOne(counter(a,{documentType:'creditNote',lastNumber:17,fiscalYear:'2021'}));
  assert((await h.view(a)).creditSeries.locked);
  await h.edit(a,body(v+2),await h.grant(a,v+2)).expect(409);
  const bv=(await h.view(b)).version;
  await h.edit(b,body(bv),await h.grant(b,bv)).expect(200);
});

test('snapshots without counters lock even legacy prefixes in a different outlet',async t=>{
  const h=await harness(t),a=await h.account();
  const v=(await h.view(a)).version;
  const doc={...scope(a),outletId:new Types.ObjectId(),number:'OLD-0007',status:'cancelled'};
  await h.db.collection('creditNotes').insertOne({...doc});
  const partial=await h.view(a);
  assert(!partial.invoiceSeries.locked&&partial.creditSeries.locked);
  await h.db.collection('invoices').insertOne({...doc});
  const both=await h.view(a);
  assert(both.invoiceSeries.locked&&both.creditSeries.locked);
  await h.edit(a,body(v),await h.grant(a,v)).expect(409);
  assert.deepEqual(await h.view(a),both);
  assert.equal(await h.receipts(a),0);
});

test('unknown or malformed consumption fails closed, including arrays containing zero',async t=>{
  const h=await harness(t),a=await h.account(),b=await h.account();
  await h.db.collection('counters').insertMany([
    counter(a,{documentType:'unknown'}),counter(b,{lastNumber:[0,1]})
  ]);
  const x=await h.view(a),y=await h.view(b);
  assert(x.invoiceSeries.locked&&x.creditSeries.locked);
  assert(y.invoiceSeries.locked&&!y.creditSeries.locked);
  await h.edit(a,body(x.version),await h.grant(a,x.version)).expect(409);
  await h.edit(b,body(y.version),await h.grant(b,y.version)).expect(409);
});

test('failed receipt rolls back grant, settings and audit, then identical concurrent retries converge',async t=>{
  const h=await harness(t),a=await h.account(),prior=await h.saved(a);
  const g=await h.grant(a,prior.version),k=key(),cmd=body(prior.version);
  const service=h.app.get(ReceiptService),record=service.record.bind(service);
  service.record=async(...args)=>{await record(...args);throw new Error('synthetic abort');};
  try{await h.edit(a,cmd,g,k).expect(500);}finally{service.record=record;}
  assert.deepEqual(await h.saved(a),prior);
  assert.equal((await h.events(a)).length,0);
  assert.equal(await h.receipts(a),0);
  assert.equal(await h.pending(a),1);
  const results=await Promise.all([h.edit(a,cmd,g,k),h.edit(a,cmd,g,k)]);
  assert.deepEqual(results.map(r=>r.status),[200,200]);
  assert.deepEqual(results[0].body,results[1].body);
  assert.equal(await h.receipts(a),1);
  assert.equal((await h.events(a)).length,1);
});

test('two competing formats at one version have a single winner',async t=>{
  const h=await harness(t),a=await h.account(),v=(await h.view(a)).version,g=await h.grant(a,v);
  const results=await Promise.all([3,4].map(padding=>h.edit(a,body(v,{credit:{...credit,padding}}),g)));
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
  assert.equal((await h.saved(a)).creditFormat.padding,results[0].status===200?3:4);
  assert.equal(await h.receipts(a),1);
  assert.equal((await h.events(a)).length,1);
});

test('future writer double contends on the fiscal fence in both orders and aborts atomically',async t=>{
  const h=await harness(t),a=await h.account(),b=await h.account();
  const repo=h.app.get(SettingsRepository),revise=repo.revise.bind(repo);
  const counters=h.db.collection('counters');
  const simulate=(who,version,abort=false)=>h.client.withSession(session=>session.withTransaction(async()=>{
    const seller=await h.db.collection('settings').findOne(scope(who),{session});
    await reserveFiscalUse({db:h.db,session,seller,...scope(who)},{version,registrationRevision:1,consume:true});
    await counters.insertOne(counter(who,{series:seller.invoiceSeries}),{session});
    if(abort)throw new Error('synthetic rollback');
  }));
  const v=(await h.view(a)).version,g=await h.grant(a,v);
  let raced=false;
  repo.revise=async(...args)=>{
    if(!raced){raced=true;await simulate(a,v);}
    return revise(...args);
  };
  try{await h.edit(a,body(v),g).expect(409);}finally{repo.revise=revise;}
  const blocked=await h.saved(a);
  assert(raced&&blocked.firstFiscalUseAt);
  assert.equal(blocked.version,v);
  assert.equal(blocked.invoiceFormat,undefined);
  assert.equal(await h.pending(a),1);
  assert.equal(await h.receipts(a),0);
  assert.equal((await h.events(a)).length,0);
  const prior=await h.saved(b);
  await assert.rejects(simulate(b,prior.version,true),/synthetic rollback/);
  assert.deepEqual(await h.saved(b),prior);
  await h.edit(b,body(prior.version),await h.grant(b,prior.version)).expect(200);
  await assert.rejects(simulate(b,prior.version),e=>e.status===409);
  assert.equal(await counters.countDocuments(scope(b)),0);
});
