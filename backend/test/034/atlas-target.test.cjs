'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {mongo}=require('mongoose');
const {fresh,businesses,invoke}=require('../016/helpers.cjs');
const {apply,args,checksum,customers,migrationId}=require('./helpers.cjs');
const {parse007}=require('../../dist/database/migrations/incremental/customers');
const {parse008,targets008}=require('../../dist/database/migrations/incremental/products');
const {parseCommand,incrementalPermissions,atlasClient,checkedDatabase}=require('../../dist/database/migrations/incremental/target');
const {runIncremental}=require('../../dist/database/migrations/incremental/run');
const dev={NODE_ENV:'development'};
const atlas=['--atlas-sandbox','apply','--from=007','--to='+migrationId,'--confirm=pointpal_sandbox:'+migrationId];
const required=()=>parse008(atlas,dev).grants;
const names=list=>list.map(g=>g.collection+':'+g.action).sort();

test('008 Atlas scope, environment, version, confirmation and recovery arguments are exact',()=>{
  // The Atlas target must not change the reviewed migration.
  assert.equal(checksum,'775626ea45f5abbce2c0a47a494a384eb7b7f490c206c692cc181a4f7d3024cf');
  const command=parse008(atlas,dev),run=randomUUID();
  assert.deepEqual([command.target,command.mode],['atlas','apply']);
  assert.equal(parse008([...atlas,'--resume='+run],dev).resume,run);
  for(const mode of ['status','preflight','dry-run','verify']) {
    assert.equal(parse008(['--atlas-sandbox',mode,...atlas.slice(2,4)],dev).mode,mode);
    assert.throws(()=>parse008(['--atlas-sandbox',mode,...atlas.slice(2)],dev));
  }
  for(const invalid of [atlas.slice(0,4),[...atlas,'--force'],[...atlas,'--resume=1'],atlas.map(s=>s.replace('007','006')),
    atlas.map(s=>s.replace('sandbox:','other:')),atlas.map(s=>s.replace('apply','repair'))]) assert.throws(()=>parse008(invalid,dev));
  for(const extra of [{CI:'yes'},{NODE_TLS_REJECT_UNAUTHORIZED:'0'},{NODE_ENV:'test'},{NODE_ENV:'production'},{NODE_TEST_CONTEXT:'child'}])
    assert.throws(()=>parse008(atlas,{...dev,...extra}));
  assert.deepEqual([atlas,args('apply'),atlas.map(s=>s.replace(migrationId,customers.migrationId))].map(targets008),[true,true,false]);
  assert.throws(()=>parse008(args('apply'),dev));
  assert.throws(()=>parse007(atlas,dev));
  assert.throws(()=>parseCommand(atlas,dev));
});
test('008 Atlas connection rejects unapproved hosts, local clients and checkpoint hooks before commands',async()=>{
  const command=parse008(atlas,dev);
  const uri=['mongodb+srv:','','pointpal-migration-user:invalid@example.invalid/pointpal_sandbox'].join('/');
  assert.throws(()=>atlasClient(command,{...dev,ATLAS_MIGRATION_URI:uri}),/uri|host-pin/);
  let used=false;
  const local={db:()=>({databaseName:'pointpal_test_016',command:()=>{used=true;}}),options:{directConnection:true,replicaSet:'rs0',
    hosts:[{host:'127.0.0.1',port:27017}]}};
  await assert.rejects(checkedDatabase(local,command),/atlas-target/);
  await assert.rejects(runIncremental(local,atlas,dev,undefined,async()=>{}),/no-atlas-hooks/);
  await assert.rejects(runIncremental(local,atlas,dev),/atlas-target/);
  assert.equal(used,false);
});
test('008 temporary role must match exactly and cannot reuse the 007 role',()=>{
  const info=list=>({authenticatedUsers:[{user:'pointpal-migration-user',db:'admin'}],
    authenticatedUserRoles:[{role:'sandbox_migration_role',db:'admin'}],
    authenticatedUserPrivileges:list.map(({collection,action})=>({resource:{db:'pointpal_sandbox',collection},actions:[action]}))});
  const seven=parse007(['--atlas-sandbox','status','--from=006','--to='+customers.migrationId],dev).grants;
  assert.equal(new Set(names(required())).size,required().length);
  incrementalPermissions(info(required()),required());
  assert.throws(()=>incrementalPermissions(info(seven),required()));
  assert.throws(()=>incrementalPermissions(info(required()),seven));
  const excess=info(required());
  excess.authenticatedUserPrivileges[0].actions.push('remove');
  assert.throws(()=>incrementalPermissions(excess,required()));
});
// Atlas enforces the role. The local server does not, so compare it with the commands the runner actually sends.
test('declared 008 grants equal the operations it performs, and a waiver is explicit',async t=>{
  const {db,client}=await fresh(t);
  await businesses(db);
  await invoke(client);
  await customers.apply(client);
  const watch=new mongo.MongoClient('mongodb://127.0.0.1:27017/'+db.databaseName,
    {replicaSet:'rs0',directConnection:true,maxPoolSize:3,monitorCommands:true});
  t.after(()=>watch.close());
  const seen=new Set(),unknown=new Set();
  const actions={find:'find',aggregate:'find',count:'find',distinct:'find',listIndexes:'listIndexes',listCollections:'listCollections',
    insert:'insert',update:'update',createIndexes:'createIndex',collMod:'collMod'};
  const free=new Set(['hello','ping','getMore','endSessions','commitTransaction','abortTransaction','killCursors']);
  watch.on('commandStarted',({commandName,command})=>{
    if(free.has(commandName)) return;
    if(!actions[commandName]) { unknown.add(commandName); return; }
    seen.add((commandName==='listCollections'?'':command[commandName])+':'+actions[commandName]);
    for(const stage of command.pipeline??[]) if(stage.$lookup) seen.add(stage.$lookup.from+':find');
  });
  const waived={writersStopped:true,restoreVerified:false,backupWaived:true,approvedChecksum:checksum};
  for(const change of [{backupWaived:false},{restoreVerified:true},{writersStopped:false},{approvedChecksum:'other'}])
    await assert.rejects(runIncremental(client,args('apply'),{NODE_ENV:'test'},{...waived,...change}),/apply-prerequisites/);
  assert.equal((await runIncremental(watch,args('apply'),{NODE_ENV:'test'},waived)).inventory.applied,8);
  await apply(watch,'verify');
  assert.deepEqual([...seen].sort(),names(required()));
  assert.deepEqual([...unknown],[]);
});
