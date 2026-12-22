'use strict';
const { mongo } = require('mongoose');
const assert = require('node:assert/strict');
const { randomBytes, createHash } = require('node:crypto');
const { syntheticGstin } = require('../../../test-support/gstin.cjs');
const { completionInput } = require('../registration-fixture.cjs');
const { operations, ledger } = require('../../dist/database/atlas/plan');
const { localClient, checkedDatabase } = require('../../dist/database/migrations/incremental/target');
const { migrationId, checksum } = require('../../dist/database/migrations/incremental/manifest');
const { runIncremental } = require('../../dist/database/migrations/incremental/run');
const { localMigration } = require('../../dist/database/migrations/migrate');
const env = { NODE_ENV:'test' };
const proof = {writersStopped:true,restoreVerified:true,approvedChecksum:checksum};
const args = mode => ['--local-016',mode,'--from=005','--to='+migrationId,
  ...(mode==='apply'?['--confirm=pointpal_test_016:'+migrationId]:[])];
const invoke = (client,mode='apply',hook,prior) => runIncremental(client,
  [...args(mode),...(prior?['--resume='+prior]:[])],env,{...proof,stoppedRun:prior},hook);
const oid = () => new mongo.ObjectId();
const now = new Date('2026-01-01T00:00:00Z');
const mutable = () => ({_id:oid(),createdAt:now,updatedAt:now,version:1});
async function fresh(t, real=false) {
  assert.equal(process.env.POINTPAL_016_ISOLATED,'1');
  const name = real ? 'pointpal_test_016' : 'pointpal_test_016_'+randomBytes(6).toString('hex');
  const client=localClient(name);
  t.after(async()=>client.close());
  const db=await checkedDatabase(client,{target:'local',mode:'status'});
  assert.equal((await db.listCollections().toArray()).length,0,'Expected a new synthetic namespace');
  if(real) {
    const uri='mongodb://127.0.0.1:27017/'+name+'?replicaSet=rs0';
    const result=await localMigration('apply',uri,name);
    assert.deepEqual(result.blockers,[]);
    assert.equal(result.onboardingPin.applied,true);
  }
  // The local 001–005 CLI only creates the nine original validated collections.
  const existing = new Set((await db.listCollections().toArray()).map(o=>o.name));
  for(const step of operations) {
    if(existing.has(step.name) || (real && step.action==='record')) continue;
    if(step.action==='create') await db.createCollection(step.name,step.options);
    if(step.action==='index') await db.collection(step.name).createIndexes([step.index]);
    if(step.action==='collMod') await db.command({collMod:step.name,...step.options});
    if(step.action==='record') await db.collection(ledger).insertOne({_id:step.name,appliedAt:now});
  }
  return {db,client};
}
async function businesses(db) {
  const ids=[];
  for(const type of ['regular','unregistered']) {
    const userId=oid(), tenantId=oid(), member=oid(), outletId=oid();
    const email=type+'@example.test';
    await db.collection('users').insertOne({...mutable(),_id:userId,name:'Synthetic',email,emailNormalized:email,
      passwordHash:'unusable',status:'active',authVersion:1,verifiedAt:now});
    await db.collection('tenants').insertOne({...mutable(),_id:tenantId,ownerId:userId,name:'Signup label',status:'active',onboardingStatus:'complete'});
    await db.collection('memberships').insertOne({...mutable(),_id:member,tenantId,userId,status:'active',role:'owner'});
    const {outletAddress,phone,...fields}=completionInput();
    await db.collection('outlets').insertOne({...mutable(),_id:outletId,tenantId,name:'Main Outlet',active:true,timezone:'Asia/Kolkata',address:outletAddress});
    await db.collection('settings').insertOne({...mutable(),tenantId,...fields,currency:'INR',timezone:'Asia/Kolkata',
      registrationType:type,...(type==='regular'?{gstin:syntheticGstin('33')}:{})});
    await db.collection('auditLogs').insertOne({tenantId,actorId:userId,action:'auth.onboarding.complete',
      targetType:'tenant',targetId:tenantId,occurredAt:now,createdAt:now,correlationId:'synthetic',after:{version:2}});
    ids.push({tenantId,userId,member,outletId});
  }
  return ids;
}
async function fingerprint(db,only) {
  const hash=createHash('sha256');
  const objects=await db.listCollections().toArray();
  for(const x of objects.sort((a,b)=>a.name.localeCompare(b.name))) {
    if(only && !only.includes(x.name))continue;
    const coll=db.collection(x.name);
    hash.update(mongo.BSON.serialize({name:x.name,options:x.options,indexes:(await coll.indexes()).sort((a,b)=>a.name.localeCompare(b.name))}));
    for await(const row of coll.find({},{raw:true}).sort({_id:1}))hash.update(row);
  }
  return hash.digest('hex');
}
function rate(tenantId) {
  return {...mutable(),tenantId,categoryId:oid(),categoryName:'Synthetic',treatment:'taxable',
    effectiveFrom:'2026-01-01',rate:mongo.Decimal128.fromString('1.234567'),sourceRef:'fixture'};
}
module.exports={fresh,businesses,oid,now,mutable,invoke,env,args,proof,ledger,migrationId,fingerprint,rate};
