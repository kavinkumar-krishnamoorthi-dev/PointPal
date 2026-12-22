const {test}=require('node:test');
const assert=require('node:assert/strict');
const {isDeepStrictEqual:same}=require('node:util');
const {harness,bank,replaceBank,replaceUpi,invoice,payment,key,profile,safe}=require('./helpers.cjs');

test('concurrent bank replacement, removal and lost acknowledgements commit once',async t=>{
  const h=await harness(t),a=await h.account(),v=(await h.view(a)).version;
  const g=await h.grant(a,v),cmd=payment(v,replaceBank()),k=key();
  const identical=await Promise.all([h.sendEdit(a,cmd,g,k),h.sendEdit(a,cmd,g,k)]);
  assert.deepEqual(identical.map(r=>r.status),[200,200]);
  assert.deepEqual(identical[0].body,identical[1].body);
  assert.equal((await h.receipts(a)).length,1);
  assert.equal((await h.events(a)).length,1);
  const values=[bank(),bank()],proof=await h.grant(a,v+1);
  const contenders=await Promise.all(values.map(b=>h.sendEdit(a,payment(v+1,replaceBank(b)),proof)));
  assert.deepEqual(contenders.map(r=>r.status).sort(),[200,409]);
  const row=await h.saved(a),winner=values[contenders.findIndex(r=>r.status===200)];
  assert(same(h.crypto.open({tenant:a.actor.tenantId,seller:String(row._id)},'bank',row.payment.bank),winner));
  const clear=payment(v+2,{action:'removeBank'}),last=await h.grant(a,v+2);
  const removals=await Promise.all([h.sendEdit(a,clear,last),h.sendEdit(a,clear,last)]);
  assert.deepEqual(removals.map(r=>r.status).sort(),[200,409]);
  const saved=await h.saved(a);
  assert.equal(saved.version,v+3);
  assert(!saved.payment);
  assert.equal((await h.receipts(a)).length,3);
  assert.equal((await h.events(a)).length,3);
  assert.deepEqual((await h.get(a,k)).body.receipt,identical[0].body);
  await h.sendEdit(a,cmd,undefined,k).expect(200);
  await h.change(a,invoice(v+3,{showContact:true}),k).expect(409).expect(r=>assert.equal(r.body.code,'IDEMPOTENCY_CONFLICT'));
  assert(same(saved,await h.saved(a)));
});

test('concurrent invoice edits and cross-section commands respect the shared settings version',async t=>{
  const h=await harness(t),a=await h.account(),v=(await h.view(a)).version;
  const contenders=await Promise.all(['A','B'].map(footer=>h.change(a,invoice(v,{footer}))));
  assert.deepEqual(contenders.map(r=>r.status).sort(),[200,409]);
  assert.equal((await h.view(a)).invoice.footer,contenders[0].status===200?'A':'B');
  const g=await h.grant(a,v+1);
  const result=await Promise.all([h.change(a,invoice(v+1,{showContact:true})),
    h.sendEdit(a,payment(v+1,replaceUpi()),g)]);
  assert.deepEqual(result.map(r=>r.status).sort(),[200,409]);
  const view=await h.view(a);
  assert.equal(view.version,v+2);
  assert.equal(view.payment.upiPresent,result[1].status===200);
  assert.equal(view.invoice.showContact,result[0].status===200);
  assert.equal(await h.pending(a),Number(result[0].status===200));
  await h.change(a,profile(v,{tradeName:'Stale'})).expect(409);
  assert.equal((await h.receipts(a)).length,2);
  assert.equal((await h.events(a)).length,2);
});

test('failures after encryption, settings write, audit and receipt leave a usable grant and no partial mutation',async t=>{
  const h=await harness(t),a=await h.account(),before=await h.saved(a),v=before.version;
  const b=bank(),cmd=payment(v,replaceBank(b)),g=await h.grant(a,v),k=key();
  const edit=()=>h.sendEdit(a,cmd,g,k);
  for(const [service,name] of [[h.crypto,'seal'],[h.repo,'revise'],[h.auditService,'append'],[h.receiptService,'record']]){
    const original=service[name].bind(service);
    let reached=false;
    const fail=()=>{reached=true;throw new Error('synthetic failure');};
    service[name]=name==='seal'?(...args)=>{original(...args);fail();}:async(...args)=>{await original(...args);fail();};
    try{
      const r=await edit().expect(500);
      safe([r.body,h.logs],[...Object.values(b),g]);
    }finally{service[name]=original;}
    assert(reached);
    assert(same(before,await h.saved(a)));
    assert.equal((await h.receipts(a)).length,0);
    assert.equal((await h.events(a)).length,0);
    assert.equal(await h.pending(a),1);
  }
  await edit().expect(200);
  assert.equal(await h.pending(a),0);
  assert.equal((await h.saved(a)).version,v+1);
  assert.equal((await h.events(a)).length,1);
});

test('failure after the second invoice event rolls back the preset and both audit entries',async t=>{
  const h=await harness(t),a=await h.account(),before=await h.saved(a);
  const append=h.auditService.append.bind(h.auditService);
  let count=0;
  h.auditService.append=async(...args)=>{await append(...args);if(++count===2)throw new Error('synthetic failure');};
  try{await h.change(a,invoice(before.version,{template:'thermal-80'})).expect(500);}
  finally{h.auditService.append=append;}
  assert.equal(count,2);
  assert(same(before,await h.saved(a)));
  assert.equal((await h.events(a)).length,0);
  assert.equal((await h.receipts(a)).length,0);
});
