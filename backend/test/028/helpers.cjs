'use strict';
const assert=require('node:assert/strict');
const {randomBytes}=require('node:crypto');
const {setup,key}=require('../017/helpers.cjs');
const {runIncremental}=require('../../dist/database/migrations/incremental/run');
const {migrationId,checksum}=require('../../dist/database/migrations/incremental/customer-manifest');
const {readConfig}=require('../../dist/config/config');
const {testEnv}=require('../config-fixture.cjs');

const args=(mode,prior)=>['--local-028',mode,'--from=006','--to='+migrationId,
  ...(mode==='apply'?['--confirm=pointpal_test_016:'+migrationId]:[]),...(prior?['--resume='+prior]:[])];
const apply=(client,mode='apply',checkpoint,prior)=>runIncremental(client,args(mode,prior),{NODE_ENV:'test'},
  {writersStopped:true,restoreVerified:true,approvedChecksum:checksum,stoppedRun:prior},checkpoint);
const hex=()=>randomBytes(32).toString('hex');
const keys=()=>({CUSTOMER_ACTIVE_KID:'test',CUSTOMER_RECEIPT_KEYRING:'test='+hex(),CUSTOMER_REVIEW_KEY:hex(),CUSTOMER_CURSOR_KEY:hex()});
const minimal=name=>({name,registrationType:'unregistered'});
const base='/api/v1/customers';
async function harness(t,expand=true) {
  const h=await setup(t);
  assert.match(h.db.databaseName,/^pointpal_test_016_[a-f0-9]{12}$/);
  h.config.customers=readConfig({...testEnv(),...keys()}).customers;
  if(expand) await apply(h.client);
  const get=(a,path='')=>h.send(a,'get',base+path);
  const post=(a,path,body)=>h.send(a,'post',base+path).send(body);
  const write=(a,path,body,k=key(),confirmation)=>{
    const req=h.send(a,/^\/[a-f0-9]{24}$/.test(path)?'patch':'post',base+path).set('Idempotency-Key',k);
    if(confirmation)req.set('Customer-Duplicate-Confirmation',confirmation);
    return req.send(body);
  };
  const review=(a,operation,input,k,id)=>post(a,'/duplicate-check',{operation,input,id}).set('Idempotency-Key',k);
  return {...h,getCustomer:get,post,write,review};
}
module.exports={args,apply,harness,base,minimal,keys,key,migrationId};
