const {test}=require('node:test');
const assert=require('node:assert/strict');
const {harness,invoice,scope,key,profile,replaceUpi,replaceBank,visibility}=require('./helpers.cjs');
const {base}=require('../017/helpers.cjs');
const {png}=require('../020a/fixtures.cjs');
const path=kind=>base+'/assets/'+kind;

test('onboarding defaults, legacy terms migration, both presets, protected fields and no-op behavior',async t=>{
  const h=await harness(t),a=await h.account(true),before=await h.view(a),v=before.version;
  assert.equal(before.invoice.template,'standard-a4');
  assert.equal(before.invoice.showSignature,false);
  await h.db.collection('settings').updateOne(scope(a),{$set:{'template.terms':'Legacy terms'}});
  assert.equal((await h.view(a)).invoice.terms,'Legacy terms');
  for(const template of ['thermal-58','custom'])await h.change(a,invoice(v,{template})).expect(422);
  for(const patch of [{showTax:false},{templateId:'standard-a4'},{showUpi:true},{logoId:a.actor.userId}])
    await h.change(a,invoice(v,patch)).expect(400);
  for(const patch of [{terms:'<script>'},{footer:'{{code}}'},{showLogo:true}])await h.change(a,invoice(v,patch)).expect(422);
  const receipt=await h.change(a,invoice(v,{template:'thermal-80',amountInWords:true,showContact:true,
    footer:'First\r\nSecond'})).expect(200).expect('Cache-Control','private, no-store');
  assert.deepEqual(receipt.body,{version:v+1,changed:true});
  const thermal=await h.saved(a);
  assert.deepEqual([thermal.template.templateId,thermal.template.version,thermal.template.paper],['thermal-80','1','thermal']);
  assert.equal(thermal.template.terms,'Legacy terms');
  assert.equal(thermal.template.footer,'First\nSecond');
  assert(thermal.template.showContact&&thermal.template.amountInWords);
  const noop=await h.change(a,invoice(v+1,{terms:'Legacy terms',template:'thermal-80'})).expect(200);
  assert.equal(noop.body.changed,false);
  assert.deepEqual(await h.saved(a),thermal);
  await h.change(a,invoice(v+1,{terms:'New terms',footer:null})).expect(200);
  const revised=await h.saved(a);
  assert.equal(revised.terms,'New terms');
  assert(!Object.hasOwn(revised.template,'terms')&&!Object.hasOwn(revised.template,'footer'));
  await h.change(a,invoice(v+2,{template:'standard-a4',terms:null})).expect(200);
  const last=await h.saved(a);
  assert.equal(last.template.paper,'A4');
  assert(!Object.hasOwn(last,'terms')&&!Object.hasOwn(last.template,'terms'));
  assert.equal((await h.events(a,{action:'settings.template.change'})).length,2);
  assert.equal((await h.events(a,{action:'settings.invoice.update'})).length,3);
});

test('live logo and signature bindings, proof gates, clearing and historical version preservation',async t=>{
  const h=await harness(t,true),a=await h.account(),b=await h.account(true);
  const v=(await h.view(a)).version,picture=await png();
  const media=(kind,method,v,g)=>{
    const r=h.send(a,method,path(kind)).set('Idempotency-Key',key()).set('Settings-Version',String(v));
    if(g)r.set('Settings-Grant',g);
    return method==='put'?r.attach('file',picture,'mark.png'):r;
  };
  const show=version=>invoice(version,{showSignature:true});
  await h.change(a,show(v)).expect(403);
  await h.sendEdit(a,show(v),await h.grant(a,v,'signatureWrite')).expect(422);
  await media('logo','put',v).expect(200);
  await h.change(a,invoice(v+1,{showLogo:true})).expect(200);
  await media('signature','put',v+2,await h.grant(a,v+2,'signatureWrite')).expect(200);
  const saved=await h.saved(a);
  await h.sendEdit(a,show(v+3),await h.grant(a,v+3,'signatureRead')).expect(403);
  const g=await h.grant(a,v+3,'signatureWrite');
  await h.sendEdit(a,show(v+3),g).expect(200);
  const read=await h.view(a);
  assert(read.invoice.showSignature&&read.invoice.showLogo);
  assert(!JSON.stringify(read).includes(picture.toString('base64')));
  await h.sendEdit(a,invoice(v+4,{showSignature:false}),g).expect(403);
  const bv=(await h.view(b)).version;
  await h.change(b,invoice(bv,{signatureId:String(saved.signatureId)})).expect(400);
  await h.change(b,invoice(bv,{showLogo:true})).expect(422);
  await media('signature','delete',v+4,await h.grant(a,v+4,'signatureWrite')).expect(200);
  await media('logo','delete',v+5).expect(200);
  const after=await h.view(a);
  assert(!after.invoice.showSignature&&!after.invoice.showLogo&&!after.hasSignature&&!after.hasLogo);
  const history=await h.db.collection('attachments').find(scope(a)).toArray();
  assert.equal(history.length,2);
  for(const row of history)assert.equal(row.status,'superseded');
});

