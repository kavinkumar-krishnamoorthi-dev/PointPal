const {test}=require('node:test');
const assert=require('node:assert/strict');
const {setup,profile,outlet,key,base}=require('./helpers.cjs');
const {SettingsAuditService}=require('../../dist/modules/settings/audit.service');
const {ReceiptService}=require('../../dist/modules/settings/receipt.service');
const {DatabaseUnavailable}=require('../../dist/common/failure-diagnostics');
const {fingerprint}=require('../016/helpers.cjs');

test('guarded consolidated view, profile CAS, precise clears, no-op and immutable seller identity',async t=>{
  const {account,send,get,change,audit,db}=await setup(t);
  const a=await account(true), b=await account();
  const before=await fingerprint(db);
  const view=(await get(a).expect(200).expect('Cache-Control','private, no-store')).body;
  const other=(await get(b).expect(200)).body;
  assert.equal(before,await fingerprint(db));
  assert.equal(view.gstinPresent,true);
  assert.equal(other.gstinPresent,false);
  assert.equal(view.profile.legalName,a.data.legalName);
  assert.equal(view.financial.indianGrouping,true);
  assert.equal(view.financial.dateFormat,'DD/MM/YYYY');
  assert.equal(view.invoice.template,'standard-a4');
  assert.equal(view.invoiceSeries.prefix,'INV');
  assert.equal(view.creditSeries.prefix,'CN');
  assert.equal(view.registrationLocked,false);
  assert.deepEqual(view.payment,{bankPresent:false,upiPresent:false,instructionsPresent:false,showBank:false,showUpi:false});
  for(const name of [a.data.gstin,'passwordHash','objectKey','ciphertext','digest','_id','tenantId','sessionId'])
    assert(!JSON.stringify(view).includes(name));
  const version=view.version;
  const first=profile(version,{legalName:'  Updated  Seller ',tradeName:'Shop',email:'Shop@EXAMPLE.TEST',constitution:'Company'});
  const snapshot=await db.collection('users').findOne({_id:a.user._id});
  const id=key();
  const result=(await change(a,first,id).expect(200)).body;
  assert.deepEqual(result,{version:version+1,changed:true});
  assert.deepEqual((await get(a,id)).body.receipt,result);
  assert.equal((await get(b,id)).body.receipt,undefined);
  assert.deepEqual((await change(a,first,id).expect(200)).body,result);
  const conflict=await change(a,profile(version,{legalName:'Other'}),id).expect(409);
  assert.equal(conflict.body.code,'IDEMPOTENCY_CONFLICT');
  await change(a,first).expect(409);
  const fresh=(await get(a)).body;
  assert.equal(fresh.profile.legalName,'Updated  Seller');
  assert.equal(fresh.profile.email,'Shop@example.test');
  assert.deepEqual((await get(b)).body,other);
  assert.equal((await send(a,'get','/api/v1/auth/profile')).body.businessName,'Updated  Seller');
  const user=await db.collection('users').findOne({_id:a.user._id});
  for(const k of ['email','name','authVersion','version','passwordHash']) assert(user[k]===snapshot[k]);
  assert.equal((await db.collection('tenants').findOne({_id:a.tenant._id})).name,a.tenant.name);
  const same=await change(a,profile(fresh.version,{tradeName:'Shop'})).expect(200);
  assert.deepEqual(same.body,{changed:false,version:fresh.version});
  assert.equal((await audit(a)).body.items.length,1);
  await change(a,profile(fresh.version,{tradeName:null})).expect(200);
  assert(!Object.hasOwn((await get(a)).body.profile,'tradeName'));
  const row=await db.collection('settings').findOne({tenantId:a.tenant._id});
  assert(!Object.hasOwn(row,'tradeName') && row.gstin===a.data.gstin);
  assert.equal((await db.collection('idempotencyKeys').findOne({key:id})).operation,'settings.v1');
  assert.equal((await get(a,key())).body.receipt,undefined);
  const events=await db.collection('auditLogs').find({domain:'settings'}).toArray();
  assert(events.every(e=>!e.after&&!e.before&&e.actorId.equals(a.user._id)&&e.correlationId));
  assert(!JSON.stringify(events).includes('Seller'));
  assert(!JSON.stringify((await send(a,'get','/api/v1/audit').expect(200)).body).includes('settings.profile'));
});

