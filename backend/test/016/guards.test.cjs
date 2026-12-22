const assert=require('node:assert/strict');
const {test}=require('node:test');
const {localClient,parseCommand,grants,incrementalPermissions,atlasClient,checkedDatabase}=require('../../dist/database/migrations/incremental/target');
const {ids,operations}=require('../../dist/database/atlas/plan');
const {steps,expected}=require('../../dist/database/migrations/incremental/manifest');
const {env,args}=require('./helpers.cjs');
const dev={NODE_ENV:'development'};
const atlas=['--atlas-sandbox','apply','--from=005','--to=006-business-settings-expand','--confirm=pointpal_sandbox:006-business-settings-expand'];
test('exact CLI scope, environment, version, confirmation and order',()=>{
  assert.equal(parseCommand(atlas,dev).target,'atlas');
  assert.equal(parseCommand(args('apply'),env).target,'local');
  for(const invalid of [atlas.slice(0,4),[...atlas,'--force'],atlas.map(s=>s.replace('005','004')),
    atlas.map(s=>s.replace('sandbox:','other:')),atlas.map(s=>s.replace('006-','007-')),args('apply')])assert.throws(()=>parseCommand(invalid,dev));
  for(const extra of [{CI:'yes'},{NODE_TLS_REJECT_UNAUTHORIZED:'0'},{NODE_ENV:'test'}])assert.throws(()=>parseCommand(atlas,{...dev,...extra}));
});
test('wrong database, host and identity rejected before network use',async()=>{
  for(const name of ['pointpal_sandbox','pointpal_dev','pointpal_test','pointpal_test_016?host=bad'])assert.throws(()=>localClient(name));
  let attempted=false;
  await assert.rejects(checkedDatabase({db:()=>({databaseName:'pointpal_test_016',command:()=>{attempted=true;}}),
    options:{directConnection:true,replicaSet:'rs0',hosts:[{host:'example.invalid',port:27017}]}},{target:'local',mode:'apply'}));
  assert.equal(attempted,false);
  const command=parseCommand(atlas,dev);
  for(const identity of ['pointpal_sandbox_user','pointpal-migration-user']){
    const uri=['mongodb+srv:', '',identity+':invalid@example.invalid/pointpal_sandbox'].join('/');
    assert.throws(()=>atlasClient(command,{...dev,ATLAS_MIGRATION_URI:uri}));
  }
});
test('migration privileges are exact and database-scoped',()=>{
  const info=()=>({authenticatedUsers:[{user:'pointpal-migration-user',db:'admin'}],
    authenticatedUserRoles:[{role:'sandbox_migration_role',db:'admin'}],
    authenticatedUserPrivileges:grants.map(({collection,action})=>({resource:{db:'pointpal_sandbox',collection},actions:[action]}))});
  incrementalPermissions(info());
  for(const mutate of [a=>a.pop(),a=>a[0].actions.push('remove'),a=>a[1].resource.db='other',a=>a[1].resource.cluster=true]){
    const data=info();mutate(data.authenticatedUserPrivileges);assert.throws(()=>incrementalPermissions(data));
  }
});
test('fixed foundation and nine ordered operations',()=>{
  assert.equal(ids.length,5);assert.equal(operations.filter(o=>o.action==='index').length,57);
  assert.deepEqual(steps.map(s=>s.collection),['taxRates','auditLogs','outlets','refreshSessions','auditLogs','taxRates','attachments','idempotencyKeys','settings']);
  const final=[...expected(9).values()];
  assert.equal(final.length,29);assert.equal(final.flatMap(o=>o.indexes).length,88);
  assert.equal(final.filter(o=>o.options.validator).length,12);
});