test('concurrent asset removal and visibility edits cannot leave a dangling preference',async t=>{
  const h=await harness(t,true),a=await h.account(),v=(await h.view(a)).version;
  await h.send(a,'put',path('logo')).set('Idempotency-Key',key()).set('Settings-Version',String(v))
    .attach('file',await png(),'logo.png').expect(200);
  // The owner authorization fence is already held inside a write attempt.
  // Race the actual HTTP commands before either grabs that fence.
  const request=()=>h.send(a,'delete',path('logo')).set('Settings-Version',String(v+1)).set('Idempotency-Key',key());
  const [remove,enable]=await Promise.all([request(),h.change(a,invoice(v+1,{showLogo:true}))]);
  assert.deepEqual([remove.status,enable.status].sort(),[200,409]);
  const winner=await h.view(a);
  assert.equal(winner.version,v+2);
  assert.equal(winner.hasLogo,enable.status===200);
  assert.equal(winner.invoice.showLogo,winner.hasLogo);
  if(winner.hasLogo)await h.send(a,'delete',path('logo')).set('Settings-Version',String(v+2))
    .set('Idempotency-Key',key()).expect(200);
  const final=await h.view(a);
  assert(!final.hasLogo&&!final.invoice.showLogo);
});

test('business activity projects exact approved fields, strict ties, filters, bounded tenant cursors and separate account activity',async t=>{
  const h=await harness(t),a=await h.account(),b=await h.account(),v=(await h.view(a)).version;
  await h.change(a,profile(v,{tradeName:'Synthetic'})).expect(200);
  await h.change(a,invoice(v+1,{template:'thermal-80'})).expect(200);
  await h.pay(a,v+2,replaceBank());
  await h.pay(a,v+3,replaceUpi());
  await h.pay(a,v+4,visibility(true,true));
  await h.pay(a,v+5,{action:'removeBank'});
  const collection=h.db.collection('auditLogs'),match={...scope(a),domain:'settings'};
  await collection.updateMany(match,{$set:{occurredAt:new Date('2026-02-01T00:00:00Z')}});
  const expected=await collection.find(match).sort({_id:-1}).toArray();
  assert.equal(expected.length,8);
  let cursor,first;
  const rows=[];
  do{
    const page=(await h.audit(a,{limit:2,...(cursor&&{cursor})}).expect(200).expect('Cache-Control','private, no-store')).body;
    rows.push(...page.items);
    cursor=page.nextCursor;
    first??=cursor;
  }while(cursor);
  assert.deepEqual(rows.map(e=>[e.action,e.version]),expected.map(e=>[e.action,e.settingsVersion]));
  for(const e of rows){
    assert.deepEqual(Object.keys(e).sort(),['action','actorId','changedFields','occurredAt','version']);
    assert.equal(e.actorId,a.actor.userId);
  }
  assert.equal((await h.events(b)).length,0);
  await h.audit(b,{cursor:first}).expect(404);
  await h.audit(a,{cursor:first,action:'settings.invoice.update'}).expect(400);
  await h.audit(a,{cursor:first+'A'}).expect(400);
  await h.audit(a,{action:'auth.login'}).expect(400);
  await h.audit(a,{limit:101}).expect(400);
  const filtered=await h.events(a,{action:'settings.payment.visibility'});
  assert.equal(filtered.length,2);
  const personal=await h.send(a,'get','/api/v1/audit').expect(200);
  assert(!JSON.stringify(personal.body).includes('settings.payment'));
  assert.equal(await collection.countDocuments(match),8);
});

test('onboarding and invoice editing share the same plain text boundary',async t=>{
  const h=await harness(t),a=await h.account(false,false);
  const complete=terms=>a.submit({...a.data,template:{...a.data.template,terms}});
  for(const invalid of ['<script>','{{expression}}','0'.repeat(6),'x'.repeat(1501),Array(21).fill('X').join('\n')])
    await complete(invalid).expect(422);
  await complete(' First\r\nSecond ').expect(200);
  const view=await h.view(a);
  assert.equal(view.invoice.terms,'First\nSecond');
  await h.change(a,invoice(view.version,{terms:null})).expect(200);
  const row=await h.saved(a);
  assert(!Object.hasOwn(row,'terms')&&!Object.hasOwn(row.template,'terms'));
});
