'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {applyEntry,average,exact,scaled,isLow,quantityText,valueText}=require('../../dist/modules/inventory/costing');
const {stockCommand}=require('../../dist/modules/inventory/inventory.dto');
const {InventoryController}=require('../../dist/modules/inventory/inventory.controller');
const {PROTECTED_POLICY}=require('../../dist/common/authorization-policy');
const {redact}=require('../../dist/common/http');
const {readConfig}=require('../../dist/config/config');
const {testEnv}=require('../config-fixture.cjs');
const {opening,increase,decrease,keys}=require('./helpers.cjs');
const id='a'.repeat(24), q=v=>scaled(v,3), c=v=>scaled(v,6);
const view=h=>[quantityText(h.quantity),valueText(h.value),valueText(average(h))];
const run=(...steps)=>steps.reduce((h,[kind,n,cost])=>{
  const r=applyEntry(h,{kind,quantity:q(n),unitCost:cost===undefined?undefined:c(cost)});
  assert.equal(typeof r,'object',String(r));
  return r.after;
},{quantity:0n,value:0n});

test('FRD costing examples are exact',()=>{
  assert.deepEqual(view(run(['opening','10','100'],['increase','10','140'])),['20','2400','120']);
  assert.deepEqual(view(run(['opening','10','100'],['increase','10','140'],['decrease','5'])),['15','1800','120']);
  assert.deepEqual(view(run(['opening','3','10'],['increase','3','11'],['decrease','4'])),['2','21','10.5']);
  assert.deepEqual(view(run(['opening','3','10'],['increase','3','11'],['decrease','4'],['decrease','2'])),['0','0','0']);
});
test('thirds leave no residue and rounding is half up',()=>{
  const third=run(['opening','2','1'],['increase','1','2']);
  assert.deepEqual(view(third),['3','4','1.333333']);
  const one=applyEntry(third,{kind:'decrease',quantity:q('1')});
  assert.equal(valueText(one.change.value),'-1.333333');
  assert.deepEqual(view(one.after),['2','2.666667','1.333334']);
  assert.deepEqual(view(applyEntry(one.after,{kind:'decrease',quantity:q('2')}).after),['0','0','0']);
  assert.equal(valueText(run(['opening','0.001','0.0005']).value),'0.000001');
  assert.equal(valueText(run(['opening','0.001','0.000499']).value),'0');
});
test('limits and shortage refuse without a result',()=>{
  const h=run(['opening','999999999.999','0.01']);
  assert.equal(applyEntry(h,{kind:'increase',quantity:1n,unitCost:0n}),'limit');
  assert.equal(applyEntry(run(['opening','99999','9999999999']),{kind:'increase',quantity:q('2'),unitCost:c('9999999999')}),'limit');
  assert.equal(applyEntry({quantity:0n,value:0n},{kind:'opening',quantity:1n,unitCost:c('9999999999.999999')}),'limit');
  assert.equal(applyEntry(run(['opening','1','1']),{kind:'decrease',quantity:q('1.001')}),'insufficient');
});
// Independent model: exact fractions with one rounding per entry, written without the production helpers.
test('10,000 random entries match an independent exact model',()=>{
  let seed=41;
  const next=n=>(seed=(seed*1103515245+12345)%2147483648)%n;
  const half=(top,bottom)=>{const w=top/bottom,r=top%bottom;return r*2n>=bottom?w+1n:w;};
  for(let run=0;run<100;run++) {
    let h={quantity:0n,value:0n},mq=0n,mv=0n,sumQ=0n,sumV=0n;
    for(let i=0;i<100;i++) {
      const down=mq>0n && next(2)===1, amount=down?(next(5)?1n+BigInt(next(2147483647))%mq:mq):BigInt(1+next(5000000)), cost=BigInt(next(2147483647));
      const r=applyEntry(h,{kind:down?'decrease':'increase',quantity:amount,unitCost:down?undefined:cost});
      if(down) { mv-=amount===mq?mv:half(amount*mv,mq); mq-=amount; }
      else { mv+=half(amount*cost,1000n); mq+=amount; }
      h=r.after; sumQ+=r.change.quantity; sumV+=r.change.value;
      assert.deepEqual([h.quantity,h.value,sumQ,sumV],[mq,mv,mq,mv]);
      assert(h.value>=0n && (h.quantity>0n || h.value===0n));
      if(mq) assert.equal(average(h),half(mv*1000n,mq));
    }
  }
});
test('text conversion is canonical and never yields negative zero',()=>{
  for(const [s,p] of [['0',3],['0.001',3],['-0.5',3],['999999999.999',3],['0.000001',6],['-12.34',6],['1000',6]]) assert.equal(exact(scaled(s,p),p),s);
  assert.equal(exact(0n,6),'0');
  assert.throws(()=>scaled('1.0001',3));
  assert.deepEqual([isLow('3','5'),isLow('5','5'),isLow('6','5'),isLow('0','0'),isLow('10','9.5'),isLow(undefined,'5'),isLow('1',undefined)],
    [true,true,false,true,false,false,false]);
});
test('commands are canonical',()=>{
  assert.deepEqual(stockCommand(increase('A'.repeat(24),1,'10.500','1.10',{note:' e\u0301 ',acknowledge:['zeroCost']})),
    {productId:id,kind:'increase',quantity:'10.5',unitCost:'1.1',reason:'found',note:'é',businessDate:increase().businessDate,version:1,acknowledge:['zeroCost']});
  assert.deepEqual(stockCommand(opening(id,'0',undefined,{acknowledge:undefined})).acknowledge,[]);
});
const invalid={
  opening:[{version:1},{reason:'found'},{unitCost:undefined},{quantity:'0'},{outletId:id}],
  increase:[{version:0},{unitCost:undefined},{reason:'damaged'},{reason:undefined},{reason:'other'},{quantity:'0'},{quantity:'0.000'}],
  decrease:[{unitCost:'1'},{reason:'found'},{reason:'opening'},{reason:'other',note:' '}],
};
const shared=[{quantity:5},{quantity:'-1'},{quantity:'1e3'},{quantity:'01'},{quantity:'1.0001'},{quantity:'1000000000'},{unitCost:'1.1234567'},
  {unitCost:'10000000000'},{unitCost:1},{businessDate:'2026-02-30'},{businessDate:'1999-12-31'},{businessDate:'01/02/2026'},{businessDate:null},
  {version:1.5},{version:'1'},{productId:'x'},{productId:null},{kind:'sale'},{note:'a'.repeat(201)},{note:'a\nb'},{note:null},
  {acknowledge:['all']},{acknowledge:['zeroCost','zeroCost']},{acknowledge:true},{tenantId:id},{actorId:id},{averageCost:'1'},{sequence:2}];