test('bearer, origin, content type, closed payloads, incomplete and revoked authorization',async t=>{
  const {get,send,change,account,db,sessions}=await setup(t);
  const owner=await account(), pending=await account(false,false);
  await get().expect(401).expect('Cache-Control','private, no-store');
  await get(pending).expect(403);
  await get(owner).set('Origin','https://example.invalid').expect(403);
  await get(owner).set('X-Tenant-Id',pending.actor.tenantId).expect(400);
  await get(owner).query({tenantId:pending.actor.tenantId}).expect(400);
  await send(owner,'patch').type('text').send('invalid').expect(415);
  await send(owner,'patch').send(profile(1,{legalName:'X'})).expect(400);
  for(const section of ['registration','payment','financial','invoice'])await change(owner,{section,version:1,changes:{}}).expect(422);
  for(const body of [{section:'profile',changes:{legalName:'X'}},{...profile(1,{legalName:'X'}),tenantId:pending.actor.tenantId},
    profile(1,{password:'x'}),profile(1,{ownerId:'x'}),outlet(1,1,{outletId:'x'}),profile(1,{payment:{}})])
    await change(owner,body).expect(400);
  const users=db.collection('users');
  await users.updateOne({_id:owner.user._id},{$unset:{verifiedAt:''}});
  await get(owner).expect(401);
  await users.updateOne({_id:owner.user._id},{$set:{verifiedAt:new Date()}});
  await db.collection('memberships').updateOne({tenantId:owner.tenant._id},{$set:{status:'disabled'}});
  await get(owner).expect(401);
  await db.collection('memberships').updateOne({tenantId:owner.tenant._id},{$set:{status:'active'}});
  await sessions.logout(owner.login.token,key());
  await get(owner).expect(401);
  assert.equal(await db.collection('idempotencyKeys').countDocuments(),0);
});

test('one-time outlet copy guards both versions and cannot change state or follow future edits',async t=>{
  const {get,change,account,audit,db}=await setup(t);
  const a=await account();
  const old=(await get(a)).body;
  const saved=await db.collection('outlets').findOne({tenantId:a.tenant._id});
  const address={...old.profile.address,city:'New locality'};
  const O=old.outlet.version;
  await change(a,profile(old.version,{address})).expect(200);
  await change(a,outlet(old.version,O,{address:old.profile.address})).expect(409);
  await change(a,outlet(old.version+1,O+1,{address})).expect(409);
  await change(a,outlet(old.version+1,O,{address:{...address,stateCode:'27'}})).expect(409);
  const receipt=await change(a,outlet(old.version+1,O,{address,name:'City outlet',email:'Store@EXAMPLE.TEST'})).expect(200);
  assert.deepEqual(receipt.body,{changed:true,version:old.version+2,outletVersion:O+1});
  const noChange=await change(a,outlet(old.version+2,O+1,{address})).expect(200);
  assert.equal(noChange.body.changed,false);
  await change(a,profile(old.version+2,{address:old.profile.address})).expect(200);
  const view=(await get(a)).body;
  assert.deepEqual(view.outlet.address,address);
  assert.equal(view.outlet.email,'Store@example.test');
  assert.equal(view.outlet.version,O+1);
  assert.equal(await db.collection('outlets').countDocuments({tenantId:a.tenant._id}),1);
  const event=(await audit(a,{action:'settings.outlet.update'})).body.items[0];
  assert.equal(event.outletId,String(saved._id));
  assert(event.changedFields.includes('address'));
  const competing=await Promise.all([change(a,outlet(view.version,O+1,{address:view.profile.address})),
    change(a,profile(view.version,{address:{...address,city:'Other'}}))]);
  assert.deepEqual(competing.map(r=>r.status).sort(),[200,409]);
});

