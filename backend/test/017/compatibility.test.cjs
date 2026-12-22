const {test}=require('node:test');
const assert=require('node:assert/strict');
const {setup,profile,key}=require('./helpers.cjs');
const {invoke,ledger,migrationId}=require('../016/helpers.cjs');

for(const expanded of [false,true])test('BS-GAP-002 rejects nested and root injection on '+(expanded?'006':'005')+' before both onboarding modes',async t=>{
  const {account,get,change,db,logs,client}=await setup(t,expanded);
  const marker='private-fixture-'+key();
  for(const gst of [false,true]){
    const owner=await account(gst,false);
    const {data,submit}=owner;
    await get(owner).expect(403);
    const tenantId=owner.tenant._id;
    const snapshot=()=>db.collection('settings').findOne({tenantId},{raw:true});
    const prior=await snapshot();
    const nested=fields=>({...data,template:{...data.template,...fields}});
    for(const body of [{...data,paymentDetails:marker},{...data,payment:{bank:marker}},nested({paymentDetails:marker}),
      nested({paymentDetails:''}),nested({payment:{bank:{ciphertext:marker}}}),nested({paymentDetails:marker,payment:{}}),
      nested({constructor:{paymentDetails:marker}}),nested({unknown:{paymentDetails:marker}}),nested({terms:{paymentDetails:marker}}),
      {...data,tenantId:String(tenantId)},{...data,address:{...data.address,paymentDetails:marker}}]){
      const response=await submit(body).expect(400);
      assert(!JSON.stringify(response.body).includes(marker));
    }
    await submit(nested({terms:'UPI: '+marker})).expect(422);
    assert(prior.equals(await snapshot()));
    assert.equal(await db.collection('auditLogs').countDocuments({tenantId,action:'auth.onboarding.complete'}),0);
    await submit(data).expect(200);
    const saved=await db.collection('settings').findOne({tenantId});
    assert.deepEqual(saved.template,data.template);
    assert.equal(saved.registrationType,gst?'regular':'unregistered');
    assert(!JSON.stringify(saved).includes(marker));
    const events=await db.collection('auditLogs').find({tenantId}).toArray();
    assert(!JSON.stringify(events).includes(marker));
    if(expanded) await get(owner).expect(200);
    else {
      await get(owner).expect(503);
      await change(owner,profile(saved.version,{legalName:'Blocked'})).expect(503);
      assert.equal(await db.collection('idempotencyKeys').countDocuments(),0);
      assert.equal(await db.collection(ledger).countDocuments(),5);
    }
  }
  assert(!logs.join('').includes(marker));
  if(!expanded)assert.equal((await invoke(client,'preflight')).pending.length,9);
});

test('provisional 006 and schema drift fail closed. Reconnection restores reads',async t=>{
  const {account,get,db,change,connection,config}=await setup(t);
  const owner=await account();
  const {version}=(await get(owner).expect(200)).body;
  const book=db.collection(ledger);
  const done=await book.findOne({_id:migrationId});
  await book.replaceOne({_id:migrationId},{_id:migrationId,state:'applying'});
  await get(owner).expect(503);
  await change(owner,profile(version,{tradeName:'Blocked'})).expect(503);
  await book.replaceOne({_id:migrationId},done);
  await connection.close();
  await get(owner).expect(503).expect('Cache-Control','private, no-store');
  await connection.openUri(config.mongoUri,{autoCreate:false,autoIndex:false,bufferCommands:false});
  await get(owner).expect(200);
  await db.command({collMod:'settings',validator:{invalid:{$exists:true}}});
  await get(owner).expect(503);
  await change(owner,profile(version,{tradeName:'Blocked'})).expect(503);
  assert.equal(await db.collection('idempotencyKeys').countDocuments(),0);
});

test('missing Settings keys, unreadable envelopes and missing migration never reveal protected content',async t=>{
  const {account,get,change,db,config}=await setup(t);
  const a=await account(true);
  const {version}=(await get(a)).body;
  const material=config.settings;
  config.settings=undefined;
  await get(a).expect(503);
  await change(a,profile(version,{legalName:'Unavailable'})).expect(503);
  config.settings=material;
  const bank={schema:1,kid:'fixture',nonce:Buffer.alloc(12),ciphertext:Buffer.alloc(1),tag:Buffer.alloc(16)};
  await db.collection('settings').updateOne({tenantId:a.tenant._id},{$set:{payment:{bank,showBank:false,showUpi:false}}});
  const result=await get(a).expect(503);
  assert.equal(result.body.code,'PAYMENT_UNAVAILABLE');
  assert(!JSON.stringify(result.body).includes('fixture'));
});
