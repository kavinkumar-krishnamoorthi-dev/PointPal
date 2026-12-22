const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {Types}=require('mongoose');
const {setup,key,profile}=require('./helpers.cjs');
const {tokenHash}=require('../../dist/modules/auth/security');
const {AccountService}=require('../../dist/modules/auth/account.service');
const {ReceiptService}=require('../../dist/modules/settings/receipt.service');
const slot=(db,actor)=>db.collection('refreshSessions').findOne({_id:new Types.ObjectId(actor.sessionId)});
const payment=grant=>({purpose:'payment',grant});
const denied=e=>e.status===403&&e.code==='RECENT_PASSWORD_REQUIRED';

test('Argon2id verification, generic errors, purpose validation, owner limit across families and no-store',async t=>{
  const {account,get,sessions,verify,db,logs}=await setup(t);
  const a=await account();
  const {version}=(await get(a)).body;
  const wrong=key();
  await verify(a,version,'unknown').expect(400);
  await verify(a,version+1).expect(409);
  const bad=await verify(a,version,'payment',wrong).expect(403).expect('Cache-Control','private, no-store');
  assert.equal(bad.body.code,'PASSWORD_VERIFICATION_FAILED');
  assert.equal((await slot(db,a.actor)).settingsGrant,undefined);
  for(let i=0;i<3;i++)await verify(a,version,'payment',wrong).expect(403);
  const login=await sessions.login(a.input.email,a.input.password,randomUUID());
  await verify({...a,login},version).expect(429);
  assert(!logs.join('').includes(wrong));
  assert(!JSON.stringify(bad.body).includes(wrong));
  assert.equal(await db.collection('auditLogs').countDocuments({domain:'settings'}),0);
});

test('family root stores only bound digest, replaces earlier proof, survives rotation and expires',async t=>{
  const {account,get,verify,sessions,context,mutation,db,logs}=await setup(t);
  const a=await account(true),b=await account();
  const {version}=(await get(a)).body;
  const proof1=(await verify(a,version).expect(200)).body;
  const proof=(await verify(a,version).expect(200).expect('Cache-Control','private, no-store')).body;
  assert.deepEqual(Object.keys(proof).sort(),['expiresAt','grant']);
  assert(/^[A-Za-z0-9_-]{43}$/.test(proof.grant));
  const root=await slot(db,a.actor), g=root.settingsGrant;
  assert(g.digest===tokenHash(proof.grant));
  assert(g.membershipId.equals(a.actor.membershipId)&&g.outletId.equals(a.actor.outletId));
  assert(root.tenantId.equals(a.actor.tenantId)&&root.userId.equals(a.actor.userId)&&root._id.equals(root.familyId));
  assert.equal(g.settingsVersion,version);
  assert.equal(g.expiresAt-g.issuedAt,300000);
  assert.equal(g.expiresAt.toISOString(),proof.expiresAt);
  assert(g.expiresAt<=root.expiresAt);
  assert(!JSON.stringify(root).includes(proof.grant));
  const next=profile(version,{legalName:'Verified'});
  const perform=(actor,grant,purpose='payment')=>mutation.execute(actor,key(),next,{purpose,grant});
  await assert.rejects(perform(a.actor,proof1.grant),denied);
  await assert.rejects(perform(a.actor,proof.grant,'numbering'),denied);
  await assert.rejects(perform(a.actor,proof.grant,'signatureRead'),denied);
  await assert.rejects(perform(b.actor,proof.grant),denied);
  const login=await sessions.login(a.input.email,a.input.password,randomUUID());
  await assert.rejects(perform(await context(login),proof.grant),denied);
  const rotated=await sessions.refresh(a.login.token,randomUUID());
  assert.equal(await db.collection('refreshSessions').countDocuments({settingsGrant:{$exists:true}}),1);
  const updated=await context(rotated);
  assert.equal((await perform(updated,proof.grant)).version,version+1);
  assert.equal((await slot(db,a.actor)).settingsGrant,undefined);
  const current={...a,login:rotated};
  const short=(await verify(current,version+1).expect(200)).body;
  await db.collection('refreshSessions').updateOne({_id:root._id},{$set:{
    'settingsGrant.issuedAt':new Date(Date.now()-60000),'settingsGrant.expiresAt':new Date(Date.now()-1)}});
  await assert.rejects(mutation.execute(updated,key(),profile(version+1,{tradeName:'Expired'}),payment(short.grant)),denied);
  for(const name of ['auditLogs','idempotencyKeys','refreshSessions']){
    const content=JSON.stringify(await db.collection(name).find().toArray());
    for(const value of [a.input.password,proof.grant,proof1.grant,short.grant])assert(!content.includes(value));
  }
  assert(!logs.join('').includes(proof.grant));
});

