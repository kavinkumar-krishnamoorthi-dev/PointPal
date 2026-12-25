'use strict';
// Opt-in: POINTPAL_034_WORKLOAD=1. Twenty clients against a synthetic catalog in a random isolated database.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {setTimeout:delay}=require('node:timers/promises');
const {mongo}=require('mongoose');
const {harness,item,key,base}=require('./helpers.cjs');
const now=new Date(), money=mongo.Decimal128.fromString('100');
const targets={browse:1000,search:1000,options:1000,detail:750,activity:1000,review:750,write:1500};

async function seed(h,owners) {
  for(const [i,o] of owners.entries()) for(let start=0;start<(i?1000:20000);start+=1000) {
    const actor=o.user._id;
    const batch=Array.from({length:1000},(_,j)=>{
      const n=String(start+j).padStart(5,'0'),name=(start+j<1000?'Shared ':'Item ')+n,archived=(start+j)%5===1,group='Group '+(start+j)%50;
      return {_id:new mongo.ObjectId(),tenantId:o.tenant._id,sku:'SKU-'+n,skuNormalized:'SKU-'+n,name,nameKey:name.toLowerCase(),
        type:'goods',unit:'piece',retailPrice:money,category:group,categoryKey:group.toLowerCase(),barcode:'B'+n,
        ...(i%2?{}:{priceMode:'inclusive'}),active:!archived,version:1,createdAt:now,updatedAt:now,createdBy:actor,updatedBy:actor,
        ...(archived?{archivedAt:now,archivedBy:actor}:{})};
    });
    await h.db.collection('products').insertMany(batch);
    if(!start) o.sample=batch[4];
  }
  const o=owners[0];
  for(let b=0;b<20;b++) await h.db.collection('auditLogs').insertMany(Array.from({length:1000},(_,j)=>({tenantId:o.tenant._id,
    actorId:o.user._id,domain:'products',targetType:'product',targetId:o.sample._id,productVersion:b*1000+j+1,action:'product.update',
    changedFields:['name'],correlationId:'synthetic',createdAt:now,occurredAt:now})));
}
test('034 sustained product workload',{skip:process.env.POINTPAL_034_WORKLOAD!=='1',timeout:570000},async t=>{
  const h=await harness(t),owners=[];
  for(let i=0;i<10;i++) owners.push(await h.account(i%2===0));
  await seed(h,owners);
  await h.app.listen(0,'127.0.0.1');
  const origin=await h.app.getUrl(),stats={},faults={};
  const round=async(index,measure)=>{
    const start=performance.now();
    await Promise.all(Array.from({length:20},async(_,n)=>{
      const slot=(index+n)%20,label=slot<7?'browse':slot<12?'search':slot<14?'options':slot<16?'detail':slot<18?'activity':slot===18?'review':'write';
      const o=label==='activity'?owners[0]:owners[(n+Math.floor(index/20))%10], sample='/'+o.sample._id;
      const headers={Authorization:'Bearer '+o.login.body.accessToken};
      let body,path={browse:['','?limit=100','?status=archived','?category=Group%207'][slot%4],
        search:['?mode=name&term=Shared','?mode=sku&term=sku-00','?mode=barcode&term=B00004','?mode=name&term=Absent'][slot%4],
        options:'/options',detail:sample,activity:sample+'/activity',review:'/duplicate-check',write:''}[label];
      if(label==='review'||label==='write') {
        const input=item(('N-'+key()).replaceAll('_','x').slice(0,30)+'0',{barcode:label==='review'?'B00004':undefined,
          ...(owners.indexOf(o)%2?{}:{priceMode:'inclusive'})});
        body=label==='review'?{operation:'create',input}:input;
        Object.assign(headers,{'Idempotency-Key':key(),'Content-Type':'application/json'});
      }
      const begin=performance.now();
      const res=await fetch(origin+base+path,{method:body?'POST':'GET',headers,body:JSON.stringify(body),signal:AbortSignal.timeout(8000)}).catch(()=>null);
      const json=await res?.json();
      if(res?.status!==(label==='write'?201:200)) faults[res?.status??'network']=(faults[res?.status??'network']||0)+1;
      else if(label==='review') assert.equal(json.level,'warning');
      if(measure) (stats[label]??=[]).push(performance.now()-begin);
    }));
    await delay(Math.max(0,800-performance.now()+start));
  };
  const start=performance.now();
  let sample;
  for(let i=0;sample===undefined||performance.now()-sample<300000;i++) {
    if(sample===undefined && performance.now()-start>=60000) sample=performance.now();
    await round(i,sample!==undefined);
  }
  for(const [label,times] of Object.entries(stats)) {
    times.sort((a,b)=>a-b);
    const p=q=>Math.round(times[Math.ceil(times.length*q)-1]);
    t.diagnostic(JSON.stringify({label,n:times.length,p50:p(.5),p95:p(.95),p99:p(.99),target:targets[label]}));
  }
  t.diagnostic('faults '+JSON.stringify(faults)+' rssKiB '+process.resourceUsage().maxRSS);
  assert.deepEqual(faults,{});
  for(const [label,limit] of Object.entries(targets)) assert(stats[label][Math.ceil(stats[label].length*.95)-1]<limit,label);
});
