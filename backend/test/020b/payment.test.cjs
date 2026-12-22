const {test}=require('node:test');
const assert=require('node:assert/strict');
const {isDeepStrictEqual:same}=require('node:util');
const {mongo}=require('mongoose');
const {harness,scope,secret,key,ring,bank,upi,instructions,payment,invoice,profile,replaceBank,replaceUpi,
  replaceInstructions,visibility,safe}=require('./helpers.cjs');

test('full bank, UPI and instruction groups persist separately, masked, protected and redacted',async t=>{
  const h=await harness(t),a=await h.account(true),b=await h.account();
  const before=await h.view(a),v=before.version,k=key(),bankValue=bank(),handle=upi(),note=instructions();
  const g=await h.grant(a,v),cmd=payment(v,replaceBank(bankValue));
  const r=await h.sendEdit(a,cmd,g,k).expect(200).expect('Cache-Control','private, no-store');
  assert.deepEqual(r.body,{version:v+1,changed:true});
  assert.equal(await h.pending(a),0);
  assert.deepEqual((await h.sendEdit(a,cmd,undefined,k).expect(200)).body,r.body);
  assert.deepEqual((await h.get(a,k).expect(200)).body.receipt,r.body);
  const conflict=await h.sendEdit(a,payment(v,replaceBank()),g,k).expect(409);
  assert.equal(conflict.body.code,'IDEMPOTENCY_CONFLICT');
  await h.sendEdit(a,payment(v+1,replaceUpi(handle)),g).expect(403);
  await h.pay(a,v+1,replaceUpi(handle));
  await h.pay(a,v+2,replaceInstructions(note));
  const saved=await h.saved(a);
  const ctx={tenant:a.actor.tenantId,seller:String(saved._id)};
  for(const [group,value] of [['bank',bankValue],['upi',handle],['instructions',note]]){
    const e=saved.payment[group];
    assert.deepEqual(Object.keys(e).sort(),['ciphertext','kid','nonce','schema','tag']);
    assert.equal(e.schema,1);
    for(const field of ['nonce','tag','ciphertext'])assert(e[field] instanceof mongo.Binary);
    assert.equal(e.nonce.length(),12);
    assert.equal(e.tag.length(),16);
    assert(same(h.crypto.open(ctx,group,e),value));
  }
  assert.equal(new Set(['bank','upi','instructions'].map(k=>saved.payment[k].nonce.value().toString('hex'))).size,3);
  const current=await h.view(a);
  assert.deepEqual(current.payment,{bankPresent:true,upiPresent:true,instructionsPresent:true,
    bankHint:'****'+bankValue.accountNumber.slice(-4),upiHint:'****@****',showBank:false,showUpi:false});
  assert.deepEqual((await h.view(b)).payment,before.payment);
  assert.equal((await h.get(b,k)).body.receipt,undefined);
  await h.pay(a,v+3,visibility(true,true));
  const visible=await h.saved(a);
  const sameResult=await h.pay(a,v+4,replaceBank(bankValue));
  assert.deepEqual(sameResult,{version:v+4,changed:false});
  assert(same(await h.saved(a),visible));
  const history=await h.events(a);
  assert.equal(history.length,4);
  assert.deepEqual(history.map(e=>e.action).sort(),['settings.payment.bank.replace','settings.payment.instructions.replace',
    'settings.payment.upi.replace','settings.payment.visibility']);
  const invalid=await h.sendEdit(a,payment(v+4,replaceBank({...bankValue,accountNumber:current.payment.bankHint}))).expect(400);
  await h.sendEdit(a,payment(v+4,replaceUpi(current.payment.upiHint))).expect(400);
  const audit=await h.db.collection('auditLogs').find(scope(a)).toArray();
  const evidence=[history,current,await h.view(a),audit,await h.receipts(a),h.logs,r.body,conflict.body,invalid.body];
  safe([saved,visible,...evidence],[...Object.values(bankValue),handle,note,g,...Array.from(h.config.paymentKeys.keys.values(),k=>k.toString('hex'))]);
  safe(evidence,['ciphertext','"nonce"','"tag"','"kid"','"accountNumber"','"ifsc"']);
});