const make={opening:x=>opening(id,'5','10',x),increase:x=>increase(id,1,'5','10',x),decrease:x=>decrease(id,1,'5',x)};
for(const kind of Object.keys(make)) test('reject invalid '+kind,()=>{
  stockCommand(make[kind]({}));
  for(const change of [...shared,...invalid[kind]]) assert.throws(()=>stockCommand(make[kind](change)),JSON.stringify(change));
});
test('routes are guarded, keys are independent and stock facts are redacted',()=>{
  const p=InventoryController.prototype;
  for(const [name,required] of Object.entries({list:['inventory:read'],alerts:['inventory:read'],movements:['inventory:read'],detail:['inventory:read'],
    receipt:['inventory:read','inventory:adjust'],preview:['inventory:read','inventory:adjust'],adjust:['inventory:adjust']}))
    assert.deepEqual({...Reflect.getMetadata(PROTECTED_POLICY,p[name])},{scope:'business',required});
  const env={...testEnv(),...keys()};
  assert(readConfig(env).inventory);
  assert.equal(readConfig(testEnv()).inventory,undefined);
  assert.throws(()=>readConfig({...env,INVENTORY_CURSOR_KEY:env.INVENTORY_RECEIPT_KEYRING.slice(5)}));
  for(const k of Object.keys(keys())) assert.throws(()=>readConfig({...env,[k]:undefined}),k);
  assert.deepEqual(redact({unitCost:'1',averageCost:'1',value:'1',note:'x',deltaValue:'1',valueAfter:'1',referenceCost:'1',status:409}),
    {unitCost:'[redacted]',averageCost:'[redacted]',value:'[redacted]',note:'[redacted]',deltaValue:'[redacted]',valueAfter:'[redacted]',referenceCost:'[redacted]',status:409});
});
