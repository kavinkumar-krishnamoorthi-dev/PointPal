'use strict';
// Explicit opt-in. Use only the random, empty, guarded local replica-set fixture.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {setTimeout:delay}=require('node:timers/promises');
const {monitorEventLoopDelay}=require('node:perf_hooks');
const {mongo}=require('mongoose');
const {harness,minimal,key,base}=require('./helpers.cjs');
const {listPlan,directory}=require('../../dist/modules/customers/customer-query.service');
const {syntheticGstin}=require('../../../test-support/gstin.cjs');
const id=()=>new mongo.ObjectId();
const now=new Date();
async function seed(h,owners) {
  const customers=h.db.collection('customers'),events=h.db.collection('auditLogs');
  for(const [i,o] of owners.entries()) {
    const tenantId=o.tenant._id;
    for(let start=0;start<(i?1000:50000);start+=1000) {
      const batch=Array.from({length:1000},(_,j)=>{
        const n=start+j;
        const name=(n<1000?'Shared ':'Customer ')+String(n).padStart(6,'0');
        const phone='9'+String(100000000+Math.floor(n/2));
        const email='buyer'+n+'@example.test';
        return {_id:id(),tenantId,name,nameKey:name.toLowerCase(),active:n%5!==0,
          ...(n%10<3?{}:{phone,phoneKey:'+91'+phone,email,emailKey:email}),
          ...(n%4?{registrationType:'unregistered'}:{registrationType:'regular',stateCode:'33',gstin:syntheticGstin('33').replace('0000',String(n/4%10000).padStart(4,'0')).replace('1Z',n>=40000?'2Z':'1Z')}),
          version:1,createdAt:now,updatedAt:now};
      });
      await customers.insertMany(batch);
      if(!start) {o.sample=batch[4];o.anchor=batch[888];}
      o.late=batch[997];
    }
  }
  const owner=owners[0];
  for(let b=0;b<100;b++) {
    const batch=Array.from({length:1000},(_,j)=>({_id:id(),tenantId:owner.tenant._id,actorId:owner.user._id,
      domain:'customers',targetType:'customer',targetId:owner.sample._id,customerVersion:b*1000+j+1,
      action:'customer.update',changedFields:['notes'],correlationId:'synthetic',createdAt:now,occurredAt:now}));
    await events.insertMany(batch);
  }
  assert.equal(await customers.countDocuments(),59000);
  assert.equal(await events.countDocuments({domain:'customers'}),100000);
}
async function plans(h,o) {
  const tenantId=o.tenant._id;
  const explain=async(label,collection,filter,sort,limit,hint)=>{
    const e=await h.db.collection(collection).find(filter,{hint}).sort(sort).limit(limit).explain('executionStats');
    const {nReturned,totalKeysExamined,totalDocsExamined}=e.executionStats;
    const plan=JSON.stringify(e.queryPlanner.winningPlan);
    console.log(JSON.stringify({label,nReturned,totalKeysExamined,totalDocsExamined,
      index:[...new Set([...plan.matchAll(/"indexName":"([^"]+)"/g)].map(x=>x[1]))],sort:plan.includes('"SORT"')}));
    assert(!plan.includes('"COLLSCAN"')&&!plan.includes('"SORT"'),label);
  };
  for(const [label,q,anchor] of [
    ['browse',{}],['late',{},o.late],['reverse',{sort:'nameDesc'},o.anchor],
    ['archived',{status:'archived',registrationType:'regular'}],['common',{mode:'name',term:'Shared'}],
    ['missing',{mode:'name',term:'Absent'}],['phone',{mode:'phone',term:o.sample.phone}],
    ['gstin',{mode:'gstin',term:o.sample.gstin}],
    ['filteredPhone',{mode:'phone',term:o.sample.phone,registrationType:'regular'}],
    ['filteredTax',{mode:'gstin',term:o.sample.gstin,registrationType:'regular'}]]) {
    const {filter,sort,hint}=listPlan(tenantId,directory(q,!!q.mode),anchor?[String(anchor._id),anchor.nameKey]:undefined);
    await explain(label,'customers',filter,sort,101,hint);
  }
  await explain('email','customers',{tenantId,active:true,emailKey:o.sample.email},{_id:1},11,'cm007_email');
  const activity={tenantId,domain:'customers',targetType:'customer',targetId:o.sample._id,
    action:{$in:Object.keys(require('../../dist/database/customer-schema').customerEvents)}};
  await explain('activity','auditLogs',activity,{occurredAt:-1,_id:-1},26,'cm007_activity');
  const early=await h.db.collection('auditLogs').find(activity).sort({occurredAt:1,_id:1}).limit(100).toArray();
  await explain('deepActivity','auditLogs',{...activity,$or:[{occurredAt:{$lt:now}},{occurredAt:now,_id:{$lt:early.at(-1)._id}}]},
    {occurredAt:-1,_id:-1},26,'cm007_activity');
}
test('028 representative HTTP and indexed plans', {timeout:570000},async t=>{
  assert.equal(process.env.POINTPAL_028_BENCHMARK,'1');
  const h=await harness(t);
  const owners=[];
  for(let i=0;i<10;i++) owners.push(await h.account(i%2===0));
  await seed(h,owners);
  await plans(h,owners[0]);
  await h.app.listen(0,'127.0.0.1');
  const origin=await h.app.getUrl();
  const stats={},faults={};
  const lag=monitorEventLoopDelay({resolution:50});
  lag.enable();
  t.after(()=>lag.disable());
  const round=async(index,measure)=>{
    const start=performance.now();
    await Promise.all(Array.from({length:20},async(_,n)=>{
      const slot=(index+n)%20;
      const owner=slot===16||slot===17?owners[0]:owners[(n+Math.floor(index/20))%10];
      const sample='/'+owner.sample._id;
      const label=slot<8?'browse':slot<13?'search':slot<16?'detail':slot<18?'activity':slot===18?'review':'write';
      let path='',body;
      const headers={Authorization:'Bearer '+owner.login.body.accessToken};
      if(label==='browse') path=slot===0?'?limit=100':slot===1?'?status=archived':slot===2?'?registrationType=regular':'';
      if(label==='detail') path=sample;
      if(label==='activity') path=sample+'/activity';
      if(label==='search') {
        path='/search';
        body=slot===8?{mode:'phone',term:owner.sample.phone}:slot===9?{mode:'gstin',term:owner.sample.gstin}:
          {mode:'name',term:slot===10?'Absent':'Shared'};
      }
      if(label==='review'||label==='write') {
        headers['Idempotency-Key']=key();
        body=minimal('Measured '+key());
        if(label==='review'){path='/duplicate-check';body={operation:'create',input:body};}
      }
      if(body) headers['Content-Type']='application/json';
      const begin=performance.now();
      const signal=AbortSignal.timeout(8000);
      const res=await fetch(origin+base+path,{method:body?'POST':'GET',headers,body:JSON.stringify(body),signal})
        .catch(error=>{
          const code=error.cause?.code;
          console.log('request interrupted',JSON.stringify({index,label,measure,deadline:signal.aborted,
            elapsed:Math.round(performance.now()-begin),code:/^[A-Z_]{2,40}$/.test(code)?code:'unknown'}));
          if(!signal.aborted) throw error;
          // Never replay an uncertain write. Include timeouts in the sample and fail after reporting.
          faults.deadline=(faults.deadline||0)+1;
          return null;
        });
      if(!res){
        if(measure)(stats[label]??=[]).push(performance.now()-begin);
        return;
      }
      const json=await res.json();
      if(res.status!==(label==='write'?201:200))faults[res.status]=(faults[res.status]||0)+1;
      else if(label==='detail') assert.equal(json.name,owner.sample.name);
      else if(label==='search' && slot===10) assert.equal(json.items.length,0);
      else if(label==='activity') assert.equal(json.items.length,25);
      if(measure)(stats[label]??=[]).push(performance.now()-begin);
    }));
    if(index===0) console.log('cold round ms',Math.round(performance.now()-start));
    await delay(Math.max(0,800-performance.now()+start));
  };
  const start=performance.now();
  let checkpoint=start+60000, sampleStart;
  for(let i=0;sampleStart===undefined||performance.now()-sampleStart<300000;i++){
    if(sampleStart===undefined && performance.now()-start>=60000) sampleStart=performance.now();
    await round(i,sampleStart!==undefined);
    if(performance.now()>=checkpoint){
      console.log('elapsed ms',Math.round(performance.now()-start),'rounds',i+1,'max loop delay ms',Math.round(lag.max/1e6));
      lag.reset();
      checkpoint+=60000;
    }
  }
  console.log('sample ms',Math.round(performance.now()-sampleStart));
  console.log('errors',JSON.stringify(faults),'peak process RSS KiB',process.resourceUsage().maxRSS);
  assert.equal(Object.keys(stats).length,6);
  for(const [label,times] of Object.entries(stats)){
    times.sort((a,b)=>a-b);
    const p=q=>+times[Math.ceil(times.length*q)-1].toFixed(1);
    console.log(JSON.stringify({label,n:times.length,p50:p(.50),p95:p(.95),p99:p(.99)}));
  }
  assert.deepEqual(faults,{});
});