test('failed receipt restores the slot. Competing no-op writes consume once. Authorized receipt survives loss',async t=>{
  const {account,get,verify,mutation,db,app}=await setup(t);
  const a=await account();
  const {version,profile:p}=(await get(a)).body;
  const {grant}=(await verify(a,version).expect(200)).body;
  const receipt=app.get(ReceiptService), record=receipt.record.bind(receipt);
  receipt.record=async()=>{throw new Error('injected');};
  await assert.rejects(mutation.execute(a.actor,key(),profile(version,{tradeName:'Reverted'}),payment(grant)),/injected/);
  receipt.record=record;
  assert((await slot(db,a.actor)).settingsGrant.digest===tokenHash(grant));
  const ids=[key(),key()], unchanged=profile(version,{legalName:p.legalName});
  const use=id=>mutation.execute(a.actor,id,unchanged,payment(grant));
  const race=await Promise.allSettled(ids.map(use));
  assert.equal(race.filter(r=>r.status==='fulfilled').length,1);
  const winner=ids[race.findIndex(r=>r.status==='fulfilled')];
  assert(denied(race.find(r=>r.status==='rejected').reason));
  assert.equal((await slot(db,a.actor)).settingsGrant,undefined);
  assert.deepEqual(await use(winner),{changed:false,version});
  await assert.rejects(use(key()),denied);
  assert.equal(await db.collection('idempotencyKeys').countDocuments(),1);
  assert.equal(await db.collection('auditLogs').countDocuments({domain:'settings'}),0);
  assert.equal((await get(a,winner)).body.receipt.changed,false);
});

test('grant cannot escape V, membership, outlet or family lifetime',async t=>{
  const {account,get,verify,mutation,db,change}=await setup(t);
  const a=await account();
  const {version}=(await get(a)).body;
  const roots=db.collection('refreshSessions');
  const root=await slot(db,a.actor);
  const expiry=new Date(Date.now()+120000);
  await roots.updateOne({_id:root._id},{$set:{expiresAt:expiry}});
  const {grant,expiresAt}=(await verify(a,version).expect(200)).body;
  assert.equal(expiresAt,expiry.toISOString());
  for(const field of ['membershipId','outletId']){
    const name='settingsGrant.'+field;
    await roots.updateOne({_id:root._id},{$set:{[name]:new Types.ObjectId()}});
    await assert.rejects(mutation.execute(a.actor,key(),profile(version,{legalName:'Denied'}),payment(grant)),denied);
    await roots.updateOne({_id:root._id},{$set:{[name]:new Types.ObjectId(a.actor[field])}});
  }
  await change(a,profile(version,{tradeName:'Updated'})).expect(200);
  await assert.rejects(mutation.execute(a.actor,key(),profile(version+1,{tradeName:null}),payment(grant)),denied);
});

for(const event of ['logout','password','membership','outlet']){
  test('paused transaction is fenced against '+event,async t=>{
    const {account,get,verify,mutation,sessions,db,app}=await setup(t);
    const a=await account();
    const {version}=(await get(a)).body;
    const {grant}=(await verify(a,version).expect(200)).body;
    const check=sessions.authorizeWrite.bind(sessions);
    let entered,release;
    const paused=new Promise(resolve=>{entered=resolve;});
    const resume=new Promise(resolve=>{release=resolve;});
    sessions.authorizeWrite=async(actor,session)=>{
      entered();await resume;
      return check(actor,session);
    };
    const pending=mutation.execute(a.actor,key(),profile(version,{tradeName:'Paused'}),payment(grant));
    await Promise.race([paused,pending.then(()=>assert.fail('Unfenced write'))]);
    sessions.authorizeWrite=check;
    try{
      if(event==='logout')await sessions.logout(a.login.token,randomUUID());
      if(event==='password')await app.get(AccountService).changePassword(a.actor,a.input.password,key());
      if(event==='membership')await db.collection('memberships').updateOne({tenantId:a.tenant._id},{$set:{status:'disabled'}});
      if(event==='outlet')await db.collection('outlets').updateOne({tenantId:a.tenant._id},{$set:{active:false}});
    } finally {release();}
    await assert.rejects(pending,{status:401});
    await get(a).expect(401);
    assert.equal(await db.collection('idempotencyKeys').countDocuments(),0);
    assert.equal(await db.collection('auditLogs').countDocuments({domain:'settings'}),0);
  });
}

test('outlet lifecycle transaction after snapshot fences a paused writer through tenant and revocation',async t=>{
  const {account,get,mutation,app,db,sessions}=await setup(t);
  const owner=await account();
  const {version}=(await get(owner)).body;
  const identity=app.get(require('../../dist/modules/auth/session-identity').SessionIdentity);
  const tx=app.get(require('../../dist/database/database.module').Transactions);
  const lock=identity.lockForIssuance.bind(identity);
  let release,entered;
  const paused=new Promise(resolve=>{entered=resolve;});
  const resume=new Promise(resolve=>{release=resolve;});
  identity.lockForIssuance=async(...args)=>{entered();await resume;return lock(...args);};
  const pending=mutation.execute(owner.actor,key(),profile(version,{tradeName:'Paused'}));
  await Promise.race([paused,pending.then(()=>assert.fail('Unfenced write'))]);
  identity.lockForIssuance=lock;
  try{
    await tx.run(async session=>{
      const tenantId=owner.tenant._id;
      const native=session.client.db(db.databaseName);
      await native.collection('outlets').updateOne({tenantId},{$set:{active:false}},{session});
      await native.collection('tenants').updateOne({_id:tenantId},{$inc:{version:1}},{session});
      await sessions.revokeAllForUser(owner.user._id,new Date(),session);
    });
  }finally{release();}
  await assert.rejects(pending,{status:401});
  assert.equal(await db.collection('idempotencyKeys').countDocuments(),0);
});

test('connection IP limit applies across five separate synthetic owners',async t=>{
  const {account,get,verify}=await setup(t);
  for(let i=0;i<5;i++){
    const a=await account();
    const {version}=(await get(a)).body;
    if(i===4)await verify(a,version).expect(429);
    else for(let j=0;j<5;j++)await verify(a,version,'payment',key()).expect(403);
  }
});
