'use strict';
const assert=require('node:assert/strict');
const {randomBytes}=require('node:crypto');
const products=require('../034/helpers.cjs');
const {runIncremental}=require('../../dist/database/migrations/incremental/run');
const {migrationId,checksum}=require('../../dist/database/migrations/incremental/inventory-manifest');
const {readConfig}=require('../../dist/config/config');
const {testEnv}=require('../config-fixture.cjs');
const {key,indiaDay,item}=products;

const args=(mode,prior)=>['--local-041',mode,'--from=008','--to='+migrationId,
  ...(mode==='apply'?['--confirm=pointpal_test_016:'+migrationId]:[]),...(prior?['--resume='+prior]:[])];
const proof={writersStopped:true,restoreVerified:true,approvedChecksum:checksum};
const apply=(client,mode='apply',checkpoint,prior)=>runIncremental(client,args(mode,prior),{NODE_ENV:'test'},
  {...proof,stoppedRun:prior},checkpoint);
const hex=()=>randomBytes(32).toString('hex');
const keys=()=>({INVENTORY_ACTIVE_KID:'test',INVENTORY_RECEIPT_KEYRING:'test='+hex(),INVENTORY_CURSOR_KEY:hex()});
const base='/api/v1/inventory';
const all=['registrationLock','zeroCost'];
const opening=(productId,quantity,unitCost,extra={})=>({productId,kind:'opening',quantity,...(unitCost===undefined?{}:{unitCost}),
  businessDate:indiaDay(),version:0,acknowledge:all,...extra});
const increase=(productId,version,quantity,unitCost,extra={})=>({productId,kind:'increase',quantity,unitCost,reason:'found',
  businessDate:indiaDay(),version,...extra});
const decrease=(productId,version,quantity,extra={})=>({productId,kind:'decrease',quantity,reason:'damaged',
  businessDate:indiaDay(),version,...extra});
async function harness(t,expand=true) {
  const h=await products.harness(t);
  h.config.inventory=readConfig({...testEnv(),...keys()}).inventory;
  if(expand) await apply(h.client);
  const get=(a,path='',query={})=>h.send(a,'get',base+path).query(query);
  const save=(a,body,k=key())=>h.send(a,'post',base+'/adjustments').set('Idempotency-Key',k).send(body);
  const preview=(a,body)=>h.send(a,'post',base+'/adjustments/preview').send(body);
  const goods=async(a,sku,extra)=>(await h.add(a,item(sku,extra))).slice(1);
  const stocked=async(a,sku,quantity,unitCost,extra)=>{
    const id=await goods(a,sku,extra);
    await save(a,opening(id,quantity,unitCost)).expect(201);
    return id;
  };
  const stock=async(a,id)=>(await get(a,'/products/'+id).expect(200)).body;
  return {...h,stockGet:get,save,preview,goods,stocked,stock};
}
async function fails(req,status,code) {
  const res=await req;
  assert.equal(res.status,status,JSON.stringify(res.body));
  if(code) assert.equal(res.body.code,code);
  return res;
}
module.exports={args,apply,proof,keys,harness,base,opening,increase,decrease,fails,migrationId,checksum,products,key,indiaDay,item};