test('bank replacement resets only its visibility, omits branch and leaves the UPI ciphertext intact',async t=>{
  const h=await harness(t),a=await h.account(),v=(await h.view(a)).version;
  await h.pay(a,v,replaceBank());
  await h.pay(a,v+1,replaceUpi());
  await h.pay(a,v+2,visibility(true,true));
  const old=await h.saved(a),next=bank();
  delete next.branch;
  await h.pay(a,v+3,replaceBank(next));
  const changed=await h.saved(a);
  assert(same(old.payment.upi,changed.payment.upi));
  assert(same(h.crypto.open({tenant:a.actor.tenantId,seller:String(old._id)},'bank',changed.payment.bank),next));
  assert(!changed.payment.showBank&&changed.payment.showUpi);
  await h.pay(a,v+4,{action:'removeUpi'});
  const after=await h.saved(a);
  assert(!after.payment.showUpi&&!after.payment.upi);
  assert(same(after.payment.bank,changed.payment.bank));
  const flags=await h.events(a,{action:'settings.payment.visibility'});
  assert.deepEqual(flags.map(e=>e.version),[v+5,v+4,v+3]);
  assert.deepEqual(flags[0].changedFields,['showUpi']);
  assert.deepEqual(flags[1].changedFields,['showBank']);
});

test('UPI replacement and independent removal need complete commands and only touch their own destinations',async t=>{
  const h=await harness(t),a=await h.account(),v=(await h.view(a)).version;
  const grant=await h.grant(a,v);
  await h.sendEdit(a,payment(v,visibility(false,true)),grant).expect(422);
  for(const bad of [replaceBank({holder:'Only'}),{...replaceUpi(),showUpi:true},{action:'visibility',showBank:true},
    {action:'replaceUpi',upiId:null},{action:'removeBank',bank:null}])await h.sendEdit(a,payment(v,bad),grant).expect(400);
  await h.sendEdit(a,payment(v,replaceUpi()),grant).expect(200);
  await h.pay(a,v+1,visibility(false,true));
  const next=upi();
  await h.pay(a,v+2,replaceUpi(next));
  const row=await h.saved(a);
  assert(!row.payment.showUpi);
  assert(h.crypto.open({tenant:a.actor.tenantId,seller:String(row._id)},'upi',row.payment.upi)===next);
  await h.pay(a,v+3,replaceBank());
  await h.pay(a,v+4,{action:'removeBank'});
  const result=await h.view(a);
  assert(!result.payment.bankPresent&&result.payment.upiPresent);
  assert((await h.events(a)).some(e=>e.action==='settings.payment.bank.remove'));
});

test('explicit protected instruction removal leaves no placeholder and repeated removal is a no-op',async t=>{
  const h=await harness(t),a=await h.account(),v=(await h.view(a)).version;
  await h.pay(a,v,replaceInstructions());
  await h.pay(a,v+1,{action:'removeInstructions'});
  const saved=await h.saved(a);
  assert(!Object.hasOwn(saved,'payment'));
  assert.deepEqual(await h.pay(a,v+2,{action:'removeInstructions'}),{changed:false,version:v+2});
  assert(same(saved,await h.saved(a)));
  assert.equal((await h.events(a)).length,2);
});

