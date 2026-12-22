const {test}=require('node:test');
const assert=require('node:assert/strict');
const {harness,scope,key,png,image}=require('./fixtures.cjs');
const {unavailable}=require('../../dist/modules/attachments/decoder');
const {sha256}=require('../../dist/modules/attachments/private-store');

test('failed writes leave the previous version intact, quarantine unbound candidates and reconcile safely',async t=>{
  const h=await harness(t),a=await h.account(),v=(await h.view(a)).version;
  const first=await png(),next=await image(8,8).png().toBuffer();
  await h.put(a,v,first).expect(200);
  const initial=await h.saved(a),k=key();
  const put=h.store.put.bind(h.store);
  h.store.put=async()=>{throw unavailable();};
  try{await h.put(a,v+1,next,{k}).expect(503);}finally{h.store.put=put;}
  assert.deepEqual(await h.saved(a),initial);
  const [ready,failed]=await h.versions(a);
  assert.equal(failed.status,'rejected');
  assert.equal(ready.status,'ready');
  assert.equal((await h.events(a)).length,1);
  assert.equal((await h.get(a,k)).body.receipt,undefined);
  assert.equal(sha256((await h.getImage(a).expect(200)).body),ready.checksum);
  await h.put(a,v+1,next,{k}).expect(200);
  assert.deepEqual((await h.versions(a)).map(i=>i.status),['superseded','rejected','ready']);
});

test('abort after receipt rolls back binding, grant and audit, leaving only an inaccessible candidate',async t=>{
  const h=await harness(t),a=await h.account(),before=await h.saved(a),v=before.version;
  const bytes=await png(),options={kind:'signature',g:await h.grant(a,v,'signatureWrite'),k:key()};
  const record=h.receipts.record.bind(h.receipts);
  h.receipts.record=async(...params)=>{await record(...params);throw new Error('simulated interruption');};
  try{await h.put(a,v,bytes,options).expect(500);}finally{h.receipts.record=record;}
  assert.deepEqual(await h.saved(a),before);
  assert.equal((await h.versions(a))[0].status,'pending');
  assert.equal((await h.events(a)).length,0);
  assert.equal((await h.get(a,options.k)).body.receipt,undefined);
  await h.put(a,v,bytes,options).expect(200);
  assert.equal((await h.events(a)).length,1);
  assert.deepEqual((await h.versions(a)).map(i=>i.status),['pending','ready']);
  const [orphan]=await h.versions(a);
  const reconcile=()=>h.repo.run(a.actor,true,s=>h.assets.reconcilePending(s));
  assert.equal(await reconcile(),0);
  const collection=h.db.collection('attachments');
  await collection.updateOne({...scope(a),_id:orphan._id},{$set:{transitionedAt:new Date(Date.now()-90000000),hold:true}});
  assert.equal(await reconcile(),0);
  await collection.updateOne({...scope(a),_id:orphan._id},{$set:{hold:false}});
  assert.equal(await reconcile(),1);
  assert.equal(await reconcile(),0);
  assert.deepEqual((await h.versions(a)).map(i=>i.status),['rejected','ready']);
});

test('simultaneous replacements after decode serialize on one settings revision',async t=>{
  const h=await harness(t),a=await h.account(),v=(await h.view(a)).version;
  await h.put(a,v,await png()).expect(200);
  const put=h.store.put.bind(h.store);
  let entered,release;
  const waiting=new Promise(resolve=>{entered=resolve;});
  const barrier=new Promise(resolve=>{release=resolve;});
  let first=true;
  h.store.put=async(...args)=>{
    await put(...args);
    if(first){first=false;entered();await barrier;}
  };
  const loser=h.put(a,v+1,await image(8,8).png().toBuffer()).then(r=>r.status);
  try{
    await Promise.race([waiting,loser.then(()=>{throw new Error('unexpected early completion');})]);
    await h.put(a,v+1,await image(9,8).png().toBuffer()).expect(200);
  }finally{release();h.store.put=put;}
  assert.equal(await loser,409);
  const versions=await h.versions(a);
  assert.deepEqual(versions.map(i=>i.status),['superseded','pending','ready']);
  assert.equal(versions[2].width,9);
  assert.equal((await h.events(a)).length,2);
  assert.equal((await h.saved(a)).version,v+2);
});

test('denies streaming after a live session revocation during storage read',async t=>{
  const h=await harness(t),a=await h.account(),v=(await h.view(a)).version;
  await h.put(a,v,await png()).expect(200);
  const read=h.store.read.bind(h.store);
  h.store.read=async(...args)=>{
    const bytes=await read(...args);
    await h.sessions.logout(a.login.token,key());
    return bytes;
  };
  try{await h.getImage(a).expect(401);}finally{h.store.read=read;}
});

test('revocation after file finalization blocks signature promotion and leaves proof and receipt uncommitted',async t=>{
  const h=await harness(t),a=await h.account(),before=await h.saved(a),v=before.version;
  const options={kind:'signature',g:await h.grant(a,v,'signatureWrite'),k:key()};
  const put=h.store.put.bind(h.store);
  h.store.put=async(...args)=>{
    await put(...args);
    await h.sessions.logout(a.login.token,key());
  };
  try{await h.put(a,v,await png(),options).expect(401);}finally{h.store.put=put;}
  assert.deepEqual(await h.saved(a),before);
  assert.equal((await h.versions(a))[0].status,'pending');
  assert.equal(await h.db.collection('idempotencyKeys').countDocuments({...scope(a),key:options.k}),0);
  assert.equal(await h.db.collection('auditLogs').countDocuments({...scope(a),domain:'settings'}),0);
});

test('failed validation preserves the existing logo, corrupt stored content is never served',async t=>{
  const h=await harness(t),a=await h.account(),v=(await h.view(a)).version,bytes=await png();
  await h.put(a,v,bytes).expect(200);
  const saved=await h.saved(a);
  await h.put(a,v+1,bytes.subarray(0,-5)).expect(422);
  await h.put(a,v+1,Buffer.alloc(2097153)).expect(413);
  await h.put(a,v+1,Buffer.from('<svg/>')).expect(415);
  assert.deepEqual(await h.saved(a),saved);
  assert.equal((await h.events(a)).length,1);
  const read=h.store.read.bind(h.store);
  h.store.read=(id,ref)=>read(id,{...ref,checksum:'0'.repeat(64)});
  try{
    const r=await h.getImage(a).expect(503);
    assert.equal(r.body.code,'STORAGE_UNAVAILABLE');
    assert(!JSON.stringify(r.body).includes((await h.versions(a))[0].objectKey));
  }finally{h.store.read=read;}
  await h.getImage(a).expect(200);
});
