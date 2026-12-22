require('reflect-metadata');
const assert=require('node:assert/strict');
const {randomUUID,randomBytes}=require('node:crypto');
const {Test}=require('@nestjs/testing');
const {getConnectionToken}=require('@nestjs/mongoose');
const request=require('supertest');
const {syntheticGstin}=require('../../../test-support/gstin.cjs');
const {fresh,invoke}=require('../016/helpers.cjs');
const {testEnv}=require('../config-fixture.cjs');
const {signupInput,completionInput}=require('../registration-fixture.cjs');
const {readConfig}=require('../../dist/config/config');
const {pointpalConfig}=require('../../dist/config/provider');
const {authenticatedContext}=require('../../dist/common/authorization-policy');
const {SignupService,normalizeEmail}=require('../../dist/modules/auth/signup.service');
const {SessionService}=require('../../dist/modules/auth/session.service');
const {VerificationService}=require('../../dist/modules/auth/verification.service');
const {DeliveryEncryption}=require('../../dist/modules/auth/security');
const {SettingsMutationService}=require('../../dist/modules/settings/mutation.service');
const key=()=>randomBytes(24).toString('base64url');
const profile=(version,changes)=>({section:'profile',version,changes});
const outlet=(version,outletVersion,changes)=>({section:'outlet',version,outletVersion,changes});
const base='/api/v1/settings';
const newKey=()=>randomBytes(32).toString('hex');

async function setup(t,expand=true,mediaRoot){
  assert.equal(process.env.NODE_ENV,'test');
  assert.equal(process.env.POINTPAL_017_ISOLATED,'1');
  const {db,client}=await fresh(t);
  assert.match(db.databaseName,/^pointpal_test_016_[a-f0-9]{12}$/);
  if(expand) await invoke(client);
  const env={...testEnv(),SETTINGS_RECEIPT_KEY:newKey(),SETTINGS_CURSOR_KEY:newKey()};
  const config=readConfig(env);
  if(mediaRoot)config.mediaRoot=mediaRoot;
  // Only replace the namespace after the synthetic helper checks the loopback primary.
  const url=new URL(config.mongoUri);
  assert.equal(url.hostname,'127.0.0.1');
  assert.equal(url.port,'27017');
  url.pathname='/'+db.databaseName;
  config.mongoUri=url.toString();
  const {AppModule}=require('../../dist/app.module');
  const {configureApp}=require('../../dist/main');
  const logs=[];
  const logger={log(){},warn(m){logs.push(String(m));},error(m){logs.push(String(m));}};
  const module=await Test.createTestingModule({imports:[AppModule]}).overrideProvider(pointpalConfig.KEY).useValue(config).compile();
  const app=module.createNestApplication({logger});
  t.after(()=>app.close());
  configureApp(app);
  await app.init();
  const connection=await app.get(getConnectionToken()).asPromise();
  assert.equal(connection.db.databaseName,db.databaseName);
  const sessions=app.get(SessionService);
  const mutation=app.get(SettingsMutationService);
  const http=request(app.getHttpServer());
  const send=(owner,method='get',path=base)=>{
    const op=http[method](path);
    if(owner)op.set('Authorization','Bearer '+owner.login.body.accessToken);
    return op;
  };
  const get=(owner,receipt)=>receipt?send(owner).set('Settings-Receipt-Key',receipt):send(owner);
  const change=(owner,body,id=key())=>send(owner,'patch').set('Idempotency-Key',id).send(body);
  const verify=(owner,version,purpose='payment',password=owner.input.password)=>
    send(owner,'post',base+'/verify-password').send({version,purpose,currentPassword:password});
  const audit=(owner,query={})=>send(owner,'get',base+'/audit').query(query);
  const context=async login=>authenticatedContext(await sessions.validateAccess(login.body.accessToken),randomUUID());
  async function account(gst=false,complete=true){
    const input=signupInput();
    await app.get(SignupService).signup(input,randomUUID());
    const user=await db.collection('users').findOne({emailNormalized:normalizeEmail(input.email)});
    const tenant=await db.collection('tenants').findOne({ownerId:user._id});
    const job=await db.collection('outbox').findOne({tenantId:tenant._id});
    const raw=app.get(DeliveryEncryption).decrypt(job.deliverySecret,String(job._id));
    await app.get(VerificationService).verify(raw,randomUUID());
    const login=await sessions.login(input.email,input.password,randomUUID());
    const owner={input,user,tenant,login};
    const result=await send(owner,'get','/api/v1/auth/onboarding').expect(200);
    const data=completionInput(result.body.version);
    if(gst)Object.assign(data,{registrationType:'regular',gstin:syntheticGstin('33')});
    const submit=body=>send(owner,'post','/api/v1/auth/onboarding/complete').send(body);
    if(complete)await submit(data).expect(200);
    return {...owner,data,submit,actor:await context(login)};
  }
  return {db,client,app,logs,connection,config,account,sessions,context,mutation,send,get,change,verify,audit};
}
module.exports={setup,profile,outlet,key,base};