test('authorization, scope, purpose, expiry, membership and logout guard both writes and receipt replay',async t=>{
  const h=await harness(t),a=await h.account(),b=await h.account(),incomplete=await h.account(false,false);
  const v=(await h.view(a)).version,cmd=payment(v,replaceBank()),k=key();
  await h.change(null,cmd).expect(401);
  await h.change(incomplete,cmd).expect(403);
  await h.change(a,cmd).expect(403).expect(r=>assert.equal(r.body.code,'RECENT_PASSWORD_REQUIRED'));
  await h.change(a,{...cmd,tenantId:b.actor.tenantId}).expect(400);
  await h.change(a,cmd).set('X-Outlet-Id',b.actor.outletId).expect(400);
  await h.sendEdit(a,cmd,await h.grant(a,v,'signatureWrite')).expect(403);
  const g=await h.grant(a,v);
  await h.sendEdit(b,cmd,g).expect(403);
  await h.db.collection('refreshSessions').updateOne({...scope(a),settingsGrant:{$exists:true}},{$set:{
    'settingsGrant.issuedAt':new Date(Date.now()-60000),'settingsGrant.expiresAt':new Date(Date.now()-1)}});
  await h.sendEdit(a,cmd,g).expect(403);
  assert.equal((await h.receipts(a)).length,0);
  const proof=await h.grant(a,v);
  await h.sendEdit(a,cmd,proof,k).expect(200);
  await h.db.collection('memberships').updateOne(scope(a),{$set:{status:'disabled'}});
  await h.sendEdit(a,cmd,proof,k).expect(401);
  await h.db.collection('memberships').updateOne(scope(a),{$set:{status:'active'}});
  await h.sessions.logout(a.login.token,key());
  await h.sendEdit(a,cmd,proof,k).expect(401);
});

test('missing key blocks writes and tampered BSON fails closed without consuming proof or disclosing data',async t=>{
  const h=await harness(t),a=await h.account(),b=await h.account();
  const v=(await h.view(a)).version,g=await h.grant(a,v),keys=h.config.paymentKeys;
  h.config.paymentKeys=undefined;
  const cmd=payment(v,replaceBank());
  await h.sendEdit(a,cmd,g).expect(503);
  assert.equal(await h.pending(a),1);
  h.config.paymentKeys=keys;
  await h.sendEdit(a,cmd,g).expect(200);
  await h.pay(b,(await h.view(b)).version,replaceBank());
  const prior=await h.saved(a),other=await h.saved(b),proof=await h.grant(a,v+1);
  const target=h.db.collection('settings'),remove=payment(v+1,{action:'removeBank'});
  h.config.paymentKeys=ring('different');
  await h.get(a).expect(503);
  await h.sendEdit(a,remove,proof).expect(503);
  h.config.paymentKeys=keys;
  const corrupt=Buffer.from(prior.payment.bank.ciphertext.value());corrupt[0]^=1;
  for(const replacement of [{bank:other.payment.bank},{upi:prior.payment.bank},
    {bank:{...prior.payment.bank,ciphertext:new mongo.Binary(corrupt)}}]){
    await target.updateOne(scope(a),{$set:{payment:{...replacement,showBank:false,showUpi:false}}});
    const snapshot=await h.saved(a);
    const error=await h.get(a).expect(503);
    assert.equal(error.body.code,'PAYMENT_UNAVAILABLE');
    await h.sendEdit(a,remove,proof).expect(503);
    assert(same(snapshot,await h.saved(a)));
    assert.equal(await h.pending(a),1);
    assert.equal((await h.receipts(a)).length,1);
    assert.equal((await h.events(a)).length,1);
    safe([error.body,h.logs],Object.values(cmd.changes.bank));
  }
  await target.updateOne(scope(a),{$set:{payment:prior.payment}});
  await h.sendEdit(a,remove,proof).expect(200);
});

test('historical decryption survives unrelated revisions and writes use only the active key',async t=>{
  const h=await harness(t),a=await h.account(),v=(await h.view(a)).version;
  const first=secret(),second=secret();
  h.config.paymentKeys=ring('old',[['old',first]]);
  await h.pay(a,v,replaceBank());
  const old=await h.saved(a);
  h.config.paymentKeys=ring('new',[['old',first],['new',second]]);
  await h.change(a,profile(v+1,{tradeName:'Local test'})).expect(200);
  await h.change(a,invoice(v+2,{showContact:true})).expect(200);
  await h.pay(a,v+3,replaceUpi());
  const row=await h.saved(a);
  assert(same(old.payment.bank,row.payment.bank));
  assert.equal(row.payment.upi.kid,'new');
  assert((await h.view(a)).payment.bankPresent);
});
