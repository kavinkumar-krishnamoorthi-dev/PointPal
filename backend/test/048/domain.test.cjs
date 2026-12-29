'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomInt}=require('node:crypto');
const {halfUp,lineAmount,shareDiscount,taxOn}=require('../../dist/common/document-calculation');
const {calculateBill,resolveGst,supplyOf}=require('../../dist/modules/purchases/purchase-calculation');
const {draftCommand,postCommand,cancelCommand,paymentCommand,reversalCommand,discardCommand,numberKey,fiscalYear}=require('../../dist/modules/purchases/purchase.dto');
const {applyReceipt,applyEntry,average,valueText}=require('../../dist/modules/inventory/costing');
const {planReceipt,planRemoval}=require('../../dist/modules/inventory/document-stock.service');
const {readConfig}=require('../../dist/config/config');
const {redact}=require('../../dist/common/http');

const shop=(registered=true,stateCode='33')=>({registered,stateCode});
const from=(registrationType='regular',stateCode='33')=>({registrationType,stateCode});
const taxable=(rate,claimable=true)=>({treatment:'taxable',rate,claimable});
const rows=lines=>lines.map((l,i)=>({lineId:String(i+1),productId:'p'+i,...l}));
const calc=(lines,{mode='exclusive',discount,round,supplier=from(),place=shop(),types={},unit='kilogram'}={})=>calculateBill(
  {priceMode:mode,lines:rows(lines),billDiscountMinor:discount,roundOffMinor:round},l=>({type:types[l.lineId]??'goods',unit}),{supplier,shop:place});

