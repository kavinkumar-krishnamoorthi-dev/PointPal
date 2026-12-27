'use strict';
const {randomBytes}=require('node:crypto');
const {mongo}=require('mongoose');
const inventory=require('../041/helpers.cjs');
const {oid}=require('../016/helpers.cjs');
const {runIncremental}=require('../../dist/database/migrations/incremental/run');
const {migrationId,checksum}=require('../../dist/database/migrations/incremental/purchase-manifest');
const {readConfig}=require('../../dist/config/config');
const {testEnv}=require('../config-fixture.cjs');
const {syntheticGstin}=require('../../../test-support/gstin.cjs');
const {key,indiaDay}=inventory;

const args=(mode,prior)=>['--local-047',mode,'--from=009','--to='+migrationId,
  ...(mode==='apply'?['--confirm=pointpal_test_016:'+migrationId]:[]),...(prior?['--resume='+prior]:[])];
const proof={writersStopped:true,restoreVerified:true,approvedChecksum:checksum};
const apply=(client,mode='apply',checkpoint,prior)=>runIncremental(client,args(mode,prior),{NODE_ENV:'test'},
  {...proof,stoppedRun:prior},checkpoint);
const hex=()=>randomBytes(32).toString('hex');
const keys=()=>({PURCHASES_ACTIVE_KID:'test',PURCHASES_RECEIPT_KEYRING:'test='+hex(),PURCHASES_CURSOR_KEY:hex(),PURCHASES_REVIEW_KEY:hex()});
const base='/api/v1/suppliers';
const minimal=(name,extra={})=>({name,registrationType:'unregistered',...extra});
const registered=(name,extra={})=>({name,registrationType:'regular',gstin:syntheticGstin('33'),stateCode:'33',...extra});
const dec=v=>mongo.Decimal128.fromString(v), paise=v=>mongo.Long.fromNumber(v);
const defined=doc=>Object.fromEntries(Object.entries(doc).filter(([,v])=>v!==undefined));

// One consistent posted bill: ten at 100 plus 18%, claimable, same state.
function bill(o,supplierId=oid(),change={}) {
  const at=new Date(), businessDate='2026-06-10', zero=paise(0), scope={tenantId:o.tenantId,outletId:o.outletId};
  const party={legalName:'Synthetic',registrationType:'regular',gstin:syntheticGstin('33'),stateCode:'33'};
  const tax={cgstMinor:paise(9000),sgstMinor:paise(9000),utgstMinor:zero,igstMinor:zero,cessMinor:zero};
  return {_id:oid(),...scope,supplierId,supplierBillNumber:'INV 7',billNumberNormalized:'INV7',fiscalYear:'2026-27',businessDate,
    receivedDate:businessDate,status:'posted',priceMode:'exclusive',supplier:party,buyer:party,placeOfSupply:'33',
    lines:[{lineId:'1',productId:oid(),sku:'A',name:'Item',type:'goods',unit:'pack',quantity:dec('10'),unitPrice:dec('100'),
      gst:{treatment:'taxable',rate:dec('18'),claimable:true},grossMinor:paise(100000),allocatedDiscountMinor:zero,taxableMinor:paise(100000),
      tax:{treatment:'taxable',rate:dec('18'),...tax,recoverableMinor:paise(18000)},totalMinor:paise(118000),inventoryValue:dec('1000')}],
    totals:{grossMinor:paise(100000),discountMinor:zero,taxableMinor:paise(100000),...tax,roundingMinor:zero,totalMinor:paise(118000)},
    postedAt:at,postedBy:o.userId,createdBy:o.userId,version:2,createdAt:at,updatedAt:at,...change};
}
function balance(o,partyId,total,change={}) {
  const at=new Date(), zero=paise(0);
  return defined({_id:oid(),tenantId:o.tenantId,outletId:o.outletId,sourceType:'purchase',sourceId:oid(),partyId,originalMinor:paise(total),
    adjustedMinor:zero,settledMinor:zero,refundedMinor:zero,outstandingMinor:paise(total),creditMinor:zero,returnedLines:[],open:total>0,
    documentDate:'2026-06-10',lastEventDate:'2026-06-10',version:1,createdAt:at,updatedAt:at,...change});
}
async function harness(t,expand=true) {
  const h=await inventory.harness(t);
  const settings=readConfig({...testEnv(),...keys()}).purchases;
  h.config.purchases=settings;
  if(expand) await apply(h.client);
  const get=(a,path='',query={})=>h.send(a,'get',base+path).query(query);
  const post=(a,path,body)=>h.send(a,'post',base+path).send(body);
  const write=(a,path,body,k=key(),confirmation)=>{
    const req=h.send(a,/^\/[a-f0-9]{24}$/.test(path)?'patch':'post',base+path).set('Idempotency-Key',k);
    if(confirmation) req.set('Supplier-Duplicate-Confirmation',confirmation);
    return req.send(body);
  };
  const review=(a,operation,input,k,id)=>post(a,'/duplicate-check',{operation,input,id}).set('Idempotency-Key',k);
  const add=async(a,body)=>'/'+(await write(a,'',body).expect(201)).body.resultId;
  return {...h,suppliers:get,supplierPost:post,supplierWrite:write,supplierReview:review,supplier:add};
}
module.exports={args,apply,proof,keys,harness,base,minimal,registered,bill,balance,dec,paise,defined,migrationId,checksum,inventory,key,indiaDay};