test('concurrent idempotency, conflicting intents, lost acknowledgement and reauthorized replay',async t=>{
  const {account,get,change,db,app,sessions}=await setup(t);
  const a=await account();
  const {version}=(await get(a)).body;
  const id=key(), command=profile(version,{legalName:'Concurrent'});
  const same=await Promise.all([change(a,command,id),change(a,command,id)]);
  assert.deepEqual(same.map(r=>r.status),[200,200]);
  assert.deepEqual(same[0].body,same[1].body);
  const next=key();
  const mixed=await Promise.all(['One','Two'].map(legalName=>change(a,profile(version+1,{legalName}),next)));
  assert.deepEqual(mixed.map(r=>r.status).sort(),[200,409]);
  assert.equal(mixed.find(r=>r.status===409).body.code,'IDEMPOTENCY_CONFLICT');
  const tx=app.get(require('../../dist/database/database.module').Transactions);
  const run=tx.run.bind(tx);
  tx.run=async work=>{
    const value=await run(work);
    if(value?.changed)throw Object.assign(new Error('Simulated lost commit acknowledgement'),{errorLabels:['UnknownTransactionCommitResult']});
    return value;
  };
  const uncertain=key(), lost=profile(version+2,{legalName:'Lost response'});
  await change(a,lost,uncertain).expect(500);
  tx.run=run;
  assert.equal((await get(a,uncertain)).body.receipt.version,version+3);
  await change(a,lost,uncertain).expect(200);
  assert.equal(await db.collection('auditLogs').countDocuments({domain:'settings'}),3);
  await sessions.logout(a.login.token,key());
  await change(a,lost,uncertain).expect(401);
});

test('audit cursor is scoped, authenticated, stable on tied times, action-filtered and index-backed',async t=>{
  const {account,get,change,audit,db}=await setup(t);
  const a=await account(true), b=await account();
  const {version}=(await get(a)).body;
  for(let i=0;i<4;i++)await change(a,profile(version+i,{tradeName:'Test '+i})).expect(200);
  const scope={domain:'settings',tenantId:a.tenant._id};
  await db.collection('auditLogs').updateMany(scope,{$set:{occurredAt:new Date('2026-01-01')}});
  const first=(await audit(a,{limit:2}).expect(200)).body;
  const cursor=first.nextCursor;
  const second=(await audit(a,{limit:2,cursor}).expect(200)).body;
  assert.deepEqual([...first.items,...second.items].map(x=>x.version),[4,3,2,1].map(i=>version+i));
  assert.equal(second.nextCursor,undefined);
  await audit(b,{cursor}).expect(404);
  await audit(a,{cursor,action:'settings.profile.update'}).expect(400);
  await audit(a,{cursor:cursor+'a'}).expect(400);
  await audit(a,{action:'auth.login'}).expect(400);
  assert.equal((await audit(b)).body.items.length,0);
  const plan=await db.collection('auditLogs').find(scope).sort({occurredAt:-1,_id:-1}).hint('bs006_activity').explain('queryPlanner');
  assert(!JSON.stringify(plan.queryPlanner.winningPlan).includes('"SORT"'));
});

test('audit or receipt failure rolls back changes. Failed read gives sanitized 503',async t=>{
  const {app,account,get,change,db,logs}=await setup(t);
  const a=await account();
  const {version}=(await get(a)).body;
  const privateValue='sensitive-'+key();
  for(const [service,name] of [[SettingsAuditService,'append'],[ReceiptService,'record']]){
    const target=app.get(service), original=target[name].bind(target);
    target[name]=async(...args)=>{await original(...args);throw new Error(privateValue);};
    const response=await change(a,profile(version,{tradeName:privateValue})).expect(500);
    assert(!JSON.stringify(response.body).includes(privateValue));
    target[name]=original;
    assert.equal((await get(a)).body.version,version);
    assert.equal(await db.collection('auditLogs').countDocuments({domain:'settings'}),0);
    assert.equal(await db.collection('idempotencyKeys').countDocuments(),0);
  }
  app.get(ReceiptService).lookup=async()=>{throw new DatabaseUnavailable();};
  await get(a,key()).expect(503);
  assert(!logs.join('').includes(privateValue));
});