test('the approved worked example matches to the paisa',()=>{
  const {amounts,totals,problems}=calc([{quantity:'10',unitPrice:'1000',gst:taxable('5')},{quantity:'3',unitPrice:'333',gst:taxable('18')},
    {quantity:'1',unitPrice:'200',gst:taxable('18')}],{discount:10000n,round:-44n,types:{3:'service'}});
  assert.deepEqual(problems,[]);
  assert.deepEqual(amounts.map(a=>[a.gross,a.allocated,a.taxable,a.tax.cgst,a.tax.sgst,a.total,a.stockValue]),
    [[1000000n,8929n,991071n,24777n,24777n,1040625n,991071n],[99900n,892n,99008n,8911n,8911n,116830n,99008n],[20000n,179n,19821n,1784n,1784n,23389n,undefined]]);
  assert.deepEqual(totals,{gross:1119900n,discount:10000n,taxable:1109900n,cgst:35472n,sgst:35472n,utgst:0n,igst:0n,roundOff:-44n,total:1180800n});
  assert.equal(calc([{quantity:'3',unitPrice:'333',gst:taxable('18',false)}]).amounts[0].stockValue,117882n);
});
test('average cost follows the exact value of each bill',()=>{
  const receive=(before,quantity,value)=>applyReceipt(before,{quantity,value}).after;
  const zero={quantity:0n,value:0n};
  // PU-04: 10 at 100 and 10 at 140 give 20 at 120.
  assert.equal(valueText(average(receive(receive(zero,10000n,1000000000n),10000n,1400000000n))),'120');
  // PU-05: 18% stays out of the cost only when it is claimable.
  for(const [claimable,cost] of [[true,'100'],[false,'118']]) {
    const {stockValue}=calc([{quantity:'10',unitPrice:'100',gst:taxable('18',claimable)}]).amounts[0];
    assert.equal(valueText(average(receive(zero,10000n,stockValue*10000n))),cost);
  }
  const {after,change}=applyReceipt(zero,{quantity:3000n,value:990080000n});
  assert.deepEqual([valueText(change.unitCost),after.value],['330.026667',990080000n]);
  assert.equal(applyReceipt(zero,{quantity:1n,value:10n**19n}),'limit');
  assert.equal(applyReceipt({quantity:999999999999n,value:0n},{quantity:1n,value:0n}),'limit');
  assert.equal(applyEntry(after,{kind:'decrease',quantity:3000n}).after.value,0n);
});
test('GST splits by place, and rounding follows the price basis',()=>{
  const line=[{quantity:'1',unitPrice:'0.99',gst:taxable('5')}];
  const tax=options=>{const {cgst,sgst,utgst,igst}=calc(line,options).amounts[0].tax;return [cgst,sgst,utgst,igst]};
  assert.deepEqual(tax(),[2n,2n,0n,0n]);
  assert.deepEqual(tax({supplier:from('regular','29')}),[0n,0n,0n,5n]);
  for(const code of ['04','26','31','35','38']) assert.deepEqual(tax({supplier:from('regular',code),place:shop(true,code)}),[2n,0n,2n,0n],code);
  for(const code of ['01','07','34']) assert.equal(supplyOf({supplier:from('regular',code),shop:shop(true,code)}),'sameState');
  // Inclusive GST is the remainder, and CGST takes an uneven paisa.
  assert.deepEqual(taxOn(10000n,18000000n,'sameState',true),{taxable:8475n,cgst:763n,sgst:762n,utgst:0n,igst:0n});
  assert.deepEqual(taxOn(10000n,18000000n,'interState',true),{taxable:8475n,cgst:0n,sgst:0n,utgst:0n,igst:1525n});
  assert.equal(taxOn(1n,100000000n,'sameState',true).taxable,1n);
});
test('GST choices follow the supplier and the shop',()=>{
  const allowed=(gst,supplier,registered)=>!!resolveGst(gst,{supplier:from(supplier),shop:shop(registered)});
  for(const [gst,supplier,registered,ok] of [
    [taxable('18'),'regular',true,true],[{treatment:'taxable',rate:'18'},'regular',true,false],[{treatment:'taxable',rate:'18'},'regular',false,true],
    [taxable('18'),'regular',false,false],[taxable('0'),'regular',true,false],[{treatment:'taxable',claimable:true},'regular',true,false],
    [undefined,'regular',true,false],[undefined,'regular',false,false],[{treatment:'exempt'},'regular',true,true],[{treatment:'nil'},'regular',false,true],
    [{treatment:'nonGST',rate:'0'},'regular',true,false],[{treatment:'exempt',claimable:false},'regular',true,false],
    [{treatment:'notCharged'},'regular',true,false],[{treatment:'notCharged'},'regular',false,true],
    [undefined,'composition',true,true],[undefined,'unregistered',false,true],[{treatment:'exempt'},'composition',true,false],[{treatment:'notCharged'},'unregistered',false,false],
  ]) assert.equal(allowed(gst,supplier,registered),ok,JSON.stringify([gst,supplier,registered]));
  const none=calc([{quantity:'2',unitPrice:'5'}],{supplier:from('composition','29')}).amounts[0];
  assert.deepEqual([none.tax.treatment,none.tax.igst,none.stockValue],['notCharged',0n,1000n]);
});
test('incomplete and impossible lines are reported and never guessed',()=>{
  const good={quantity:'1',unitPrice:'10',gst:taxable('5')};
  const codes=(lines,options)=>{const r=calc(lines,options);assert.equal(r.totals,undefined);return r.problems.map(p=>p.code+(p.lineId??''))};
  assert.deepEqual(codes([good,{...good,quantity:'0'}]),['QUANTITY2']);
  assert.deepEqual(codes([{...good,quantity:'1.5'}],{unit:'box'}),['QUANTITY1']);
  assert.deepEqual(codes([{...good,discountMinor:1001n}]),['DISCOUNT1']);
  assert.deepEqual(codes([{...good,gst:undefined}]),['GST1']);
  assert.deepEqual(codes([good],{discount:1001n}),['DISCOUNT']);
  assert.deepEqual(codes([{...good,quantity:'999999999.999',unitPrice:'9999999999.999999'}]),['AMOUNT_LIMIT1']);
  assert.deepEqual(codes([{...good,unitPrice:'0'}],{round:-1n}),['AMOUNT_LIMIT']);
  assert.deepEqual(codes(Array(2).fill({quantity:'1000000',unitPrice:'9000000',gst:{treatment:'exempt'}})),['AMOUNT_LIMIT']);
  assert(calc([good,{...good,gst:undefined}]).amounts[0]);
  assert.equal(calc([good,{...good,quantity:'0'}],{discount:5n}).amounts[0],undefined);
  assert.deepEqual(calc([{...good,unitPrice:'0'}]).totals.total,0n);
});
test('300 random bills agree with an independent exact calculation',()=>{
  // A separate method: exact fractions, compared by rounding only at the end.
  const round=(top,bottom)=>{const q=top/bottom,r=top%bottom;return r*2n>=bottom?q+1n:q};
  const digits=(s,n)=>{const [w,f='']=s.split('.');return BigInt(w+f.padEnd(n,'0'))};
  const states=['33','29','04'],rates=['0.25','3','5','12','18','28','40','1.234567'];
  for(let n=0;n<300;n++) {
    const inclusive=n%2===1,stateCode=states[n%3],same=n%5!==0,count=1+randomInt(12);
    const lines=Array.from({length:count},()=>{
      const quantity=String(randomInt(1,5000))+(randomInt(2)?'.'+randomInt(1,10):''),unitPrice=randomInt(0,3000)+'.'+randomInt(1,10);
      const gross=round(digits(quantity,3)*digits(unitPrice,6),10n**7n);
      return {quantity,unitPrice,...(randomInt(2)?{discountMinor:gross/BigInt(randomInt(2,20))}:{}),gst:taxable(rates[randomInt(rates.length)],!!randomInt(2))};
    });
    const net=lines.map(l=>round(digits(l.quantity,3)*digits(l.unitPrice,6),10n**7n)-(l.discountMinor??0n)),sum=net.reduce((a,b)=>a+b,0n);
    const discount=sum/BigInt(randomInt(1,30)),supplier=from('regular',same?stateCode:'07');
    const {amounts,totals,problems}=calc(lines,{mode:inclusive?'inclusive':'exclusive',discount,supplier,place:shop(true,stateCode),round:7n});
    assert.deepEqual(problems,[]);
    assert.equal(amounts.reduce((a,x)=>a+x.allocated,0n),discount);
    let total=7n;
    amounts.forEach((a,i)=>{
      assert(a.allocated*sum>discount*net[i]-sum && a.allocated*sum<discount*net[i]+sum);
      const left=net[i]-a.allocated,rate=digits(a.tax.rate,6),{cgst,sgst,utgst,igst}=a.tax;
      if(inclusive) {
        assert.equal(a.taxable,round(left*10n**8n,10n**8n+rate));
        assert.equal(a.total,left);
        if(same) assert(cgst-sgst-utgst===0n||cgst-sgst-utgst===1n);
      } else {
        assert.equal(a.taxable,left);
        assert.deepEqual([cgst,sgst+utgst,igst],same?[round(left*rate,2n*10n**8n),round(left*rate,2n*10n**8n),0n]:[0n,0n,round(left*rate,10n**8n)]);
      }
      assert.equal(sgst===0n||utgst===0n,true);
      assert.equal(a.total,a.taxable+cgst+sgst+utgst+igst);
      assert.equal(a.stockValue,a.taxable+(lines[i].gst.claimable?0n:cgst+sgst+utgst+igst));
      total+=a.total;
    });
    assert.equal(totals.total,total);
  }
  assert.deepEqual(shareDiscount(100n,[1n,1n,1n].map(x=>x*100n)),[34n,33n,33n]);
  assert.deepEqual(shareDiscount(0n,[0n,0n]),[0n,0n]);
  assert.throws(()=>shareDiscount(1n,[0n]));
  assert.equal(halfUp(1n,2n),1n);
  assert.equal(lineAmount(1n,5000n),0n);
});
test('stock plans keep line order, sequences and the whole remaining value',()=>{
  const held=new Map([['b',{sequence:4,lastMovementDate:'2026-01-01',holding:{quantity:3000n,value:10000000n}}]]);
  const plan=planReceipt([{lineId:'10',productId:'b',quantity:1000n,value:1n},{lineId:'2',productId:'b',quantity:1000n,value:2n},{lineId:'3',productId:'a',quantity:1000n,value:3n}],held);
  assert.deepEqual(plan.steps.map(s=>[s.productId,s.lineId,s.sequence]),[['a','3',1],['b','2',5],['b','10',6]]);
  assert.equal(plan.after.get('b').value,10000003n);
  assert.equal(planRemoval([{productId:'b',quantity:3001n}],held),undefined);
  assert.equal(planRemoval([{productId:'c',quantity:1n}],held),undefined);
  assert.equal(planRemoval([{productId:'b',quantity:3000n}],held)[0].outcome.change.value,-10000000n);
});
test('commands accept only the documented structure',()=>{
  const id='0'.repeat(24),line={productId:id,quantity:'1.50',unitPrice:'2.000000',gst:{treatment:'taxable',rate:'5.00',claimable:true}};
  const good={supplierId:id,billNumber:' ab 7 ',billDate:'2026-04-01',receivedDate:'2026-04-02',priceMode:'exclusive',lines:[line],roundOffMinor:-100,billDiscountMinor:'0'};
  const {input}=draftCommand(good);
  assert.deepEqual([input.billNumber,input.lines[0].quantity,input.lines[0].unitPrice,input.lines[0].gst.rate,input.roundOffMinor],['ab 7','1.5','2','5',-100n]);
  assert(draftCommand({...good,lines:[]}));
  assert(draftCommand({...good,lines:[{...line,quantity:'0',gst:{treatment:'taxable'}}]}));
  for(const bad of [{billNumber:''},{billNumber:'a'.repeat(51)},{billDate:'1999-12-31'},{billDate:'2026-02-30'},{receivedDate:undefined},{dueDate:'2026-03-31'},{dueDate:null},
    {priceMode:'net'},{lines:Array(101).fill(line)},{lines:{}},{roundOffMinor:101},{roundOffMinor:'1'},{roundOffMinor:0.5},{billDiscountMinor:1},{billDiscountMinor:'-1'},{supplierId:'x'},
    {tenantId:id},{status:'posted'},{totals:{}},{version:1},...[{quantity:'1.0001'},{quantity:'-1'},{quantity:1},{unitPrice:'1e3'},{unitPrice:undefined},{discountMinor:5},{lineId:'1'},{cost:'1'},
      {gst:{}},{gst:{treatment:'cess'}},{gst:{treatment:'taxable',rate:'100.1'}},{gst:{treatment:'taxable',rate:5}},{gst:{treatment:'taxable',claimable:'yes'}},{gst:{treatment:'nil',cess:'1'}},{productId:null}]
      .map(change=>({lines:[{...line,...change}]}))]) assert.throws(()=>draftCommand({...good,...bad}),JSON.stringify(bad));
  assert.throws(()=>draftCommand(good,id));
  const post={version:1,supplierVersion:1,totalMinor:'1',acknowledge:['zeroCost','startsStock']};
  assert.deepEqual(postCommand(post,id).acknowledge,['startsStock','zeroCost']);
  for(const bad of [{version:0},{supplierVersion:'1'},{totalMinor:1},{acknowledge:['x']},{acknowledge:['zeroCost','zeroCost']},{acknowledge:undefined},{force:true}]) assert.throws(()=>postCommand({...post,...bad},id));
  const cancel={version:1,date:'2026-04-01',reason:' Wrong ',valuationDifference:'-1.50'};
  assert.deepEqual([cancelCommand(cancel,id).reason,cancelCommand(cancel,id).valuationDifference,cancelCommand({...cancel,valuationDifference:'-0'},id).valuationDifference],['Wrong','-1.5','0']);
  for(const bad of [{reason:''},{reason:'a'.repeat(201)},{valuationDifference:'1.1234567'},{valuationDifference:1},{date:'x'}]) assert.throws(()=>cancelCommand({...cancel,...bad},id));
  const pay={version:1,amountMinor:'1',date:'2026-04-01',method:'cash'};
  assert(paymentCommand({...pay,reference:'R'},id));
  for(const bad of [{amountMinor:'0'},{amountMinor:'01'},{amountMinor:'1000000000000000'},{method:'cheque'},{reference:''},{reference:'a'.repeat(101)},{reason:'x'}]) assert.throws(()=>paymentCommand({...pay,...bad},id));
  assert.throws(()=>reversalCommand({version:1,date:'2026-04-01'},id));
  assert.throws(()=>discardCommand({},id));
  assert.equal(numberKey(' inv\t7/ａ straße '),'INV7/ＡSTRASSE');
  assert.deepEqual(['2026-03-31','2026-04-01','2099-12-31'].map(fiscalYear),['2025-26','2026-27','2099-00']);
  const hidden=JSON.stringify(redact({billNumber:'secret1',reason:'secret2',reference:'secret3',amountMinor:'secret4','purchase-receipt-key':'secret5',valuationDifference:'secret6'}));
  assert(!hidden.includes('secret'));
});
