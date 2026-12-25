'use strict';
// Opt-in: POINTPAL_034_BENCHMARK=1. Synthetic catalog in a random isolated database.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {Types,mongo}=require('mongoose');
const {harness}=require('./helpers.cjs');
const {directory,listPlan}=require('../../dist/modules/products/product-query.service');
const now=new Date('2026-01-01T00:00:00Z');
const money=v=>mongo.Decimal128.fromString(v);
const stages=p=>p?[p.stage,...stages(p.inputStage),...(p.inputStages??[]).flatMap(stages)]:[];
test('10,000-product catalog plans and latency',{skip:process.env.POINTPAL_034_BENCHMARK!=='1',timeout:600000},async t=>{
  const h=await harness(t),a=await h.account(true),b=await h.account(true),tax=await h.category(a);
  const products=h.db.collection('products');
  const rows=(o,n)=>Array.from({length:n},(_,i)=>{
    const sku='SKU-'+String(i).padStart(5,'0'),name=(i%4?'Common item ':'Special item ')+i,group='Group '+i%50,actor=o.user._id;
    return {_id:new Types.ObjectId(),tenantId:o.tenant._id,sku,skuNormalized:sku,name,nameKey:name.toLowerCase(),
      type:i%10?'goods':'service',unit:i%10?'piece':'hour',retailPrice:money('100'),priceMode:'inclusive',category:group,categoryKey:group.toLowerCase(),
      barcode:i%100?'B'+i:'SHARED',...(o===a&&i%2?{taxCategoryId:new Types.ObjectId(tax.id)}:{}),active:i%5!==1,version:1,
      createdAt:now,updatedAt:now,createdBy:actor,updatedBy:actor,...(i%5!==1?{}:{archivedAt:now,archivedBy:actor})};
  });
  for(const [o,n] of [[a,10000],[b,2000]]) await products.insertMany(rows(o,n));
  const cases={browse:{},descending:{sort:'nameDesc'},archived:{status:'archived'},type:{type:'service'},category:{category:'Group 7'},
    categoryType:{category:'Group 7',type:'goods'},taxSet:{taxStatus:'set'},name:{mode:'name',term:'special'},sku:{mode:'sku',term:'sku-04'},barcode:{mode:'barcode',term:'SHARED'}};
  const report={};
  for(const [name,q] of Object.entries(cases)) {
    const {filter,sort,hint}=listPlan(a.tenant._id,directory(q));
    const {queryPlanner,executionStats:s}=await products.find(filter,{hint}).sort(sort).limit(26).explain('executionStats');
    const used=stages(queryPlanner.winningPlan.queryPlan??queryPlanner.winningPlan);
    assert(used.includes('IXSCAN') && !used.includes('SORT') && !used.includes('COLLSCAN'),name+' '+used);
    assert(s.totalDocsExamined<=120,name+' '+s.totalDocsExamined);
    assert(s.nReturned>0,name);
    report[name]=[s.nReturned,s.totalKeysExamined,s.totalDocsExamined];
  }
  // Registration lock with no linked product is the worst case for this predicate.
  const lock=(await products.find({tenantId:b.tenant._id,taxCategoryId:{$exists:true}}).limit(1).explain('executionStats')).executionStats;
  report.lock=[lock.nReturned,lock.totalKeysExamined,lock.totalDocsExamined,lock.executionTimeMillis+'ms'];
  const samples=[];
  const paths=[['',{}],['',{category:'Group 7'}],['',{mode:'sku',term:'sku-0'}],['/options',{}]];
  for(let round=0;round<10;round++) await Promise.all(Array.from({length:20},async(_,i)=>{
    const [path,q]=paths[i%4],start=performance.now();
    await h.read(a,path,q).expect(200);
    samples.push([path||'list',performance.now()-start]);
  }));
  const p95=k=>{const s=samples.filter(x=>x[0]===k).map(x=>x[1]).sort((x,y)=>x-y);return Math.round(s[Math.ceil(s.length*0.95)-1]);};
  report.p95={list:p95('list'),options:p95('/options')};
  t.diagnostic(JSON.stringify(report));
  assert(report.p95.list<1000);
});
