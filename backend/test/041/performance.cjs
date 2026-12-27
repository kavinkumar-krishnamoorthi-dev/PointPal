'use strict';
// Opt-in: POINTPAL_041_BENCHMARK=1. Synthetic stock in a random isolated database.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {Types,mongo}=require('mongoose');
const {harness,increase}=require('./helpers.cjs');
const {stockDirectory}=require('../../dist/modules/inventory/inventory-query.service');
const {listPlan}=require('../../dist/modules/products/product-query.service');
const now=new Date('2026-01-01T00:00:00Z'), dec=v=>mongo.Decimal128.fromString(String(v));
const day=n=>new Date(Date.UTC(2025,0,1+n)).toISOString().slice(0,10);
const all=(node,key,out=[])=>{
  if(node && typeof node==='object') for(const [k,v] of Object.entries(node)) { if(k===key) out.push(v); all(v,key,out); }
  return out;
};
test('10,000 products with 100,000 entries: plans and latency',{skip:process.env.POINTPAL_041_BENCHMARK!=='1',timeout:900000},async t=>{
  const h=await harness(t),a=await h.account(),b=await h.account(),ids=[];
  for(const [o,n] of [[a,10000],[b,1000]]) {
    const actor=o.user._id,tenantId=o.tenant._id,outletId=(await h.db.collection('outlets').findOne({tenantId}))._id;
    const products=[],balances=[],movements=[],adjustments=[];
    for(let i=0;i<n;i++) {
      const _id=new Types.ObjectId(),sku='SKU-'+String(i).padStart(5,'0'),name='Item '+String(i).padStart(5,'0'),group='Group '+i%50;
      if(o===a) ids.push(String(_id));
      products.push({_id,tenantId,sku,skuNormalized:sku,name,nameKey:name.toLowerCase(),type:'goods',unit:'piece',retailPrice:dec(100),
        category:group,categoryKey:group.toLowerCase(),lowStockThreshold:dec(5),active:true,version:1,createdAt:now,updatedAt:now,createdBy:actor,updatedBy:actor});
      // Few alerts and few unrecorded rows, so filters must scan far before filling a page.
      if(i%500===499) continue;
      const scope={tenantId,outletId,productId:_id}, count=10, each=i%400===0?0.1:2;
      for(let s=1;s<=count;s++) {
        const sourceId=new Types.ObjectId(),qty=i%400===0?(s===1?1:0.001):each,first=s===1;
        const after=i%400===0?Number((1+(s-1)*0.001).toFixed(3)):each*s, value=v=>dec(Number((v*10).toFixed(6)));
        adjustments.push({_id:sourceId,...scope,kind:first?'opening':'increase',quantity:dec(qty),unitCost:dec(10),businessDate:day(s*30+i%30),
          ...(first?{}:{reason:'found'}),actorId:actor,createdAt:now});
        movements.push({...scope,sourceType:'stockAdjustment',sourceId,sourceLineId:'1',kind:first?'opening':'adjustment',businessDate:day(s*30+i%30),
          sequence:s,deltaQty:dec(qty),deltaValue:value(qty),unitCost:dec(10),quantityAfter:dec(after),valueAfter:value(after),
          ...(first?{}:{reason:'found'}),actorId:actor,createdAt:now});
        if(s===count) balances.push({...scope,quantity:dec(after),value:value(after),averageCost:dec(10),lastMovementDate:day(s*30+i%30),sequence:s,createdAt:now,updatedAt:now});
      }
    }
    for(const [name,rows] of Object.entries({products,stockBalances:balances,stockAdjustments:adjustments,stockMovements:movements}))
      for(let i=0;i<rows.length;i+=5000) await h.db.collection(name).insertMany(rows.slice(i,i+5000));
  }
  const tenantId=a.tenant._id,outletId=(await h.db.collection('outlets').findOne({tenantId}))._id,report={};
  // Only filtered lists walk the catalog. Both reads must stay on an index without sorting.
  for(const [name,q] of Object.entries({list:{},category:{category:'Group 7'},sku:{mode:'sku',term:'sku-04'}})) {
    const {filter,sort,hint}=listPlan(tenantId,stockDirectory(q));
    const {queryPlanner,executionStats:s}=await h.db.collection('products').find(filter,{hint}).sort(sort).limit(26).explain('executionStats');
    const stages=all(queryPlanner.winningPlan,'stage');
    assert(stages.includes('IXSCAN') && !stages.includes('SORT') && s.totalDocsExamined<=26,name+' '+stages);
    report[name]=s.totalDocsExamined;
  }
  const outlet=(await h.db.collection('stockBalances').find({tenantId,outletId}).explain('executionStats'));
  assert(all(outlet.queryPlanner.winningPlan,'indexName').includes('tenantId_1_outletId_1_productId_1'));
  report.balances=[outlet.executionStats.totalDocsExamined,outlet.executionStats.executionTimeMillis+'ms'];
  const movements=h.db.collection('stockMovements'),base={tenantId,outletId};
  for(const [name,filter,sort,hint] of [['history',base,{businessDate:-1,_id:-1},'im009_history'],['kind',{...base,kind:'opening'},{businessDate:-1,_id:-1},'im009_kind'],
    ['range',{...base,businessDate:{$gte:day(60),$lte:day(90)}},{businessDate:-1,_id:-1},'im009_history'],['product',{...base,productId:new Types.ObjectId(ids[7])},{sequence:-1}]]) {
    const {queryPlanner,executionStats:s}=await movements.find(filter,hint?{hint}:{}).sort(sort).limit(26).explain('executionStats');
    const stages=all(queryPlanner.winningPlan,'stage');
    assert(stages.includes('IXSCAN') && !stages.includes('SORT') && s.totalDocsExamined<=26,name+' '+stages+s.totalDocsExamined);
    report[name]=s.totalDocsExamined;
  }
  const paths={list:['',{}],inStock:['',{stock:'inStock'}],notRecorded:['',{stock:'notRecorded'}],zero:['',{stock:'zero'}],alerts:['/alerts',{}],
    history:['/movements',{}],detail:['/products/'+ids[9],{}]};
  const p95=list=>Math.round(list.sort((x,y)=>x-y)[Math.ceil(list.length*0.95)-1]);
  report.p95={};
  const timed=async(name,calls,run)=>{
    const samples=[];
    for(let round=0;round<calls;round++) await Promise.all(Array.from({length:10},async(_,i)=>{const start=performance.now();await run(round*10+i);samples.push(performance.now()-start);}));
    report.p95[name]=p95(samples);
  };
  h.config.rates.inventoryRead.limit=100000; h.config.rates.inventoryWrite.limit=100000; h.config.rates.productRead.limit=100000;
  report.single={};
  for(const [name,[path,q]] of Object.entries(paths)) {
    const samples=[];
    for(let i=0;i<10;i++) { const start=performance.now(); await h.stockGet(a,path,q).expect(200); samples.push(performance.now()-start); }
    report.single[name]=p95(samples);
  }
  const saves=[];
  for(let i=0;i<10;i++) { const start=performance.now(); await h.save(a,increase(ids[i+101],10,'1','12')).expect(201); saves.push(performance.now()-start); }
  report.single.save=p95(saves);
  for(const [name,[path,q]] of Object.entries(paths)) await timed(name,3,()=>h.stockGet(a,path,q).expect(200));
  await timed('productList',3,()=>h.read(a).expect(200));
  // The last product has no stock, which is the slowest case for the used check.
  await timed('productDetail',3,()=>h.read(a,'/'+ids[499]).expect(200));
  await timed('save',3,i=>h.save(a,increase(ids[i+1],10,'1','12')).expect(201));
  t.diagnostic(JSON.stringify(report));
  for(const [name,ms] of Object.entries(report.single)) assert(ms<1000,'single '+name+' '+ms);
  // One owner works in a business. Ten simultaneous scans or saves of one business are reported, not limited.
  for(const name of ['list','history','detail','productList','productDetail']) assert(report.p95[name]<1000,name+' '+report.p95[name]);
});
