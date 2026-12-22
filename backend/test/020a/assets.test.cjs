const {test}=require('node:test');
const assert=require('node:assert/strict');
const sharp=require('sharp');
const {harness,scope,key,png,jpeg}=require('./fixtures.cjs');
const jpg={name:'example.jpg',mime:'image/jpeg'};
const sig={kind:'signature'};

test('logo binding, no-op, retry, normalized JPEG replacement, implicit visibility removal and history',async t=>{
  const h=await harness(t),a=await h.account(true),b=await h.account();
  const v=(await h.view(a)).version,bytes=await png(),k=key();
  await h.getImage(a).expect(404);
  const result=await h.put(a,v,bytes,{k}).expect(200);
  assert.deepEqual(result.body,{version:v+1,changed:true});
  assert.equal((await h.view(a)).hasLogo,true);
  const read=await h.getImage(a).expect(200).expect('Content-Type','image/png')
    .expect('Cache-Control','private, no-store').expect('X-Content-Type-Options','nosniff');
  assert(!read.body.equals(bytes));
  const meta=await sharp(read.body).metadata();
  assert(meta.hasAlpha&&!meta.exif&&!meta.icc);
  assert.equal((await sharp(read.body).raw().toBuffer())[3],128);
  const [original]=await h.versions(a);
  assert.equal(original.status,'ready');
  assert.deepEqual((await h.put(a,v,bytes,{k,name:'other.png'}).expect(200)).body,result.body);
  assert.deepEqual((await h.get(a,k)).body.receipt,result.body);
  const replacement=await jpeg();
  await h.put(a,v,replacement,{...jpg,k}).expect(409).expect(r=>assert.equal(r.body.code,'IDEMPOTENCY_CONFLICT'));
  assert.deepEqual((await h.put(a,v+1,bytes).expect(200)).body,{version:v+1,changed:false});
  assert.equal((await h.versions(a)).length,1);
  await h.getImage(b).expect(404);
  await h.del(b,(await h.view(b)).version).expect(404);
  await h.put(a,v+1,replacement,jpg).expect(200);
  const fresh=await h.getImage(a).expect(200).expect('Content-Type','image/jpeg');
  const rotated=await sharp(fresh.body).metadata();
  assert.equal(rotated.width,9);
  assert.equal(rotated.height,7);
  assert(!rotated.exif&&!rotated.orientation&&!rotated.icc);
  assert.equal((await h.saved(a)).version,v+2);
  await h.db.collection('settings').updateOne(scope(a),{$set:{'template.showLogo':true}});
  const remove=key();
  await h.del(a,v+2,{k:remove}).expect(200);
  await h.del(a,v+2,{k:remove}).expect(200);
  await h.del(a,v+3).expect(404);
  await h.getImage(a).expect(404);
  const final=await h.view(a);
  assert(!final.hasLogo&&!final.invoice.showLogo);
  const versions=await h.versions(a);
  assert.deepEqual(versions.map(i=>i.status),['superseded','superseded']);
  assert.notEqual(versions[0].objectKey,versions[1].objectKey);
  assert((await h.store.read(a.actor.tenantId,versions[0])).equals(read.body));
  assert((await h.store.read(a.actor.tenantId,versions[1])).equals(fresh.body));
  const events=await h.events(a);
  assert.deepEqual(events.map(e=>e.action).sort(),['settings.invoice.update','settings.logo.remove',
    'settings.logo.replace','settings.logo.upload']);
  assert.equal((await h.events(b)).length,0);
  const evidence=JSON.stringify([events,h.logs,result.body,final]);
  for(const s of [original.objectKey,original.checksum,'sample.png',bytes.toString('base64')])assert(!evidence.includes(s));
});

test('signature proof purpose, tenant, expiry, single write, repeated current reads and revocation',async t=>{
  const h=await harness(t),a=await h.account(),b=await h.account();
  const v=(await h.view(a)).version,bytes=await png();
  await h.getImage(a,'signature').expect(403);
  await h.put(a,v,bytes,sig).expect(403);
  const g=await h.grant(a,v,'signatureWrite'),k=key();
  await h.put(b,(await h.view(b)).version,bytes,{...sig,g}).expect(403);
  await h.getImage(a,'signature',g).expect(403);
  const saved=await h.put(a,v,bytes,{...sig,g,k}).expect(200);
  assert.deepEqual((await h.put(a,v,bytes,{...sig,g,k}).expect(200)).body,saved.body);
  await h.del(a,v+1,{...sig,g}).expect(403);
  await h.getImage(a,'signature',g).expect(403);
  await h.getImage(a).expect(404);
  const read=await h.grant(a,v+1,'signatureRead');
  for(let i=0;i<2;i++)await h.getImage(a,'signature',read).expect(200).expect('Cache-Control','private, no-store');
  await h.getImage(b,'signature',read).expect(403);
  await h.del(a,v+1,{...sig,g:read}).expect(403);
  await h.db.collection('refreshSessions').updateOne({...scope(a),settingsGrant:{$exists:true}},{$set:{
    'settingsGrant.issuedAt':new Date(Date.now()-60000),'settingsGrant.expiresAt':new Date(Date.now()-1)}});
  await h.getImage(a,'signature',read).expect(403);
  const renew=await h.grant(a,v+1,'signatureWrite');
  await h.put(a,v+1,await jpeg(),{...sig,...jpg,g:renew}).expect(200);
  const remove=await h.grant(a,v+2,'signatureWrite');
  await h.db.collection('settings').updateOne(scope(a),{$set:{'template.showSignature':true}});
  await h.del(a,v+2,{...sig,g:remove}).expect(200);
  assert.equal((await h.view(a)).hasSignature,false);
  assert.equal((await h.saved(a)).template.showSignature,false);
  assert.equal((await h.events(a)).length,4);
  assert(!JSON.stringify(h.logs).includes(g));
  await h.sessions.logout(a.login.token,key());
  await h.put(a,v,bytes,{...sig,g,k}).expect(401);
});

test('guards, scope injection, wrong MIME, oversized or malformed upload, attempt cap and stale settings',async t=>{
  const h=await harness(t),a=await h.account(),b=await h.account(false,false);
  const v=(await h.view(a)).version,bytes=await png();
  await h.getImage(null).expect(401);
  await h.put(b,1,bytes).expect(403);
  await h.getImage(a,'other').expect(400);
  await h.getImage(a).set('X-Tenant-Id',b.actor.tenantId).expect(400);
  await h.put(a,v,bytes).query({assetId:'fake'}).expect(400);
  await h.write(a,'put',v).send({file:'not multipart'}).expect(415);
  await h.del(a,v).set('Origin','https://example.invalid').expect(403);
  await h.del(a,'01').expect(400);
  await h.put(a,v+1,bytes).expect(409);
  await h.put(a,v,bytes,jpg).expect(415);
  await h.put(a,v,Buffer.alloc(2097153)).expect(413);
  await h.put(a,v,bytes.subarray(0,28)).expect(422);
  await h.put(a,v,bytes).field('tenant','bad').expect(400);
  await h.put(a,v,bytes).expect(429);
  assert.equal((await h.saved(a)).version,v);
  assert.equal((await h.versions(a)).length,0);
});

test('unconfigured storage refuses intake without writing a pending candidate',async t=>{
  const h=await harness(t,false),a=await h.account();
  await h.put(a,(await h.view(a)).version,await png()).expect(503).expect(r=>assert.equal(r.body.code,'STORAGE_UNAVAILABLE'));
  assert.equal((await h.versions(a)).length,0);
});
