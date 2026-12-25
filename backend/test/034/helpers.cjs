'use strict';
const assert=require('node:assert/strict');
const {randomBytes}=require('node:crypto');
const customers=require('../028/helpers.cjs');
const {setup,key}=require('../017/helpers.cjs');
const {runIncremental}=require('../../dist/database/migrations/incremental/run');
const {migrationId,checksum}=require('../../dist/database/migrations/incremental/product-manifest');
const {indiaDay}=require('../../dist/modules/settings/tax-rate.service');
const {readConfig}=require('../../dist/config/config');
const {testEnv}=require('../config-fixture.cjs');

const args=(mode,prior)=>['--local-034',mode,'--from=007','--to='+migrationId,
  ...(mode==='apply'?['--confirm=pointpal_test_016:'+migrationId]:[]),...(prior?['--resume='+prior]:[])];
const proof={writersStopped:true,restoreVerified:true,approvedChecksum:checksum};
const apply=(client,mode='apply',checkpoint,prior)=>runIncremental(client,args(mode,prior),{NODE_ENV:'test'},
  {...proof,stoppedRun:prior},checkpoint);
const hex=()=>randomBytes(32).toString('hex');
const keys=()=>({PRODUCT_ACTIVE_KID:'test',PRODUCT_RECEIPT_KEYRING:'test='+hex(),PRODUCT_REVIEW_KEY:hex(),PRODUCT_CURSOR_KEY:hex()});
const base='/api/v1/products';
const item=(sku='TEA-250',extra={})=>({sku,name:'Assam Tea '+sku,type:'goods',unit:'pack',retailPrice:'180',...extra});
const gst=(sku,extra={})=>item(sku,{priceMode:'inclusive',...extra});
async function harness(t,expand=true) {
  const h=await setup(t);
  assert.match(h.db.databaseName,/^pointpal_test_016_[a-f0-9]{12}$/);
  h.config.customers=readConfig({...testEnv(),...customers.keys()}).customers;
  h.config.products=readConfig({...testEnv(),...keys()}).products;
  await customers.apply(h.client);
  if(expand) await apply(h.client);
  const read=(a,path='',query={})=>h.send(a,'get',base+path).query(query);
  const post=(a,path,body)=>h.send(a,'post',base+path).send(body);
  const write=(a,path,body,k=key(),confirmation)=>{
    const req=h.send(a,/^\/[a-f0-9]{24}$/.test(path)?'patch':'post',base+path).set('Idempotency-Key',k);
    if(confirmation)req.set('Product-Duplicate-Confirmation',confirmation);
    return req.send(body);
  };
  const review=(a,operation,input,k,id)=>post(a,'/duplicate-check',{operation,input,id}).set('Idempotency-Key',k);
  const add=async(a,body)=>'/'+(await write(a,'',body).expect(201)).body.resultId;
  const version=async a=>(await h.get(a).expect(200)).body.version;
  const category=async(a,name='Synthetic 18',changes={})=>{
    await h.send(a,'post','/api/v1/settings/tax-rates').set('Idempotency-Key',key()).send({version:await version(a),
      categoryName:name,treatment:'taxable',rate:'18',effectiveFrom:indiaDay(),sourceRef:'fixture',...changes}).expect(201);
    const row=await h.db.collection('taxRates').findOne({tenantId:a.tenant._id,categoryName:name},{sort:{effectiveFrom:-1}});
    return {id:String(row.categoryId),rateId:String(row._id),version:row.version};
  };
  return {...h,read,post,write,review,add,category,settingsVersion:version};
}
module.exports={args,apply,proof,harness,base,item,gst,keys,key,migrationId,checksum,customers,indiaDay};
