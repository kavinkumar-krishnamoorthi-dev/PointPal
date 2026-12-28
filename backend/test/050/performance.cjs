'use strict';
// Opt-in: POINTPAL_050_BENCHMARK=1. Synthetic records in a random isolated database.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {harness,bill,line,taxable,indiaDay}=require('../048/helpers.cjs');
const suppliers=require('../047/helpers.cjs');
const {oid}=require('../016/helpers.cjs');
const {dec,paise}=suppliers;
const p95=list=>Math.round([...list].sort((x,y)=>x-y)[Math.ceil(list.length*0.95)-1]);
const timed=async run=>{const start=performance.now();await run();return performance.now()-start};
const day=n=>new Date(Date.UTC(2026,3,1+n)).toISOString().slice(0,10);
const counts={suppliers:1000,products:1000,events:100};

test('1,000 suppliers, 20,000 bills and 100,000 history entries',{skip:process.env.POINTPAL_050_BENCHMARK!=='1',timeout:1800000},async t=>{
  const h=await harness(t),a=await h.account(true),{db}=h,tenantId=a.tenant._id,userId=a.user._id;
  for(const name of ['purchaseRead','purchaseWrite','productRead','productWrite','supplierRead','supplierWrite','inventoryRead']) h.config.rates[name].limit=100000;
  // One real bill sets the permanent registration lock, as it would in use.
  const mill=await h.party(a),jar=await h.product(a,'REAL',{priceMode:'inclusive'});
  await h.posted(a,bill(mill,[line(jar,'1','10',taxable('18',true))]));
  const outletId=(await db.collection('outlets').findOne({tenantId}))._id,owner={tenantId,outletId,userId},at=new Date();
  const rows={suppliers:[],products:[],purchases:[],documentBalances:[],supplierPayments:[],stockAdjustments:[],stockMovements:[],stockBalances:[]};
  const stamp={active:true,version:1,createdAt:at,updatedAt:at,createdBy:userId,updatedBy:userId},parties=[],goods=[];
  for(let i=0;i<counts.suppliers;i++) {
    const _id=oid(),name='Supplier '+String(i).padStart(4,'0');
    parties.push(_id);
    rows.suppliers.push({_id,tenantId,name,nameKey:name.toLowerCase(),registrationType:'regular',gstin:'33XXXXX0000X1Z0',stateCode:'33',...stamp});
  }
  let n=0;
  for(let p=0;p<counts.products;p++) {
    const productId=oid(),sku='SKU-'+String(p).padStart(4,'0'),name='Item '+sku,place={tenantId,outletId,productId};
    goods.push(productId);
    rows.products.push({_id:productId,tenantId,sku,skuNormalized:sku,name,nameKey:name.toLowerCase(),type:'goods',unit:'pack',retailPrice:dec('100'),priceMode:'inclusive',...stamp});
    let held=0;
    for(let s=1;s<=counts.events;s++) {
      const businessDate=day(s*2+p%2),bought=s%5===0,quantity=bought?10:1;
      held+=quantity;
      const change={deltaQty:dec(String(quantity)),deltaValue:dec(String(quantity*100)),unitCost:dec('100'),quantityAfter:dec(String(held)),valueAfter:dec(String(held*100))};
      const sourceId=oid(),move={_id:oid(),...place,sourceId,sourceLineId:'1',businessDate,sequence:s,...change,actorId:userId,createdAt:at};
      if(!bought) {
        const opening=s===1,reason=opening?{}:{reason:'found'};
        rows.stockAdjustments.push({_id:sourceId,...place,kind:opening?'opening':'increase',quantity:dec('1'),unitCost:dec('100'),businessDate,...reason,actorId:userId,createdAt:at});
        rows.stockMovements.push({...move,sourceType:'stockAdjustment',kind:opening?'opening':'adjustment',...reason});
        continue;
      }
      const i=n++,open=i%10===5,partyId=i%10===0||i%40===5?parties[0]:parties[1+i%999],b=suppliers.bill(owner,partyId,
        {_id:sourceId,supplierBillNumber:'N'+i,billNumberNormalized:'N'+i,businessDate,receivedDate:businessDate});
      Object.assign(b.lines[0],{productId,sku,name});
      if(i%20===5) b.dueDate=businessDate;
      rows.purchases.push(b);
      rows.stockMovements.push({...move,sourceType:'purchase',kind:'purchase'});
      const total=paise(118000);
      rows.documentBalances.push(suppliers.balance(owner,partyId,118000,{sourceId,documentDate:businessDate,lastEventDate:open?businessDate:'2026-12-01',dueDate:b.dueDate,
        ...(open?{}:{settledMinor:total,outstandingMinor:paise(0),open:false,version:2})}));
      if(!open) rows.supplierPayments.push({_id:oid(),tenantId,outletId,purchaseId:sourceId,supplierId:partyId,actorId:userId,kind:'payment',amountMinor:total,businessDate:'2026-12-01',method:'cash',createdAt:at});
    }
    rows.stockBalances.push({...place,quantity:dec(String(held)),value:dec(String(held*100)),averageCost:dec('100'),lastMovementDate:day(counts.events*2+p%2),sequence:counts.events,createdAt:at,updatedAt:at});
  }
  for(const [name,list] of Object.entries(rows)) for(let i=0;i<list.length;i+=5000) await db.collection(name).insertMany(list.slice(i,i+5000));
  assert.deepEqual([rows.purchases.length,rows.stockMovements.length],[20000,100000]);
  const openBill=rows.purchases[5]._id,paid=rows.purchases[1]._id,big=String(parties[0]),small=String(parties[7]);
  for(const name of Object.keys(rows)) rows[name].length=0;
  const report={verifySeconds:Math.round(await timed(()=>h.verify())/1000),single:{},ten:{}};

  const cursorOf=async(read,pages)=>{let cursor;for(let i=0;i<pages;i++) cursor=(await read(cursor).expect(200)).body.nextCursor;assert(cursor);return cursor};
  const deep=await cursorOf(cursor=>h.bills(a,'',{limit:100,...(cursor?{cursor}:{})}),20);
  const deepEvents=await cursorOf(cursor=>h.transactions(a,big,{limit:100,...(cursor?{cursor}:{})}),10);
  const reads={
    suppliers:()=>h.suppliers(a),suppliersHundred:()=>h.suppliers(a,'',{limit:100}),supplierBig:()=>h.suppliers(a,'/'+big),
    bills:()=>h.bills(a),drafts:()=>h.bills(a,'',{view:'draft'}),owed:()=>h.bills(a,'',{view:'owed'}),overdue:()=>h.bills(a,'',{view:'overdue'}),
    cancelled:()=>h.bills(a,'',{view:'cancelled'}),range:()=>h.bills(a,'',{from:day(60),to:day(90)}),
    supplierBills:()=>h.bills(a,'',{supplierId:small}),supplierOwed:()=>h.bills(a,'',{supplierId:big,view:'owed'}),
    number:()=>h.bills(a,'',{billNumber:'n1999'}),numberOwed:()=>h.bills(a,'',{billNumber:'n1',view:'owed'}),deepPage:()=>h.bills(a,'',{limit:100,cursor:deep}),
    bill:()=>h.bills(a,'/'+openBill),payments:()=>h.bills(a,'/'+paid+'/payments'),cancellation:()=>h.bills(a,'/'+openBill+'/cancellation'),
    transactions:()=>h.transactions(a,big),deepTransactions:()=>h.transactions(a,big,{limit:100,cursor:deepEvents}),
    stock:()=>h.stockGet(a),history:()=>h.stockGet(a,'/movements'),purchaseHistory:()=>h.stockGet(a,'/movements',{kind:'purchase'}),
    product:()=>h.stockGet(a,'/products/'+goods[9]),
  };
  for(const [name,read] of Object.entries(reads)) {
    const samples=[];
    for(let i=0;i<20;i++) samples.push(await timed(()=>read().expect(200)));
    report.single[name]=p95(samples);
  }
  // Write at full size as well. Each payment is on its own unpaid bill.
  const unpaid=(await db.collection('documentBalances').find({tenantId,open:true},{projection:{sourceId:1,version:1}}).sort({_id:1}).limit(30).toArray());
  const pay=b=>h.pay(a,'/'+b.sourceId,b.version,'100').expect(201),payments=[],posts=[];
  for(const b of unpaid.slice(0,20)) payments.push(await timed(()=>pay(b)));
  report.single.pay=p95(payments);
  for(let i=0;i<20;i++) {
    const path=await h.draft(a,bill(small,goods.slice(0,100).map(id=>line(String(id),'3','33.35',taxable('18',true))),{receivedDate:indiaDay()})),body=await h.confirm(a,path);
    posts.push(await timed(()=>h.billSave(a,path+'/post',body).expect(200)));
  }
  report.single.postHundredLines=p95(posts);
  for(const [name,read] of Object.entries(reads)) {
    const samples=[];
    for(let round=0;round<3;round++) await Promise.all(Array.from({length:10},async()=>samples.push(await timed(()=>read().expect(200)))));
    report.ten[name]=p95(samples);
  }
  const together=[];
  await Promise.all(unpaid.slice(20).map(async b=>together.push(await timed(()=>pay(b)))));
  report.ten.pay=p95(together);
  await h.verify();
  t.diagnostic(JSON.stringify(report));
  // The same limits as Inventory. Ten simultaneous filtered reads and saves are reported, not limited.
  const {postHundredLines,...single}=report.single;
  assert(postHundredLines<2000,'post '+postHundredLines);
  for(const [name,ms] of Object.entries(single)) assert(ms<1000,'single '+name+' '+ms);
  for(const name of ['suppliers','bills','bill','payments','transactions','history']) assert(report.ten[name]<1000,'ten '+name+' '+report.ten[name]);
});
