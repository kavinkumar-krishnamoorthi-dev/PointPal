const {test}=require('node:test');
const assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const {fresh,invoke}=require('./helpers.cjs');

test('D: ungraceful process exit after acknowledged DDL leaves a recoverable owner',async t=>{
  const {client,db}=await fresh(t);
  const child=spawnSync(process.execPath,['-e',`
    const {localClient}=require('../../dist/database/migrations/incremental/target');
    require('./helpers.cjs').invoke(localClient(process.argv[1]),'apply',async (phase,i)=>{
      if(phase==='installed'&&i===2) process.exit(31);
    }).catch(()=>process.exit(32));
  `,db.databaseName],{cwd:__dirname,stdio:'ignore',timeout:30000});
  assert.equal(child.status,31);
  const status=await invoke(client,'status');
  assert.equal(status.state,'partial');
  assert.equal(status.recorded,2);
  assert.equal(status.installed,3);
  await assert.rejects(invoke(client),/review-required/);
  const resumed=await invoke(client,'apply',async (phase,i)=>{if(phase==='before')assert(i>=3);},status.runId);
  assert.equal(resumed.inventory.applied,6);
});

test('D: resume around every DDL, verification, progress and terminal acknowledgement',async t=>{
  const {client,db}=await fresh(t);
  let previous;
  for(let i=0;i<9;i++){
    for(const phase of ['before','installed','verified','recorded']){
      await assert.rejects(invoke(client,'apply',async (point,n)=>{
        if(n===i && phase===point)throw new Error('controlled failure');
      },previous),/controlled failure/);
      const state=await invoke(client,'status');
      assert.equal(state.installed,phase==='before'?i:i+1);
      assert.equal(state.recorded,phase==='recorded'?i+1:i);
      assert.equal(state.inventory.applied,5);
      previous=state.runId;
    }
  }
  await assert.rejects(invoke(client,'apply',async point=>{
    if(point==='finalizing')throw new Error('stop at final check');
  },previous),/stop at final check/);
  const state=await invoke(client,'status');
  assert.equal(state.inventory.applied,5);
  await assert.rejects(invoke(client,'apply',async point=>{
    if(point==='committed')throw new Error('uncertain final acknowledgement');
  },state.runId),/uncertain final acknowledgement/);
  const {fingerprint}=require('./helpers.cjs');
  const end=await fingerprint(db);
  assert.equal((await invoke(client)).inventory.applied,6);
  assert.equal(await fingerprint(db),end);
});
