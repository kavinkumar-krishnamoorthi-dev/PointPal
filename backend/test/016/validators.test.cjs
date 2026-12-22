const {test}=require('node:test');
const assert=require('node:assert/strict');
const {mongo}=require('mongoose');
const {fresh,businesses,invoke,mutable,now,oid,rate}=require('./helpers.cjs');
const invalid=promise=>assert.rejects(promise,error=>error.code===121);
test('MongoDB enforces the expanded strict validators and preserves prior authentication events',async t=>{
  const {client,db}=await fresh(t);
  const [{tenantId,userId,member,outletId}]=await businesses(db);
  const before=await invoke(client,'preflight');
  assert.deepEqual(before.inventory,{application:28,ledger:1,automatic:29,secondary:57,indexes:86,validators:9,deferred:19,applied:5});
  const migrated=await invoke(client);
  assert.deepEqual(migrated.inventory,{application:28,ledger:1,automatic:29,secondary:59,indexes:88,validators:12,deferred:16,applied:6});
  const collection=n=>db.collection(n);
  const insert=(name,row)=>collection(name).insertOne({...row,_id:oid()});
  const change=(name,set)=>collection(name).updateOne({tenantId},{$set:set});
  await t.test('tax percentage BSON, scale, treatment, dates, provenance and timeline index',async()=>{
    const good=rate(tenantId);
    await insert('taxRates',good);
    for(const rateValue of ['NaN','Infinity','-Infinity','-0.1','0','100.000001','0.0000001','1.1234567']){
      await invalid(insert('taxRates',{...rate(tenantId),rate:mongo.Decimal128.fromString(rateValue)}));
    }
    for(const patch of [{rate:1},{rate:'1'},{sourceRef:''},{version:1.2},{effectiveTo:'2025-01-01'},{treatment:'exempt'}])
      await invalid(insert('taxRates',{...rate(tenantId),...patch}));
    await insert('taxRates',{...rate(tenantId),rate:mongo.Decimal128.fromString('100')});
    for(const treatment of ['nil','nonGST','exempt'])await insert('taxRates',{...rate(tenantId),treatment,rate:mongo.Decimal128.fromString('0')});
    await assert.rejects(insert('taxRates',good),e=>e.code===11000);
  });
  await t.test('settings and outlets retain identity, PINs, prefixes, independent copies and omitted fields',async()=>{
    const settings=await collection('settings').findOne({tenantId});
    assert(!Object.hasOwn(settings,'tradeName'));
    await change('settings',{tradeName:'Trade',invoiceFormat:{year:'YYZZ',padding:6,separator:'-'}});
    await collection('settings').updateOne({tenantId},{$unset:{tradeName:''}});
    const outlet=await collection('outlets').findOne({tenantId});
    await change('outlets',{address:settings.address});
    await change('settings',{'address.city':'Different'});
    const copy=await collection('outlets').findOne({tenantId});
    assert(copy._id.equals(outlet._id));assert.equal(copy.version,1);assert.equal(copy.address.city,settings.address.city);
    const current=await collection('settings').findOne({tenantId});
    assert.equal(current.tradeName,undefined);assert.equal(current.invoiceSeries,'INV');assert.equal(current.creditSeries,'CN');
    for(const patch of [{version:0},{invoiceFormat:{year:'YYZZ',padding:0,separator:'-'}},{'template.templateId':'thermal-58'},
      {currency:'USD'},{'address.postalCode':'bad'},{'template.paymentDetails':''},{paymentDetails:''}])await invalid(change('settings',patch));
    for(const patch of [{phone:'bad'},{version:1.5},{'address.postalCode':'bad'}])await invalid(change('outlets',patch));
  });
  await t.test('each encrypted group enforces BSON binary length and closed shape',async()=>{
    const envelope={schema:1,kid:'fixture',nonce:Buffer.alloc(12),tag:Buffer.alloc(16),ciphertext:Buffer.alloc(2)};
    for(const field of ['bank','upi','instructions']){
      const payment={showBank:false,showUpi:false,[field]:envelope};
      await change('settings',{payment});
      for(const patch of [{schema:2},{nonce:Buffer.alloc(11)},{tag:Buffer.alloc(15)},{ciphertext:Buffer.alloc(0)},
        {ciphertext:Buffer.alloc(4097)},{unexpected:'invalid'},{nonce:'invalid'}]){
        await invalid(change('settings',{payment:{...payment,[field]:{...envelope,...patch}}}));
      }
    }
  });
  await t.test('digest-only family-root slot, expiration, rotation child and original TTL',async()=>{
    const session=mutable();
    const issuedAt=new Date(), expiresAt=new Date(+issuedAt+600000);
    const root={...session,tenantId,userId,familyId:session._id,authVersion:1,expiresAt,tokenHash:'a'.repeat(64)};
    await collection('refreshSessions').insertOne(root);
    const g={issuedAt,expiresAt:new Date(+issuedAt+300000),digest:'b'.repeat(64),membershipId:member,outletId,purpose:'payment',settingsVersion:1};
    await change('refreshSessions',{settingsGrant:g});
    for(const patch of [{digest:'x'},{purpose:'unknown'},{expiresAt:issuedAt},{expiresAt:new Date(+issuedAt+300001)},{extra:true}])
      await invalid(change('refreshSessions',{settingsGrant:{...g,...patch}}));
    await invalid(insert('refreshSessions',{...root,tokenHash:'c'.repeat(64),settingsGrant:g}));
    await insert('refreshSessions',{...root,tokenHash:'c'.repeat(64)});
    assert.deepEqual((await collection('refreshSessions').indexes()).filter(x=>x.expireAfterSeconds===0).map(x=>x.key),[{expiresAt:1}]);
  });
  await t.test('private canonical metadata by purpose, no arbitrary properties',async()=>{
    const doc={...mutable(),tenantId,uploadedBy:userId,objectKey:'a'.repeat(32),storage:'local',purpose:'signature',
      mime:'image/png',sizeBytes:1048576,width:1600,height:800,checksum:'f'.repeat(64),status:'ready',codecVersion:'1',transitionedAt:now};
    for(const patch of [{width:1601},{height:801},{sizeBytes:1048577},{mime:'image/svg+xml'},{objectKey:'../bad'},
      {purpose:'other'},{filename:'unsafe'},{checksum:'short'},{status:'published'},{storage:'unknown'}])await invalid(insert('attachments',{...doc,...patch}));
    await insert('attachments',doc);
    await insert('attachments',{...doc,objectKey:'b'.repeat(32),purpose:'logo',width:2048,height:2048,sizeBytes:2097152,mime:'image/jpeg'});
  });
  await t.test('business audit events are closed and existing auth events remain valid',async()=>{
    const event={tenantId,actorId:userId,createdAt:now,occurredAt:now,correlationId:'synthetic',targetType:'settings',targetId:oid(),
      action:'settings.profile.update',domain:'settings',settingsVersion:2,changedFields:['legalName']};
    await insert('auditLogs',event);
    for(const patch of [{after:{}},{reason:'x'},{changedFields:['unknown']},{changedFields:['address','address']},{domain:'other'},
      {actorId:null},{action:'settings.invalid'}])await invalid(insert('auditLogs',{...event,...patch}));
    assert.equal(await collection('auditLogs').countDocuments({action:'auth.onboarding.complete'}),2);
  });
  await t.test('actor-bound unique receipts reject request bodies and unapproved fields',async()=>{
    const receipt={tenantId,actorId:userId,operation:'settings.v1',key:'a'.repeat(22),requestHash:'b'.repeat(64),createdAt:now,
      digestKeyId:'synthetic',settingsVersion:2,changed:true,resultId:oid(),responseCode:200};
    for(const patch of [{actorId:null},{requestHash:'x'},{responseCode:500},{body:{}},{settingsVersion:0}])
      await invalid(insert('idempotencyKeys',{...receipt,...patch}));
    await insert('idempotencyKeys',receipt);
    await assert.rejects(insert('idempotencyKeys',receipt),e=>e.code===11000);
  });
  for(const [n,name,filter,sort] of [['taxRates','bs006_tax_timeline',{tenantId},{effectiveFrom:-1,_id:-1}],
    ['auditLogs','bs006_activity',{tenantId,domain:'settings'},{occurredAt:-1,_id:-1}]]) {
    const spec=(await collection(n).indexes()).find(x=>x.name===name);
    assert.deepEqual(Object.entries(spec.key),Object.entries({...Object.fromEntries(Object.keys(filter).map(k=>[k,1])),...sort}));
    assert(!spec.unique&&!spec.partialFilterExpression);
    const plan=await collection(n).find(filter).sort(sort).hint(name).explain('queryPlanner');
    assert(!JSON.stringify(plan.queryPlanner.winningPlan).includes('"SORT"'));
  }
  assert.equal((await invoke(client,'verify')).completed,true);
});
