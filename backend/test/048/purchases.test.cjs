'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {harness,base,all,dayAgo,taxable,bill,line,fails,opening,increase,decrease,key,indiaDay,minimal,syntheticGstin}=require('./helpers.cjs');
const {RecoveryService}=require('../../dist/modules/auth/recovery.service');
const {DeliveryEncryption}=require('../../dist/modules/auth/security');
const {PurchasesController,SupplierPaymentsController,SupplierTransactionsController}=require('../../dist/modules/purchases/purchases.controller');
const {PROTECTED_POLICY,Permission}=require('../../dist/common/authorization-policy');
const {PurchaseCommandService}=require('../../dist/modules/purchases/purchase-command.service');
const gst={priceMode:'inclusive'};
const statuses=rows=>rows.map(r=>r.status).sort();
const codes=rows=>rows.filter(r=>r.status>=400).map(r=>r.body.code);
const counts=async h=>Object.fromEntries(await Promise.all(['purchases','documentBalances','supplierPayments','stockBalances','stockMovements','auditLogs','idempotencyKeys']
  .map(async n=>[n,await h.db.collection(n).countDocuments()])));
const problems=r=>r.problems.map(p=>p.code+(p.lineId??''));

test('each endpoint requires its exact business grants',()=>{
  const r=Permission.PurchasesRead,w=Permission.PurchasesWrite,p=Permission.PurchasesPost;
  const policy=(type,name)=>Reflect.getMetadata(PROTECTED_POLICY,type.prototype[name]);
  for(const [method,required] of Object.entries({list:[r],detail:[r],payments:[r],receipt:[r,w],review:[r,p],cancellation:[r,p],create:[w],update:[w],discard:[w],post:[p],cancel:[p],pay:[p]}))
    assert.deepEqual(policy(PurchasesController,method),{scope:'business',required},method);
  assert.deepEqual(policy(SupplierPaymentsController,'reverse'),{scope:'business',required:[p]});
  assert.deepEqual(policy(SupplierTransactionsController,'transactions'),{scope:'business',required:[Permission.SuppliersRead,r]});
});
test('drafts are saved, edited and discarded without touching stock or amounts owed',async t=>{
  const h=await harness(t),a=await h.account(true),mill=await h.party(a),tea=await h.product(a,'TEA',gst),k=key();
  const input=bill(mill,[line(tea,'2.0','10',taxable('5',true),{discountMinor:'100'})],{billNumber:' Inv 7',dueDate:indiaDay(),billDiscountMinor:'50',roundOffMinor:-3});
  const saved=(await h.billSave(a,'',input,k).expect(201)).body,path='/'+saved.purchaseId;
  assert.deepEqual(saved,{kind:'draft',resultId:saved.purchaseId,purchaseId:saved.purchaseId,version:1,changed:true});
  const view=await h.detail(a,path);
  assert.deepEqual([view.status,view.billNumber,view.supplierName,view.totals.totalMinor,view.lines[0].quantity,view.lines[0].stockValueMinor,view.roundOffMinor],['draft','Inv 7','Mill','1939','2','1850',-3]);
  for(const field of ['balance','supplier','postedAt','tenantId','fiscalYear','createdBy']) assert(!(field in view));
  assert.deepEqual((await h.billSave(a,path,{...input,version:1}).expect(200)).body.changed,false);
  const {dueDate,billDiscountMinor,...rest}=input;
  assert.equal((await h.billSave(a,path,{...rest,version:1,lines:[]}).expect(200)).body.version,2);
  const empty=await h.detail(a,path);
  assert(!('dueDate' in empty) && !('billDiscountMinor' in empty) && !('totals' in empty));
  await fails(h.billSave(a,path,{...input,version:1}),409,'STALE_VERSION');
  // An incomplete draft shows what can be calculated.
  await h.billSave(a,path,{...rest,version:2,lines:[line(tea,'1','10'),line(tea,'1','10',taxable('5',false))]}).expect(200);
  const part=await h.detail(a,path);
  assert(!('totalMinor' in part.lines[0]) && !('gst' in part.lines[0]) && !('totals' in part));
  assert.equal(part.lines[1].stockValueMinor,'1050');
  assert.deepEqual(problems(await h.billReview(a,path)),['GST1']);
  await fails(h.billSave(a,path+'/post',{version:3,supplierVersion:1,totalMinor:'1',acknowledge:all}),422);
  for(const name of ['documentBalances','stockBalances','stockMovements']) assert.equal(await h.db.collection(name).countDocuments(),0);
  assert.deepEqual((await h.billSave(a,path+'/discard',{version:3}).expect(200)).body,{kind:'discard',resultId:saved.purchaseId,purchaseId:saved.purchaseId,version:3,changed:true});
  await h.bills(a,path).expect(404);
  assert.deepEqual((await h.bills(a).expect(200)).body,{items:[]});
  assert.deepEqual((await h.billSave(a,'',input,k).expect(201)).body,saved);
  await h.verify();
  // References and state.
  await fails(h.billSave(a,'',bill('0'.repeat(24),[])),404);
  await fails(h.billSave(a,'',bill(mill,[line('0'.repeat(24),'1','1')])),404);
  const other=await h.draft(a,bill(mill,[]));
  await h.supplierWrite(a,'/'+mill+'/archive',{version:1}).expect(200);
  await fails(h.billSave(a,'',bill(mill,[])),409,'SUPPLIER_STATE_CONFLICT');
  await h.billSave(a,other,{...bill(mill,[]),version:1}).expect(200);
  assert.deepEqual(problems(await h.billReview(a,other)),['NO_LINES','SUPPLIER_ARCHIVED']);
  await fails(h.billSave(a,'',{...input,lines:Array(100).fill({...input.lines[0],unitPrice:'1'}),billNumber:'x'.repeat(66000)}),413);
});
test('posting adds stock once, records what is owed and keeps the bill as it was',async t=>{
  const h=await harness(t),a=await h.account(true),mill=await h.party(a,'Mill',{phone:'98765 43210'});
  const rice=await h.product(a,'RICE',{...gst,unit:'bag',hsnSac:'1006'}),jar=await h.stocked(a,'JAR','10','100',gst),freight=await h.product(a,'FRT',{...gst,type:'service',unit:'piece'});
  const input=bill(mill,[line(rice,'10','1000',taxable('5',true)),line(jar,'10','140',taxable('18',true)),line(freight,'1','200',taxable('18',false)),line(rice,'5','0',{treatment:'nil'})],
    {dueDate:dayAgo(1),receivedDate:indiaDay()});
  const path=await h.draft(a,input),r=await h.billReview(a,path);
  assert.deepEqual([r.problems,r.required],[[],['startsStock','zeroCost']]);
  const row=id=>r.stock.find(s=>s.productId===id);
  assert.deepEqual(row(jar),{productId:jar,recorded:true,before:{quantity:'10',averageCost:'100',value:'1000'},received:{quantity:'10',value:'1400'},after:{quantity:'20',averageCost:'120',value:'2400'}});
  assert.deepEqual(row(rice),{productId:rice,recorded:false,received:{quantity:'15',value:'10000'},after:{quantity:'15',averageCost:'666.666667',value:'10000'}});
  assert.equal(r.stock.length,2);
  const good={version:1,supplierVersion:1,totalMinor:r.totals.totalMinor,acknowledge:all},before=await counts(h);
  await fails(h.billSave(a,path+'/post',{...good,acknowledge:['startsStock']}),409,'PURCHASE_CONFIRMATION_REQUIRED');
  await fails(h.billSave(a,path+'/post',{...good,totalMinor:'1'}),409,'STALE_VERSION');
  await fails(h.billSave(a,path+'/post',{...good,version:2}),409,'STALE_VERSION');
  await fails(h.billSave(a,path+'/post',{...good,supplierVersion:2}),409,'STALE_VERSION');
  assert.deepEqual(await counts(h),before);
  const k=key(),done=(await h.billSave(a,path+'/post',good,k).expect(200)).body;
  assert.deepEqual([done.kind,done.version,done.changed],['post',1,true]);
  assert.deepEqual((await h.billSave(a,path+'/post',good,k).expect(200)).body,done);
  assert.deepEqual((await h.bills(a,'/receipt').set('Purchase-Receipt-Key',k).expect(200)).body,done);
  await fails(h.billSave(a,path+'/post',good),409,'PURCHASE_STATE_CONFLICT');
  await fails(h.billSave(a,path,{...input,version:2}),409,'PURCHASE_STATE_CONFLICT');
  await fails(h.billSave(a,path+'/discard',{version:2}),409,'PURCHASE_STATE_CONFLICT');
  await h.bills(a,path+'/review').expect(404);
  assert.deepEqual((({quantity,averageCost})=>[quantity,averageCost])(await h.stock(a,rice)),['15','666.666667']);
  // Later edits do not change the posted copy.
  await h.supplierWrite(a,'/'+mill,{version:1,name:'Renamed'}).expect(200);
  await h.write(a,'/'+rice,{version:1,name:'Other rice'}).expect(200);
  const view=await h.detail(a,path);
  assert.deepEqual([view.supplierName,view.supplier.phone,view.lines[0].name,view.lines[0].hsnSac,view.placeOfSupply,view.buyer.registrationType],['Mill','98765 43210','Assam Tea RICE','1006','33','regular']);
  assert.deepEqual([view.balance.state,view.balance.overdue,view.balance.outstandingMinor,view.balance.version],['unpaid',true,r.totals.totalMinor,1]);
  assert.deepEqual(view.lines[2].gst,{treatment:'taxable',rate:'18',claimable:false,cgstMinor:'1800',sgstMinor:'1800',utgstMinor:'0',igstMinor:'0'});
  // Stock history names the bill, and opening stock is now refused.
  const history=(await h.stockGet(a,'/movements',{kind:'purchase'}).expect(200)).body.items;
  assert.deepEqual(history.map(m=>[m.purchaseId,m.deltaValue]).sort(),[[path.slice(1),'0'],[path.slice(1),'10000'],[path.slice(1),'1400']].sort());
  assert.deepEqual((await h.stockGet(a,'/movements',{productId:rice}).expect(200)).body.items.map(m=>[m.sequence,m.quantityAfter]),[[2,'15'],[1,'10']]);
  await fails(h.save(a,opening(rice,'1','1')),409,'STOCK_ALREADY_OPENED');
  await h.save(a,decrease(rice,2,'1')).expect(201);
  await h.verify();
  const owed=(await h.suppliers(a,'/'+mill).expect(200)).body;
  assert.deepEqual([owed.outstandingMinor,owed.overdueMinor],[r.totals.totalMinor,r.totals.totalMinor]);
});
test('a shop without GST takes the printed GST into cost, and the first bill locks registration',async t=>{
  const h=await harness(t),a=await h.account(),mill=await h.party(a,'Mill',{gstin:syntheticGstin('07'),stateCode:'07'}),farm=await h.plain(a),jar=await h.product(a,'JAR');
  const path=await h.draft(a,bill(mill,[line(jar,'10','100',{treatment:'taxable',rate:'18'})])),r=await h.billReview(a,path);
  assert.deepEqual([r.required,r.totals.igstMinor,r.stock[0].after.averageCost],[['registrationLock','startsStock'],'18000','118']);
  await fails(h.billSave(a,path+'/post',{version:1,supplierVersion:1,totalMinor:'118000',acknowledge:['startsStock']}),409,'PURCHASE_CONFIRMATION_REQUIRED');
  await h.billPost(a,path).then(x=>assert.equal(x.status,200));
  const settings=(await h.get(a).expect(200)).body;
  assert(JSON.stringify(settings).includes('"registrationLocked":true'));
  assert((await h.db.collection('settings').findOne({tenantId:a.tenant._id})).firstFiscalUseAt);
  const plain=await h.posted(a,bill(farm,[line(jar,'1','50')]));
  assert.equal((await h.detail(a,plain)).lines[0].gst.treatment,'notCharged');
  for(const [party,g,expected] of [[farm,{treatment:'nil'},['GST1']],[mill,undefined,['GST1']],[mill,{treatment:'notCharged'},[]],[mill,taxable('5',true),['GST1']]])
    assert.deepEqual(problems(await h.billReview(a,await h.draft(a,bill(party,[line(jar,'1','1',g)])))),expected);
  await h.verify();
});
test('dates are checked in India time and against later stock entries',async t=>{
  const h=await harness(t),a=await h.account(true),mill=await h.party(a),jar=await h.stocked(a,'JAR','1','1',gst),box=await h.product(a,'BOX',gst);
  const check=async extra=>problems(await h.billReview(a,await h.draft(a,bill(mill,[line(box,'1','1',{treatment:'nil'}),line(jar,'1','1',{treatment:'nil'})],extra))));
  assert.deepEqual(await check({}),['STOCK_DATE2']);
  assert.deepEqual(await check({receivedDate:indiaDay()}),[]);
  assert.deepEqual(await check({billDate:dayAgo(-1),receivedDate:dayAgo(-1)}),['BILL_DATE','RECEIVED_DATE']);
  await fails(h.billSave(a,'',bill(mill,[],{dueDate:dayAgo(6)})),422);
  const late=await h.draft(a,bill(mill,[line(jar,'1','1',{treatment:'nil'})]));
  await fails(h.billSave(a,late+'/post',{version:1,supplierVersion:1,totalMinor:'100',acknowledge:all}),409,'STOCK_DATE_CONFLICT');
  // A bill dated 31 March and one dated 1 April belong to different financial years.
  for(const billDate of ['2026-03-31','2026-04-01']) await h.posted(a,bill(mill,[line(jar,'1','1',{treatment:'nil'})],{billNumber:'SAME',billDate,receivedDate:indiaDay()}));
  assert.deepEqual((await h.db.collection('purchases').distinct('fiscalYear',{status:'posted'})).sort(),['2025-26','2026-27']);
  await h.verify();
});
test('one posted bill for each supplier, number and year, and a cancelled bill frees its number',async t=>{
  const h=await harness(t),a=await h.account(true),mill=await h.party(a),other=await h.party(a,'Other',{gstin:syntheticGstin('07'),stateCode:'07'}),jar=await h.product(a,'JAR',gst);
  const make=(party,billNumber)=>h.draft(a,bill(party,[line(jar,'1','10',{treatment:'nil'})],{billNumber}));
  const one=await make(mill,'inv 7'),two=await make(mill,'INV7'),third=await make(other,'INV7');
  const race=await Promise.all([one,two].map(async p=>h.billSave(a,p+'/post',await h.confirm(a,p))));
  assert.deepEqual([statuses(race),codes(race)],[[200,409],['PURCHASE_DUPLICATE_BILL']]);
  const winner=race[0].status===200?one:two,loser=winner===one?two:one;
  assert.deepEqual(problems(await h.billReview(a,loser)),['DUPLICATE_BILL']);
  await h.billPost(a,third).then(r=>assert.equal(r.status,200));
  assert.equal((await h.stock(a,jar)).quantity,'2');
  await h.cancel(a,winner).then(r=>assert.equal(r.status,200,JSON.stringify(r.body)));
  // The cancellation is today's stock entry, so the corrected bill needs today as its received date.
  assert.deepEqual(problems(await h.billReview(a,loser)),['STOCK_DATE1']);
  await h.billSave(a,loser,{...bill(mill,[line(jar,'1','10',{treatment:'nil'})],{billNumber:'INV 7',receivedDate:indiaDay()}),version:1}).expect(200);
  await h.billPost(a,loser).then(r=>assert.equal(r.status,200));
  await h.verify();
});
test('payments and reversals settle a bill exactly, in order and once',async t=>{
  const h=await harness(t),a=await h.account(true),mill=await h.party(a),jar=await h.product(a,'JAR',gst);
  const path=await h.posted(a,bill(mill,[line(jar,'10','100',{treatment:'nil'})])),today=indiaDay(),k=key();
  const first=(await h.pay(a,path,1,'40000',{reference:'UTR secretref'},k).expect(201)).body;
  assert.deepEqual([first.kind,first.version,first.purchaseId===path.slice(1),first.resultId!==first.purchaseId],['payment',2,true,true]);
  assert.deepEqual((await h.pay(a,path,1,'40000',{reference:'UTR secretref'},k).expect(201)).body,first);
  await fails(h.pay(a,path,1,'40001',{},k),409,'IDEMPOTENCY_CONFLICT');
  assert.deepEqual((({paidMinor,outstandingMinor,state})=>[paidMinor,outstandingMinor,state])((await h.detail(a,path)).balance),['40000','60000','partial']);
  await fails(h.pay(a,path,1,'1'),409,'STALE_VERSION');
  await fails(h.pay(a,path,2,'60001'),409,'PAYMENT_EXCEEDS_BALANCE');
  await fails(h.pay(a,path,2,'0'),422);
  for(const date of [dayAgo(-1),dayAgo(1)]) await fails(h.pay(a,path,2,'1',{date}),422);
  const race=await Promise.all(['60000','50000'].map(x=>h.pay(a,path,2,x)));
  assert.deepEqual([statuses(race),codes(race)],[[201,409],['STALE_VERSION']]);
  const second=race.find(r=>r.status===201).body;
  await fails(h.cancel(a,path),409,'PURCHASE_HAS_PAYMENTS');
  assert.equal((await h.bills(a,path+'/cancellation').expect(200)).body.blocked,'PURCHASE_HAS_PAYMENTS');
  const undo=await Promise.all([1,2].map(()=>h.reverse(a,first.resultId,{version:3,date:today,reason:'secretreason'})));
  assert.deepEqual(statuses(undo),[201,409]);
  await fails(h.reverse(a,first.resultId,{version:4,date:today,reason:'Again'}),409,'PAYMENT_REVERSED');
  await fails(h.reverse(a,undo.find(r=>r.status===201).body.resultId,{version:4,date:today,reason:'x'}),404);
  await fails(h.reverse(a,second.resultId,{version:4,date:dayAgo(1),reason:'x'}),422);
  const list=(await h.bills(a,path+'/payments').expect(200)).body.items;
  assert.deepEqual(list.map(p=>[p.kind,p.reversed]),[['reversal',undefined],['payment',false],['payment',true]]);
  assert.deepEqual([list[0].reversesId,list[0].reason,list[2].reference],[first.resultId,'secretreason','UTR secretref']);
  const paged=[];
  for(let cursor;;) {
    const page=(await h.bills(a,path+'/payments',{limit:1,...(cursor?{cursor}:{})}).expect(200)).body;
    paged.push(...page.items);
    if(!(cursor=page.nextCursor)) break;
  }
  assert.deepEqual(paged,list);
  await h.reverse(a,second.resultId,{version:4,date:today,reason:'x'}).expect(201);
  await h.cancel(a,path).then(r=>assert.equal(r.status,200));
  await fails(h.pay(a,path,6,'1'),409,'PURCHASE_STATE_CONFLICT');
  await fails(h.billSave(a,path+'/cancel',{version:6,date:today,reason:'x',valuationDifference:'0'}),409,'PURCHASE_STATE_CONFLICT');
  const trace=JSON.stringify([await h.db.collection('auditLogs').find({domain:'purchases'}).toArray(),await h.db.collection('idempotencyKeys').find({operation:'purchases.v1'}).toArray(),h.logs]);
  for(const text of ['secretref','secretreason','40000','Wrong bill']) assert(!trace.includes(text),text);
  await h.verify();
});
test('cancellation removes stock at the current average and records the difference',async t=>{
  const h=await harness(t),a=await h.account(true),mill=await h.party(a),jar=await h.product(a,'JAR',gst),box=await h.product(a,'BOX',gst);
  const nil={treatment:'nil'},today=indiaDay(),buy=(lines,extra)=>h.posted(a,bill(mill,lines,extra));
  // Exact average: the whole stock leaves with its whole value.
  const exact=await buy([line(box,'3','333',nil),line(box,'1','0.01',nil)]);
  await h.cancel(a,exact).then(r=>assert.equal(r.status,200));
  assert.deepEqual((({quantity,value})=>[quantity,value])(await h.stock(a,box)),['0','0']);
  const shown=await h.detail(a,exact);
  assert.deepEqual([shown.status,shown.cancellation.valuationDifference,shown.balance.state,shown.balance.outstandingMinor,shown.balance.cancelledMinor],['cancelled','0','cancelled','0','99901']);
  await h.bills(a,exact+'/cancellation').expect(404);
  // Changed average: 10 at 100, then 10 at 140. Cancelling the first removes 1,200.
  const first=await buy([line(jar,'10','100',nil)]);
  await buy([line(jar,'10','140',nil)]);
  const review=(await h.bills(a,first+'/cancellation').expect(200)).body;
  assert.deepEqual(review,{version:1,earliestDate:dayAgo(5),stock:[{productId:jar,quantity:'10',billValue:'1000',removedValue:'1200'}],valuationDifference:'-200'});
  await h.save(a,increase(jar,2,'10','10')).expect(201);
  await fails(h.billSave(a,first+'/cancel',{version:1,date:today,reason:'x',valuationDifference:'-200'}),409,'STALE_VERSION');
  await fails(h.cancel(a,first,{date:dayAgo(1)}),409,'STOCK_DATE_CONFLICT');
  for(const date of [dayAgo(-1),dayAgo(6)]) await fails(h.cancel(a,first,{date}),422);
  const k=key(),input={version:1,date:today,reason:'Wrong bill',valuationDifference:(await h.bills(a,first+'/cancellation')).body.valuationDifference};
  const done=(await h.billSave(a,first+'/cancel',input,k).expect(200)).body;
  assert.deepEqual([(await h.billSave(a,first+'/cancel',input,k).expect(200)).body,done.version],[done,2]);
  assert.equal((await h.stock(a,jar)).quantity,'20');
  const [entry]=(await h.stockGet(a,'/movements',{kind:'purchaseCancellation',productId:jar}).expect(200)).body.items;
  assert.deepEqual([entry.purchaseId,entry.deltaQuantity],[first.slice(1),'-10']);
  // Goods already gone.
  const gone=await buy([line(jar,'5','1',nil)],{receivedDate:today}),{version}=await h.stock(a,jar);
  await h.save(a,decrease(jar,version,'22')).expect(201);
  const blocked=(await h.bills(a,gone+'/cancellation').expect(200)).body;
  assert.deepEqual([blocked.blocked,blocked.stock,'valuationDifference' in blocked],['STOCK_INSUFFICIENT',[],false]);
  await fails(h.cancel(a,gone),409,'STOCK_INSUFFICIENT');
  // An archived product and supplier do not prevent a correction.
  const crate=await h.product(a,'CRATE',gst),old=await buy([line(crate,'2','5',nil)]);
  await h.supplierWrite(a,'/'+mill+'/archive',{version:1}).expect(200);
  await h.pay(a,old,1,'100').expect(201);
  const [{id}]=(await h.bills(a,old+'/payments')).body.items;
  await h.reverse(a,id,{version:2,date:today,reason:'x'}).expect(201);
  await h.cancel(a,old).then(r=>assert.equal(r.status,200));
  await h.verify();
});
test('competing changes give one winner and never a half-finished bill',async t=>{
  const h=await harness(t),a=await h.account(true),mill=await h.party(a),jar=await h.product(a,'JAR',gst),nil={treatment:'nil'},today=indiaDay();
  const draft=(lines=[line(jar,'2','5',nil)],extra)=>h.draft(a,bill(mill,lines,extra));
  const versionOf=async path=>(await h.read(a,'/'+path)).body.version;
  for(let round=0;round<3;round++) {
    // Posting against archiving a product.
    const p=await h.product(a,'P'+round,gst),path=await draft([line(p,'1','1',nil)]),body=await h.confirm(a,path);
    const rows=await Promise.all([h.billSave(a,path+'/post',body),h.write(a,'/'+p+'/archive',{version:1})]);
    assert.deepEqual(statuses(rows),[200,409],JSON.stringify(codes(rows)));
    // Posting against a changed unit.
    const q=await h.product(a,'Q'+round,{...gst,unit:'kilogram'}),next=await draft([line(q,'1.5','1',nil)]),confirmed=await h.confirm(a,next);
    const unit=await Promise.all([h.billSave(a,next+'/post',confirmed),h.write(a,'/'+q,{version:1,unit:'box'})]);
    assert.equal(unit.filter(r=>r.status===200).length,1,JSON.stringify(unit.map(r=>r.body)));
    // Posting against a supplier edit.
    const s=await h.party(a,'S'+round,{gstin:undefined,registrationType:'unregistered',stateCode:undefined}),third=await h.draft(a,bill(s,[line(jar,'1','1')])),ready=await h.confirm(a,third);
    const edit=await Promise.all([h.billSave(a,third+'/post',ready),h.supplierWrite(a,'/'+s+'/archive',{version:1})]);
    assert(edit.some(r=>r.status===200));
    if(edit[0].status!==200) assert(['SUPPLIER_STATE_CONFLICT','STALE_VERSION'].includes(edit[0].body.code));
  }
  // Two bills for one product and a manual entry at the same time.
  const [x,y]=[await draft(undefined,{receivedDate:today}),await draft(undefined,{receivedDate:today})],before=await h.stock(a,jar);
  const mixed=await Promise.all([...await Promise.all([x,y].map(async p=>h.billSave(a,p+'/post',await h.confirm(a,p)))),h.save(a,increase(jar,before.version,'1','5'))]);
  assert.deepEqual(mixed.slice(0,2).map(r=>r.status),[200,200]);
  // Paying against cancelling.
  const pair=await Promise.all([h.pay(a,x,1,'1'),h.cancel(a,x)]);
  assert.equal(pair.filter(r=>r.status<300).length,1,JSON.stringify(pair.map(r=>r.body)));
  // The same command sent three times at once.
  const k=key(),same=await Promise.all([1,2,3].map(()=>h.pay(a,y,1,'10',{},k)));
  assert.deepEqual([statuses(same),new Set(same.map(r=>r.body.resultId)).size],[[201,201,201],1]);
  // Cancelling against selling the last goods.
  const last=await h.product(a,'LAST',gst),z=await draft([line(last,'2','5',nil)]);
  await h.billPost(a,z);
  const away=await Promise.all([h.cancel(a,z),h.save(a,decrease(last,1,'2'))]);
  assert.equal(away.filter(r=>r.status<300).length,1);
  await h.verify();
});
test('a saved draft or a posting cannot race a registration change',async t=>{
  const h=await harness(t);
  for(let i=0;i<3;i++) {
    const a=await h.account(),farm=await h.plain(a),jar=await h.product(a,'JAR'),version=await h.settingsVersion(a);
    const [draft,change]=await Promise.all([h.billSave(a,'',bill(farm,[line(jar,'1','1')])),
      h.change(a,{section:'registration',version,registrationType:'regular',gstin:syntheticGstin('33'),priceMode:'inclusive'})]);
    const row=await h.db.collection('settings').findOne({tenantId:a.tenant._id});
    if(draft.status===201 && change.status===200) assert.equal(row.registrationType,'regular');
    assert([draft.status,change.status].some(s=>s<300),JSON.stringify([draft.body,change.body]));
  }
});
test('an injected failure at every write leaves nothing behind',async t=>{
  const h=await harness(t),a=await h.account(true),mill=await h.party(a),jar=await h.product(a,'JAR',gst),box=await h.stocked(a,'BOX','1','1',gst),nil={treatment:'nil'};
  const path=await h.draft(a,bill(mill,[line(jar,'2','5',nil),line(box,'1','5',nil)],{receivedDate:indiaDay()})),body=await h.confirm(a,path);
  // Fail inside the transaction after each write by breaking the driver call for that collection.
  const {Collection}=require('mongoose').mongo;
  const breakAt=async(name,method,run)=>{
    const original=Collection.prototype[method],before=await counts(h);
    let hits=0;
    Collection.prototype[method]=async function(...args) {
      const result=await original.apply(this,args);
      if(this.collectionName===name && args.at(-1)?.session) { hits++; throw new Error('Injected failure'); }
      return result;
    };
    let res;
    try { res=await run(); } finally { Collection.prototype[method]=original; }
    assert(hits>0,name+' '+method);
    assert.equal(res.status,500,name+' '+method);
    assert.deepEqual(await counts(h),before,name);
  };
  const writes=[['settings','updateOne'],['suppliers','updateOne'],['products','bulkWrite'],['stockBalances','bulkWrite'],['stockMovements','insertMany'],
    ['purchases','updateOne'],['documentBalances','insertOne'],['auditLogs','insertOne'],['idempotencyKeys','insertOne']];
  for(const [name,method] of writes) await breakAt(name,method,()=>h.billSave(a,path+'/post',body));
  assert.equal((await h.detail(a,path)).status,'draft');
  await h.billPost(a,path).then(r=>assert.equal(r.status,200));
  for(const [name,method] of [['documentBalances','updateOne'],['supplierPayments','insertOne'],['auditLogs','insertOne'],['idempotencyKeys','insertOne']]) await breakAt(name,method,()=>h.pay(a,path,1,'1'));
  const c=(await h.bills(a,path+'/cancellation')).body,cancel={version:1,date:indiaDay(),reason:'x',valuationDifference:c.valuationDifference};
  for(const [name,method] of [['products','bulkWrite'],['stockBalances','bulkWrite'],['stockMovements','insertMany'],['purchases','updateOne'],['documentBalances','updateOne'],['idempotencyKeys','insertOne']])
    await breakAt(name,method,()=>h.billSave(a,path+'/cancel',cancel));
  assert.equal((await h.detail(a,path)).status,'posted');
  await h.verify();
});
test('lists and transactions agree with the sum of events, page exactly and filter',async t=>{
  const h=await harness(t),a=await h.account(true),mill=await h.party(a),farm=await h.plain(a),jar=await h.product(a,'JAR',gst),nil={treatment:'nil'},today=indiaDay();
  const make=(party,n,extra)=>h.posted(a,bill(party,[line(jar,'1',String(10+n),party===farm?undefined:nil)],{billNumber:'AB '+n,billDate:dayAgo(9-n),receivedDate:dayAgo(1),...extra}));
  const bills=[];
  for(let n=0;n<6;n++) bills.push(await make(n%3===2?farm:mill,n,n%2?{dueDate:dayAgo(2)}:{}));
  const draft=await h.draft(a,bill(farm,[],{billNumber:'ab 9'}));
  await h.pay(a,bills[0],1,'1000').expect(201);
  const p=(await h.pay(a,bills[1],1,'500').expect(201)).body;
  await h.reverse(a,p.resultId,{version:2,date:today,reason:'x'}).expect(201);
  await h.pay(a,bills[3],1,'300').expect(201);
  await h.cancel(a,bills[4]);
  const walk=async(get,query,limit)=>{
    const items=[];
    for(let cursor;;) {
      const page=(await get({...query,limit,...(cursor?{cursor}:{})}).expect(200)).body;
      items.push(...page.items);
      if(!(cursor=page.nextCursor)) return items;
    }
  };
  const list=(query,limit)=>walk(q=>h.bills(a,'',q),query,limit),ids=rows=>rows.map(r=>bills.indexOf('/'+r.id));
  for(const [query,expected] of [[{},[-1,5,4,3,2,1,0]],[{view:'draft'},[-1]],[{view:'posted'},[5,3,2,1,0]],[{view:'cancelled'},[4]],[{view:'owed'},[5,3,2,1]],[{view:'overdue'},[5,3,1]],
    [{supplierId:farm},[-1,5,2]],[{view:'owed',supplierId:farm},[5,2]],[{from:dayAgo(8),to:dayAgo(6)},[3,2,1]],[{view:'owed',to:dayAgo(7)},[2,1]],[{billNumber:'aB'},[0,1,2,3,4,5,-1]],
    [{billNumber:'ab',view:'overdue'},[1,3,5]],[{billNumber:'AB3'},[3]],[{billNumber:'zz'},[]],[{supplierId:'0'.repeat(24)},[]]]) {
    const whole=await list(query,100),name=JSON.stringify(query);
    if(query.from===undefined && !query.view && !query.billNumber && !query.supplierId) assert.deepEqual([...ids(whole)].sort(),[...expected].sort());
    else if(!ids(whole).includes(-1)) assert.deepEqual(ids(whole),expected,name);
    else assert.deepEqual([...ids(whole)].sort(),[...expected].sort(),name);
    for(const limit of [1,2,3]) assert.deepEqual(await list(query,limit),whole,name+limit);
  }
  const rows=await list({},100);
  assert.deepEqual(rows.find(r=>'/'+r.id===draft),{id:draft.slice(1),status:'draft',supplierId:farm,supplierName:'Farm',billNumber:'ab 9',billDate:dayAgo(5),version:1});
  assert.deepEqual((({state,overdue,outstandingMinor})=>[state,overdue,outstandingMinor])(rows.find(r=>'/'+r.id===bills[3])),['partial',true,'1000']);
  assert.equal(rows.find(r=>'/'+r.id===bills[0]).state,'paid');
  const next=(await h.bills(a,'',{limit:1})).body.nextCursor;
  for(const query of [{limit:2,cursor:next},{limit:1,view:'owed',cursor:next},{limit:1,cursor:next.slice(0,-2)+'AA'},{view:'x'},{from:today,to:dayAgo(1)},{limit:0},{supplierId:'x'},{sort:'x'}]) await h.bills(a,'',query).expect(400);
  for(const party of [mill,farm]) {
    const events=q=>h.transactions(a,party,q),whole=await walk(events,{},100);
    for(const limit of [1,2,3]) assert.deepEqual(await walk(events,{},limit),whole);
    const shown=(await h.suppliers(a,'/'+party).expect(200)).body;
    assert.equal(String(whole.reduce((n,e)=>n+BigInt(e.effectMinor),0n)),shown.outstandingMinor);
    const dates=whole.map(e=>e.businessDate);
    assert.deepEqual(dates,[...dates].sort().reverse());
  }
  const events=(await h.transactions(a,mill).expect(200)).body.items;
  assert.deepEqual(events.slice(0,5).map(e=>e.kind),['cancellation','payment','reversal','payment','payment']);
  assert.deepEqual([events[2].billNumber,events[2].effectMinor,events[2].method],['AB 1','500','UPI']);
  assert.deepEqual((await h.transactions(a,mill,{from:dayAgo(8),to:dayAgo(6)}).expect(200)).body.items.map(e=>e.billNumber),['AB 3','AB 1']);
  await h.transactions(a,'0'.repeat(24)).expect(404);
  await h.verify();
});
test('another business, an unfinished account and an ended session get nothing',async t=>{
  const h=await harness(t),a=await h.account(true),b=await h.account(true),pending=await h.account(false,false),mill=await h.party(a),jar=await h.product(a,'JAR',gst),theirs=await h.party(b),k=key();
  const nil={treatment:'nil'},input=bill(mill,[line(jar,'1','10',nil)]),path='/'+(await h.billSave(a,'',input,k).expect(201)).body.purchaseId;
  const paid=await h.posted(a,bill(mill,[line(jar,'1','10',nil)])),payment=(await h.pay(a,paid,1,'1').expect(201)).body.resultId;
  const body={version:1,supplierVersion:1,totalMinor:'1000',acknowledge:all},cancel={version:2,date:indiaDay(),reason:'x',valuationDifference:'0'};
  const requests=o=>[h.bills(o,path),h.bills(o,path+'/review'),h.bills(o,paid+'/cancellation'),h.bills(o,paid+'/payments'),h.billSave(o,path,{...input,version:1}),h.billSave(o,path+'/discard',{version:1}),
    h.billSave(o,path+'/post',body),h.billSave(o,paid+'/cancel',cancel),h.pay(o,paid,2,'1'),h.reverse(o,payment,{version:2,date:indiaDay(),reason:'x'}),h.transactions(o,mill),
    h.bills(o,'/receipt').set('Purchase-Receipt-Key',k),h.billSave(o,'',input),h.bills(o,'',{})];
  for(const req of requests(b).slice(0,-1)) await req.expect(404);
  assert.deepEqual((await h.bills(b).expect(200)).body,{items:[]});
  assert.deepEqual((await h.bills(b,'',{supplierId:mill}).expect(200)).body,{items:[]});
  await h.billSave(b,'',bill(theirs,[line(jar,'1','1',nil)])).expect(404);
  for(const req of requests(null)) await req.expect(401);
  for(const req of requests(pending)) assert.equal((await req.expect(403)).body.code,'ONBOARDING_REQUIRED');
  await h.bills(a).set('X-Tenant-Id',String(b.tenant._id)).expect(400);
  await h.bills(a).set('Origin','https://foreign.example.test').expect(403);
  await h.bills(a,'',{tenantId:String(b.tenant._id)}).expect(400);
  await h.bills(a,path,{x:1}).expect(400);
  await h.send(a,'post',base).send(input).expect(400);
  await h.bills(a,path).set('Idempotency-Key',key()).expect(400);
  await h.send(a,'post',base).set('Idempotency-Key',key()).type('text').send('x').expect(415);
  await h.bills(a,path).expect(200).expect('Cache-Control','private, no-store');
  await h.verify();
});
test('a paused posting cannot outlive logout, reset, outlet or membership changes',async t=>{
  const h=await harness(t);
  for(const event of ['logout','reset','outlet','membership']) {
    const a=await h.account(),farm=await h.plain(a),jar=await h.product(a,'JAR'),path=await h.draft(a,bill(farm,[line(jar,'1','10')])),body=await h.confirm(a,path);
    const authorize=h.sessions.authorizeWrite.bind(h.sessions);
    let enter,release;
    const wait=new Promise(resolve=>enter=resolve),resume=new Promise(resolve=>release=resolve);
    h.sessions.authorizeWrite=async(...args)=>{enter();await resume;return authorize(...args)};
    const request=h.billSave(a,path+'/post',body).then(r=>r.status);
    await Promise.race([wait,request.then(()=>assert.fail('Command did not reach authorization'))]);
    h.sessions.authorizeWrite=authorize;
    try {
      if(event==='logout') await h.sessions.logout(a.login.token,randomUUID());
      if(event==='reset') {
        const service=h.app.get(RecoveryService);
        await service.requestReset(a.input.email,randomUUID());
        const job=await h.db.collection('outbox').findOne({aggregateId:a.user._id,eventType:'auth.reset',status:'pending'});
        await service.reset(h.app.get(DeliveryEncryption).decrypt(job.deliverySecret,String(job._id)),key(),randomUUID());
      }
      if(event==='membership') await h.db.collection('memberships').updateOne({tenantId:a.tenant._id},{$set:{status:'disabled'}});
      if(event==='outlet') await h.db.collection('outlets').updateOne({tenantId:a.tenant._id},{$set:{active:false}});
    } finally {release();}
    assert.equal(await request,401,event);
    for(const name of ['documentBalances','stockMovements']) assert.equal(await h.db.collection(name).countDocuments({tenantId:a.tenant._id}),0);
  }
});
test('a lost reply is resolved by receipt or retry for every command',async t=>{
  const h=await harness(t),a=await h.account(true),b=await h.account(true),mill=await h.party(a),jar=await h.product(a,'JAR',gst),today=indiaDay();
  const service=h.app.get(PurchaseCommandService),run=service.execute;
  const lose=async send=>{
    const k=key();
    service.execute=async function(...args) { await run.apply(this,args); throw new Error('Synthetic response failure'); };
    try { await send(k).expect(500); } finally {service.execute=run;}
    const before=await counts(h),receipt=(await h.bills(a,'/receipt').set('Purchase-Receipt-Key',k).expect(200)).body,again=await send(k);
    assert(again.status<300);
    assert.deepEqual(again.body,receipt);
    assert.deepEqual(await counts(h),before);
    await h.bills(b,'/receipt').set('Purchase-Receipt-Key',k).expect(404);
    return receipt;
  };
  const input=bill(mill,[line(jar,'1','10',{treatment:'nil'})]),path='/'+(await lose(k=>h.billSave(a,'',input,k))).purchaseId;
  await lose(k=>h.billSave(a,path,{...input,version:1,roundOffMinor:1},k));
  const body=await h.confirm(a,path);
  await lose(k=>h.billSave(a,path+'/post',body,k));
  const {resultId}=await lose(k=>h.pay(a,path,1,'5',{},k));
  await lose(k=>h.reverse(a,resultId,{version:2,date:today,reason:'x'},k));
  const {valuationDifference}=(await h.bills(a,path+'/cancellation')).body;
  await lose(k=>h.billSave(a,path+'/cancel',{version:3,date:today,reason:'x',valuationDifference},k));
  const spare=await h.draft(a,input);
  await lose(k=>h.billSave(a,spare+'/discard',{version:1},k));
  await h.bills(a,'/receipt').set('Purchase-Receipt-Key',key()).expect(404);
  await h.verify();
});
test('verification notices any bill that disagrees with its payments, stock or history',async t=>{
  const h=await harness(t),a=await h.account(true),mill=await h.party(a),jar=await h.product(a,'JAR',gst),nil={treatment:'nil'},{Long,Decimal128,ObjectId}=require('mongoose').mongo;
  const path=await h.posted(a,bill(mill,[line(jar,'2','10',nil),line(jar,'1','7',nil)])),gone=await h.posted(a,bill(mill,[line(jar,'1','4',nil)]));
  const paid=(await h.pay(a,path,1,'100').expect(201)).body.resultId;
  await h.reverse(a,paid,{version:2,date:indiaDay(),reason:'x'}).expect(201);
  await h.cancel(a,gone);
  await h.verify();
  const id=new ObjectId(path.slice(1)),off=new ObjectId(gone.slice(1));
  const tamper=async(name,filter,update,reason)=>{
    const c=h.db.collection(name),row=await c.findOne(filter,{promoteValues:false});
    assert(row,name);
    if(update) await c.updateOne({_id:row._id},update,{bypassDocumentValidation:true});
    else await c.deleteOne({_id:row._id});
    await assert.rejects(h.verify(),reason,name+JSON.stringify(update));
    await c.replaceOne({_id:row._id},row,{upsert:true});
    await h.verify();
  };
  const l=n=>Long.fromNumber(n);
  await tamper('documentBalances',{sourceId:id},{$set:{settledMinor:l(1),outstandingMinor:l(2699)}},/purchase-balance/);
  await tamper('documentBalances',{sourceId:id},{$set:{version:9}},/purchase-balance/);
  await tamper('documentBalances',{sourceId:id},{$set:{dueDate:indiaDay()}},/purchase-balance/);
  await tamper('documentBalances',{sourceId:id},null,/purchase-balance/);
  await tamper('supplierPayments',{kind:'payment'},null,/payment-reversal/);
  await tamper('supplierPayments',{kind:'reversal'},{$set:{amountMinor:l(99)}},/payment-reversal/);
  await tamper('supplierPayments',{kind:'payment'},{$set:{supplierId:new ObjectId()}},/payment-reference/);
  await tamper('purchases',{_id:off},{$set:{'cancellation.valuationDifference':Decimal128.fromString('1')}},/purchase-cancellation/);
  await tamper('purchases',{_id:id},{$set:{receivedDate:dayAgo(4)}},/stock-source/);
  await tamper('purchases',{_id:id},{$set:{billNumberNormalized:'OTHER'}},/purchase-key/);
  await tamper('purchases',{_id:id},{$set:{supplierId:new ObjectId()}},/purchase-reference/);
  await tamper('stockMovements',{sourceId:id,sourceLineId:'2'},null,/stock-/);
  await tamper('auditLogs',{action:'purchase.payment'},{$set:{paymentId:new ObjectId()}},/purchase-history-reference/);
  await tamper('auditLogs',{action:'purchase.post',targetId:id},{$set:{targetId:new ObjectId()}},/purchase-history-reference/);
  await tamper('idempotencyKeys',{operation:'purchases.v1',kind:'payment'},{$set:{resultId:new ObjectId()}},/purchase-history-reference/);
});
