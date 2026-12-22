require('reflect-metadata');
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {Test}=require('@nestjs/testing');
const {getConnectionToken}=require('@nestjs/mongoose');
const {testEnv}=require('../config-fixture.cjs');
const {signupInput,completionInput}=require('../registration-fixture.cjs');
const {syntheticGstin}=require('../../../test-support/gstin.cjs');
const {invoke,fingerprint,migrationId}=require('./helpers.cjs');
const {localClient}=require('../../dist/database/migrations/incremental/target');
const {localMigration}=require('../../dist/database/migrations/migrate');

test('006 accepts both real onboarding paths, rotation, replay revocation and logout',async t=>{
  assert.equal(process.env.POINTPAL_016_ISOLATED,'1');
  const name='pointpal_test_016';
  const client=localClient(name);
  t.after(()=>client.close());
  const db=client.db();
  assert((await invoke(client,'verify')).completed);
  assert.equal(await db.collection('users').countDocuments(),0,'Requires the fresh result of scenario A');
  Object.assign(process.env,testEnv());
  const uri=process.env.MONGODB_URI=process.env.MONGODB_URI.replace('/pointpal_test?', '/'+name+'?');
  assert.equal(new URL(uri).pathname,'/'+name);
  const {AppModule}=require('../../dist/app.module');
  const {SignupService,normalizeEmail}=require('../../dist/modules/auth/signup.service');
  const {VerificationService}=require('../../dist/modules/auth/verification.service');
  const {DeliveryEncryption}=require('../../dist/modules/auth/security');
  const {OnboardingService}=require('../../dist/modules/auth/onboarding.service');
  const {SessionService}=require('../../dist/modules/auth/session.service');
  const {authenticatedContext}=require('../../dist/common/authorization-policy');
  const module=await Test.createTestingModule({imports:[AppModule]}).compile();
  const app=module.createNestApplication({logger:false});
  t.after(()=>app.close());
  await app.init();
  const conn=await app.get(getConnectionToken()).asPromise();
  assert.equal(conn.db.databaseName,name);
  const sessions=app.get(SessionService);
  for(const gst of [false,true]){
    const input=signupInput();
    await app.get(SignupService).signup(input,randomUUID());
    const owner=await db.collection('users').findOne({emailNormalized:normalizeEmail(input.email)});
    const tenant=await db.collection('tenants').findOne({ownerId:owner._id});
    const job=await db.collection('outbox').findOne({tenantId:tenant._id});
    const token=app.get(DeliveryEncryption).decrypt(job.deliverySecret,String(job._id));
    await app.get(VerificationService).verify(token,randomUUID());
    const login=await sessions.login(input.email,input.password,randomUUID());
    const actor=authenticatedContext(await sessions.validateAccess(login.body.accessToken),randomUUID());
    const state=await app.get(OnboardingService).status(actor);
    const data=completionInput(state.version);
    if(gst) Object.assign(data,{registrationType:'regular',gstin:syntheticGstin('33')});
    await app.get(OnboardingService).complete(actor,data,randomUUID());
    const rotated=await sessions.refresh(login.token,randomUUID());
    assert.equal(rotated.body.onboardingStatus,'complete');
    assert.equal(rotated.expiresAt.getTime(),login.expiresAt.getTime());
    if(gst) await assert.rejects(sessions.refresh(login.token,randomUUID()),{status:401});
    else await sessions.logout(rotated.token,randomUUID());
    await assert.rejects(sessions.validateAccess(rotated.body.accessToken),{status:401});
  }
  assert.equal(await db.collection('auditLogs').countDocuments({action:'auth.onboarding.complete'}),2);
  const snapshot=await fingerprint(db);
  for(const mode of ['status','dry-run','apply']){
    const result=await localMigration(mode,uri,name);
    assert.equal(result.successor,migrationId);
    assert.deepEqual(result.blockers,[]);
  }
  assert.equal(await fingerprint(db),snapshot);
  assert.equal((await invoke(client,'verify')).inventory.applied,6);
});
