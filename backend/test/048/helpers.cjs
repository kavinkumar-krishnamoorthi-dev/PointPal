'use strict';
const assert=require('node:assert/strict');
const suppliers=require('../047/helpers.cjs');
const {key,indiaDay,inventory,minimal,registered}=suppliers;
const {item,opening,increase,decrease}=inventory;
const {syntheticGstin}=require('../../../test-support/gstin.cjs');
const base='/api/v1/purchases';
const all=['registrationLock','startsStock','zeroCost'];
const dayAgo=n=>new Date(Date.parse(indiaDay())-n*86400000).toISOString().slice(0,10);
const taxable=(rate,claimable)=>({treatment:'taxable',rate,...(claimable===undefined?{}:{claimable})});
let serial=0;
async function harness(t,expand=true) {
  const h=await suppliers.harness(t,expand);
  const bills=(a,path='',query={})=>h.send(a,'get',base+path).query(query);
  const save=(a,path,body,k=key())=>h.send(a,/^\/[a-f0-9]{24}$/.test(path)?'patch':'post',base+path).set('Idempotency-Key',k).send(body);
  const reverse=(a,payment,body,k=key())=>h.send(a,'post','/api/v1/supplier-payments/'+payment+'/reverse').set('Idempotency-Key',k).send(body);
  const draft=async(a,body)=>'/'+(await save(a,'',body).expect(201)).body.purchaseId;
  const review=async(a,path)=>(await bills(a,path+'/review').expect(200)).body;
  const detail=async(a,path)=>(await bills(a,path).expect(200)).body;
  const confirm=async(a,path)=>{
    const r=await review(a,path);
    assert.deepEqual(r.problems,[],JSON.stringify(r.problems));
    return {version:r.version,supplierVersion:r.supplierVersion,totalMinor:r.totals.totalMinor,acknowledge:r.required};
  };
  const post=async(a,path,k)=>save(a,path+'/post',await confirm(a,path),k);
  const posted=async(a,body)=>{const path=await draft(a,body);await post(a,path).then(r=>assert.equal(r.status,200,JSON.stringify(r.body)));return path};
  const pay=(a,path,version,amountMinor,extra={},k)=>save(a,path+'/payments',{version,amountMinor,date:indiaDay(),method:'UPI',...extra},k);
  const cancel=async(a,path,extra={},k)=>{
    const r=(await bills(a,path+'/cancellation').expect(200)).body;
    return save(a,path+'/cancel',{version:r.version,date:indiaDay(),reason:'Wrong bill',valuationDifference:r.valuationDifference??'0',...extra},k);
  };
  const party=async(a,name='Mill',extra)=>(await h.supplier(a,registered(name,extra))).slice(1);
  const plain=async(a,name='Farm',extra)=>(await h.supplier(a,minimal(name,extra))).slice(1);
  const product=async(a,sku,extra)=>(await h.add(a,item(sku,extra))).slice(1);
  const verify=()=>suppliers.apply(h.client,'verify');
  const transactions=(a,id,query={})=>h.suppliers(a,'/'+id+'/transactions',query);
  return {...h,bills,billSave:save,reverse,draft,billReview:review,detail,confirm,billPost:post,posted,pay,cancel,party,plain,product,verify,transactions};
}
const bill=(supplierId,lines,extra={})=>({supplierId,billNumber:'INV '+(++serial),billDate:dayAgo(5),receivedDate:dayAgo(5),priceMode:'exclusive',lines,...extra});
const line=(productId,quantity,unitPrice,gst,extra={})=>({productId,quantity,unitPrice,...(gst?{gst}:{}),...extra});
async function fails(req,status,code) {
  const res=await req;
  assert.equal(res.status,status,JSON.stringify(res.body));
  if(code) assert.equal(res.body.code,code);
  return res;
}
module.exports={...suppliers,harness,suppliers,base,all,dayAgo,taxable,bill,line,fails,item,opening,increase,decrease,syntheticGstin};
