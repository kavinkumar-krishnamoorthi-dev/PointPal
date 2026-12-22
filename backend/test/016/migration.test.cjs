const { test }=require('node:test');
const assert=require('node:assert/strict');
const { mongo }=require('mongoose');
const { fresh,businesses,invoke,ledger,migrationId,fingerprint,rate,env,args,proof,oid,mutable,now }=require('./helpers.cjs');
const {runIncremental}=require('../../dist/database/migrations/incremental/run');
const {inspect}=require('../../dist/database/migrations/incremental/manifest');
const {assertExpansionReady}=require('../../dist/database/connection-lifecycle');

test('A: real 001–005, full local foundation and empty database expansion',async t=>{
  const {client,db}=await fresh(t,true);
  const baseline=(await inspect(db)).inventory;
  console.log('005',baseline);
  assert.deepEqual(baseline,{application:28,ledger:1,automatic:29,secondary:57,indexes:86,validators:9,deferred:19,applied:5});
  const result=await invoke(client);
  console.log('006',result.inventory);
  assert.deepEqual(result.inventory,{application:28,ledger:1,automatic:29,secondary:59,indexes:88,validators:12,deferred:16,applied:6});
  assert(result.completed);assert.equal(result.pending.length,0);
  assert.equal(await db.collection('counters').countDocuments(),0);
  assert.equal(await db.collection('taxRates').countDocuments(),0);
});
test('B/C: retain both seller modes, exact read-only checks and convergent second apply',async t=>{
  const {db,client}=await fresh(t);
  await businesses(db);
  const original=await fingerprint(db);
  for(const mode of ['status','preflight','dry-run'])assert.equal((await invoke(client,mode)).pending.length,9);
  await assert.rejects(invoke(client,'verify'),/incomplete/);
  await assert.rejects(runIncremental(client,args('apply'),env,{...proof,restoreVerified:false}),/prerequisites/);
  await assert.rejects(runIncremental(client,args('apply'),env,{...proof,approvedChecksum:'wrong'}),/prerequisites/);
  assert.equal(await fingerprint(db),original);
  const baseline=await fingerprint(db,['users','tenants','memberships']);
  const records=async()=>Promise.all(['users','memberships','settings','tenants','auditLogs','outlets'].map(
    n=>db.collection(n).find({},{raw:true}).sort({_id:1}).toArray()));
  const before=await records();
  await invoke(client);
  assert.equal((await fingerprint(db,['users','tenants','memberships'])),baseline);
  assert((await records()).every((list,i)=>list.length===2 && list.every((doc,j)=>doc.equals(before[i][j]))));
  const end=await fingerprint(db);
  for(const mode of ['status','preflight','dry-run','verify','apply'])assert((await invoke(client,mode)).completed);
  assert.equal(await fingerprint(db),end);
  assert.equal(await db.collection(ledger).countDocuments(),6);
});
test('E: legacy fields including empty, nested, mixed, malformed and suspicious terms stop before lock',async t=>{
  const {db,client}=await fresh(t);
  const [{tenantId}]=await businesses(db);
  const c=db.collection('settings');
  for(const patch of [{paymentDetails:''},{'template.paymentDetails':''},{paymentDetails:'legacy-marker'},
    {paymentDetails:'legacy-marker',payment:{showBank:false,showUpi:false}},{'template.terms':'payment marker'},
    {payment:{unexpected:true}},{'template.unknown':true}]){
    await c.updateOne({tenantId},{$set:patch});
    const prior=await fingerprint(db);
    for(const mode of ['dry-run','apply'])await assert.rejects(invoke(client,mode),
      e=>e.message.startsWith('blocked-counts')&&!e.message.includes('legacy-marker'));
    assert.equal(await fingerprint(db),prior);
    await c.updateOne({tenantId},{$unset:Object.fromEntries(Object.keys(patch).map(k=>[k,'']))});
  }
  assert.equal((await invoke(client,'preflight')).pending.length,9);
});
for(const variant of ['wrong-key','wrong-validator','bad-ledger','overlap','foreign-owner']){
  test('E/G: preflight refuses '+variant+' without changing existing state',async t=>{
    const {db,client}=await fresh(t);
    const [{tenantId}]=await businesses(db);
    if(variant==='wrong-key')await db.collection('taxRates').createIndex({tenantId:1,effectiveFrom:1,_id:-1},{name:'bs006_tax_timeline'});
    if(variant==='wrong-validator')await db.command({collMod:'taxRates',validator:{dummy:{$exists:true}}});
    if(variant==='bad-ledger')await db.collection(ledger).insertOne({_id:'007-unapproved',appliedAt:now});
    if(variant==='foreign-owner')await db.collection('tenants').updateOne({_id:tenantId},{$set:{ownerId:oid()}});
    if(variant==='overlap'){
      const first=rate(tenantId);
      await db.collection('taxRates').insertMany([first,{...first,_id:oid(),effectiveFrom:'2026-02-01'}]);
    }
    const before=await fingerprint(db);
    for(const mode of ['dry-run','apply'])await assert.rejects(invoke(client,mode),/drift|ledger|blocked-counts/);
    assert.equal(await fingerprint(db),before);
  });
}
test('D: interrupt before, between DDL and checkpoint, and after verification. Resume without replay',async t=>{
  const {client,db}=await fresh(t);
  let previous;
  for(let i=0;i<9;i++){
    const phase=['before','installed','verified'][i%3];
    await assert.rejects(invoke(client,'apply',async (point,n)=>{
      if(n===i && phase===point)throw new Error('deliberate interruption');
    },previous),/deliberate interruption/);
    const state=await invoke(client,'status');
    assert.equal(state.inventory.applied,5);
    assert.equal(state.state,'failed');
    assert.equal(state.recorded,i);
    assert.equal(state.installed,phase==='before'?i:i+1);
    await assert.rejects(assertExpansionReady({db}));
    previous=state.runId;
    await assert.rejects(invoke(client),/review-required/);
    await assert.rejects(runIncremental(client,[...args('apply'),'--resume='+previous],env,proof),/review-required/);
  }
  assert.equal((await invoke(client,'apply',undefined,previous)).completed,true);
  await assertExpansionReady({db});
  assert.equal((await db.collection(ledger).findOne({_id:migrationId})).state,undefined);
});
test('F: exactly one concurrent executor owns the migration',async t=>{
  const {client}=await fresh(t);
  const results=await Promise.allSettled([invoke(client),invoke(client)]);
  assert.equal(results.filter(r=>r.status==='fulfilled'&&r.value.completed).length,1);
  assert.equal((await invoke(client,'verify')).inventory.applied,6);
});
test('F: losing ownership fences the paused executor before any DDL',async t=>{
  const {client,db}=await fresh(t);
  const replacement=require('node:crypto').randomUUID();
  await assert.rejects(invoke(client,'apply',async (phase,i)=>{
    if(i===0 && phase==='before')await db.collection(ledger).updateOne({_id:migrationId},{$set:{runId:replacement}});
  }),/ownership-lost/);
  const state=await invoke(client,'status');
  assert.equal(state.installed,0);assert.equal(state.runId,replacement);
  assert.equal((await invoke(client,'apply',undefined,replacement)).inventory.applied,6);
});
