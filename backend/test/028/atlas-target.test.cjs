'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {mongo}=require('mongoose');
const {fresh,businesses,invoke,mutable}=require('../016/helpers.cjs');
const {apply,args,migrationId,minimal}=require('./helpers.cjs');
const {parse007,targets007}=require('../../dist/database/migrations/incremental/customers');
const {parseCommand,grants,incrementalPermissions,atlasClient,checkedDatabase}=require('../../dist/database/migrations/incremental/target');
const {runIncremental}=require('../../dist/database/migrations/incremental/run');
const dev={NODE_ENV:'development'};
const atlas=['--atlas-sandbox','apply','--from=006','--to='+migrationId,'--confirm=pointpal_sandbox:'+migrationId];
const required=()=>parse007(atlas,dev).grants;
const names=list=>list.map(g=>g.collection+':'+g.action).sort();

test('007 Atlas scope, environment, version, confirmation and recovery arguments are exact',()=>{
  const command=parse007(atlas,dev);
  assert.equal(command.target,'atlas');
  assert.equal(command.mode,'apply');
  const run=require('node:crypto').randomUUID();
  assert.equal(parse007([...atlas,'--resume='+run],dev).resume,run);
  for(const mode of ['status','preflight','dry-run','verify']) {
    assert.equal(parse007(['--atlas-sandbox',mode,...atlas.slice(2,4)],dev).mode,mode);
    assert.throws(()=>parse007(['--atlas-sandbox',mode,...atlas.slice(2)],dev));
  }
  for(const invalid of [atlas.slice(0,4),[...atlas,'--force'],[...atlas,'--resume=1'],atlas.map(s=>s.replace('006','005')),
    atlas.map(s=>s.replace('sandbox:','other:')),atlas.map(s=>s.replace('apply','repair'))]) assert.throws(()=>parse007(invalid,dev));
  for(const extra of [{CI:'yes'},{NODE_TLS_REJECT_UNAUTHORIZED:'0'},{NODE_ENV:'test'},{NODE_ENV:'production'},{NODE_TEST_CONTEXT:'child'}])
    assert.throws(()=>parse007(atlas,{...dev,...extra}));
  assert.equal(targets007(atlas),true);
  assert.equal(targets007(args('apply')),true);
  assert.equal(targets007(['--atlas-sandbox','apply','--from=005','--to=006-business-settings-expand']),false);
  assert.throws(()=>parse007(args('apply'),dev));
  assert.throws(()=>parseCommand(atlas,dev));
});
test('007 Atlas connection rejects unapproved hosts, local clients and checkpoint hooks before commands',async()=>{
  const command=parse007(atlas,dev);
  for(const identity of ['pointpal_sandbox_user','pointpal-migration-user']) {
    const uri=['mongodb+srv:','',identity+':invalid@example.invalid/pointpal_sandbox'].join('/');
    assert.throws(()=>atlasClient(command,{...dev,ATLAS_MIGRATION_URI:uri}),/uri|host-pin/);
  }
  let used=false;
  const local={db:()=>({databaseName:'pointpal_test_016',command:()=>{used=true;}}),options:{directConnection:true,replicaSet:'rs0',
    hosts:[{host:'127.0.0.1',port:27017}]}};
  await assert.rejects(checkedDatabase(local,command),/atlas-target/);
  await assert.rejects(runIncremental(local,atlas,dev,undefined,async()=>{}),/no-atlas-hooks/);
  await assert.rejects(runIncremental(local,atlas,dev),/atlas-target/);
  assert.equal(used,false);
});
test('007 temporary role must match exactly and cannot be interchanged with 006',()=>{
  const info=list=>({authenticatedUsers:[{user:'pointpal-migration-user',db:'admin'}],
    authenticatedUserRoles:[{role:'sandbox_migration_role',db:'admin'}],
    authenticatedUserPrivileges:list.map(({collection,action})=>({resource:{db:'pointpal_sandbox',collection},actions:[action]}))});
  assert.equal(new Set(names(required())).size,required().length);
  incrementalPermissions(info(required()),required());
  assert.throws(()=>incrementalPermissions(info(grants),required()));
  assert.throws(()=>incrementalPermissions(info(required())));
  for(const mutate of [a=>a.pop(),a=>a[0].actions.push('remove'),a=>a[1].resource.db='other',a=>a[1].resource.cluster=true]) {
    const data=info(required());
    mutate(data.authenticatedUserPrivileges);
    assert.throws(()=>incrementalPermissions(data,required()));
  }
});
// Atlas enforces the role. The local server does not, so compare it with the commands each runner actually sends.
test('declared grants equal the operations that 006 and 007 perform',async t=>{
  const {db,client}=await fresh(t);
  const [one]=await businesses(db);
  await db.collection('customers').insertOne({...mutable(),...minimal('Sample'),tenantId:one.tenantId,active:true});
  const watch=new mongo.MongoClient('mongodb://127.0.0.1:27017/'+db.databaseName,
    {replicaSet:'rs0',directConnection:true,maxPoolSize:3,monitorCommands:true});
  t.after(()=>watch.close());
  let seen=new Set();
  const unknown=new Set();
  const actions={find:'find',aggregate:'find',count:'find',distinct:'find',listIndexes:'listIndexes',listCollections:'listCollections',
    insert:'insert',update:'update',createIndexes:'createIndex',collMod:'collMod'};
  const free=new Set(['hello','ping','getMore','endSessions','commitTransaction','abortTransaction','killCursors']);
  watch.on('commandStarted',({commandName,command})=>{
    if(free.has(commandName)) return;
    if(!actions[commandName]) { unknown.add(commandName); return; }
    seen.add((commandName==='listCollections'?'':command[commandName])+':'+actions[commandName]);
    for(const stage of command.pipeline??[]) if(stage.$lookup) seen.add(stage.$lookup.from+':find');
  });
  await invoke(watch);
  assert.deepEqual([...seen].sort(),names(grants));
  seen=new Set();
  assert.equal((await apply(watch)).inventory.applied,7);
  assert.deepEqual([...seen].sort(),names(required()));
  assert.deepEqual([...unknown],[]);
});
test('backup waiver is explicit, exclusive and never replaces the other apply prerequisites',async t=>{
  const {db,client}=await fresh(t);
  await businesses(db);
  const six=require('../../dist/database/migrations/incremental/manifest');
  const seven=require('../../dist/database/migrations/incremental/customer-manifest');
  const {args:args006}=require('../016/helpers.cjs');
  for(const [argv,checksum] of [[args006('apply'),six.checksum],[args('apply'),seven.checksum]]) {
    const waived={writersStopped:true,restoreVerified:false,backupWaived:true,approvedChecksum:checksum};
    for(const change of [{backupWaived:false},{backupWaived:'NO BACKUP'},{restoreVerified:true},{writersStopped:false},{approvedChecksum:'other'}])
      await assert.rejects(runIncremental(client,argv,{NODE_ENV:'test'},{...waived,...change}),/apply-prerequisites/);
    assert.equal((await runIncremental(client,argv,{NODE_ENV:'test'},waived)).completed,true);
  }
});
