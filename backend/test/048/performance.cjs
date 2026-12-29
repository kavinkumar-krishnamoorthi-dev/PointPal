'use strict';
// Opt-in: POINTPAL_048_BENCHMARK=1. Synthetic bills in a random isolated database.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {mongo}=require('mongoose');
const {harness,bill,line,taxable,indiaDay,dayAgo}=require('./helpers.cjs');
const suppliers=require('../047/helpers.cjs');
const {oid}=require('../016/helpers.cjs');
const {billPage,billDirectory,supplierEvents}=require('../../dist/modules/purchases/purchase-query.service');
const skip=process.env.POINTPAL_048_BENCHMARK!=='1';
const p95=list=>Math.round([...list].sort((x,y)=>x-y)[Math.ceil(list.length*0.95)-1]);
const timed=async run=>{const start=performance.now();await run();return performance.now()-start};

test('posting 1, 25 and 100 lines, and ten bills at once',{skip,timeout:900000},async t=>{
  const h=await harness(t),a=await h.account(true),mill=await h.party(a),ids=[],report={};
  for(const name of ['purchaseRead','purchaseWrite','productWrite']) h.config.rates[name].limit=100000;
  for(let i=0;i<100;i++) ids.push(await h.product(a,'P'+i,{priceMode:'inclusive'}));
  const make=(count,from=0)=>bill(mill,ids.slice(from,from+count).map(id=>line(id,'3','33.35',taxable('18',true))),{billDiscountMinor:'77',receivedDate:indiaDay()});
  for(const [count,samples] of [[1,20],[25,20],[100,20]]) {
    const post=[],review=[],save=[];
    for(let i=0;i<samples;i++) {
      let path;
      save.push(await timed(async()=>{path=await h.draft(a,make(count))}));
      let body;
      review.push(await timed(async()=>{body=await h.confirm(a,path)}));
      post.push(await timed(()=>h.billSave(a,path+'/post',body).expect(200)));
    }
    report[count]={post:p95(post),median:Math.round(post.sort((x,y)=>x-y)[samples/2]),review:p95(review),save:p95(save)};
  }
  const together=async make10=>{
    const ready=[];
    for(let i=0;i<10;i++) { const path=await h.draft(a,make10(i)); ready.push([path,await h.confirm(a,path)]); }
    const samples=[];
    await Promise.all(ready.map(async([path,body])=>samples.push(await timed(()=>h.billSave(a,path+'/post',body).expect(200)))));
    return p95(samples);
  };
  report.tenSeparate=await together(i=>make(10,i*10));
  report.tenSameHundred=await together(()=>make(100));
  t.diagnostic(JSON.stringify(report));
  await h.verify();
  assert(report[100].post<2000,'100 lines '+report[100].post);
});
test('every list and history read stays on its index',{skip,timeout:900000},async t=>{
  const h=await harness(t),a=await h.account(true),{db,client}=h,tenantId=a.tenant._id,outletId=(await db.collection('outlets').findOne({tenantId}))._id;
  const owner={tenantId,outletId,userId:a.user._id},parties=Array.from({length:100},()=>oid()),bills=[],balances=[],payments=[],zero=suppliers.paise(0);
  for(let i=0;i<4000;i++) {
    const day=new Date(Date.UTC(2026,3,1+i%200)).toISOString().slice(0,10),partyId=parties[i%100],at=new Date();
    const b=suppliers.bill(owner,partyId,{supplierBillNumber:'N'+i,billNumberNormalized:'N'+i,businessDate:day,receivedDate:day});
    if(i%10===3) Object.assign(b,{status:'cancelled',cancellation:{date:'2026-12-01',reason:'x',valuationDifference:suppliers.dec('0'),actorId:a.user._id,createdAt:at}});
    const paid=i%10!==5,cancelled=b.status==='cancelled',total=suppliers.paise(118000);
    bills.push(b);
    balances.push(suppliers.balance(owner,partyId,118000,{sourceId:b._id,documentDate:day,lastEventDate:'2026-12-01',dueDate:i%20===5?day:undefined,
      ...(cancelled?{adjustedMinor:total,outstandingMinor:zero,open:false}:paid?{settledMinor:total,outstandingMinor:zero,open:false}:{})}));
    if(paid && !cancelled) payments.push({_id:oid(),tenantId,outletId,purchaseId:b._id,supplierId:partyId,actorId:a.user._id,kind:'payment',amountMinor:total,businessDate:'2026-12-01',method:'cash',createdAt:at});
  }
  for(const [name,rows] of [['purchases',bills],['documentBalances',balances],['supplierPayments',payments]])
    for(let i=0;i<rows.length;i+=1000) await db.collection(name).insertMany(rows.slice(i,i+1000));
  const session=client.startSession(),place={db,session,tenantId,outletId},report={};
  t.after(()=>session.endSession());
  const measure=async(name,run,most)=>{
    await db.command({profile:2});
    await run();
    await db.command({profile:0});
    const rows=await db.collection('system.profile').find({op:{$in:['query','command']},ns:/purchases|supplierPayments|documentBalances/,planSummary:{$exists:true}}).toArray();
    await db.collection('system.profile').drop();
    assert(rows.length,name);
    report[name]=rows.map(r=>[r.keysExamined,r.docsExamined]);
    for(const r of rows) {
      assert(/^IXSCAN/.test(r.planSummary) && !r.hasSortStage,name+' '+r.planSummary+r.hasSortStage);
      assert(r.docsExamined<=most,name+' '+r.docsExamined);
    }
  };
  const supplierId=String(parties[5]);
  const cases={all:[{},30],posted:[{view:'posted'},30],cancelled:[{view:'cancelled'},30],owed:[{view:'owed'},30],overdue:[{view:'overdue'},120],supplier:[{supplierId},30],
    supplierOwed:[{supplierId,view:'owed'},401],number:[{billNumber:'n12'},30],numberOwed:[{billNumber:'n1',view:'owed'},1200]};
  for(const [name,[query,most]] of Object.entries(cases)) await measure(name,()=>billPage(place,billDirectory(query)),most);
  const page=await billPage(place,billDirectory({})),last=page.at(-1);
  // The next page reads the last date again, and one day holds up to 20 bills here.
  await measure('next',()=>billPage(place,billDirectory({}),[String(last._id),last.date]),50);
  for(const party of [parties[3],parties[5],parties[7]]) await measure('events'+parties.indexOf(party),()=>supplierEvents(place,party,{},25),45);
  t.diagnostic(JSON.stringify(report));
});
