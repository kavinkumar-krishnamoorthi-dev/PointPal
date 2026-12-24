'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomBytes}=require('node:crypto');
const {command,derived,merged,profile}=require('../../dist/modules/customers/customer.dto');
const {directory}=require('../../dist/modules/customers/customer-query.service');
const {confirmation,confirmed,encodeCursor,decodeCursor}=require('../../dist/modules/customers/customer-security');
const {readConfig}=require('../../dist/config/config');
const {testEnv}=require('../config-fixture.cjs');
const {syntheticGstin}=require('../../../test-support/gstin.cjs');
const {minimal,keys}=require('./helpers.cjs');
const buyer=minimal('Example');
const address={line1:'Line',city:'Example',country:'IN',stateCode:'33'};
const registered={name:'Buyer',registrationType:'regular',stateCode:'33',gstin:syntheticGstin('33')};
const create=v=>command('create',v).changes;
test('normalized input and derived keys preserve local email case and domestic equivalence',()=>{
  const p=create({...buyer,name:'  A   B ',phone:'98765 43210',email:'Local@EXAMPLE.TEST'});
  assert.deepEqual(derived(p),{nameKey:'a b',phoneKey:'+919876543210',emailKey:'Local@example.test'});
  assert.equal(derived(create({...p,phone:'+91 (98765) 43210'})).phoneKey,derived(p).phoneKey);
  assert.equal(create({...buyer,name:'e\u0301'}).name,'é');
  assert.equal(create({...buyer,name:'தமிழ்'}).name,'தமிழ்');
});
for(const [field,values] of Object.entries({
  name:['',null,'   ','a\nb','a'.repeat(201),{$gt:''}],customerKind:['owner',null],registrationType:['composition',null],
  creditDays:[366,-1,0.1,'3',null],phone:['1 2 3 4','+91number','1'.repeat(16)],stateCode:['25',33],
  email:['none','x@example','a'.repeat(255)],billingAddress:[{},null,{...address,postalCode:'000001'},{...address,extra:true}],
  notes:['a'.repeat(2001)],preferredPriceTier:['auto'],active:[true],tenantId:['injected'],version:[1],
})){
  test('reject invalid '+field,()=>{for(const value of values)assert.throws(()=>create({...buyer,[field]:value}))});
}
test('GST, addresses, optional credit and explicit clears validate the merged document',()=>{
  assert.equal(create({...registered,gstin:registered.gstin.toLowerCase(),customerKind:'individual',creditDays:0,
    billingAddress:address,shippingAddress:{...address,stateCode:'07'}}).gstin,registered.gstin);
  assert.equal(create({...buyer,creditDays:365,customerKind:'business'}).creditDays,365);
  for(const p of [{...buyer,gstin:registered.gstin},{...registered,stateCode:'07'},{...registered,gstin:'invalid'},
    {...registered,billingAddress:{...address,stateCode:'07'}}])assert.throws(()=>create(p));
  assert.throws(()=>merged(registered,{registrationType:'unregistered'}));
  assert.equal(merged(registered,{registrationType:'unregistered',gstin:null}).gstin,undefined);
  assert.throws(()=>profile({...buyer,notes:null}));
});
test('pagination rejects bad filters, limits, modes and sort mismatches',()=>{
  for(const q of [{limit:'0'},{limit:'101'},{limit:1},{sort:'idAsc'},{tenantId:'a'},{status:'all'},{limit:['5']}])
    assert.throws(()=>directory(q,false));
  for(const q of [{mode:'name',term:'',limit:1},{mode:'phone',term:'9876543210',sort:'nameAsc'},{mode:'gstin',term:'invalid'}])
    assert.throws(()=>directory(q,true));
});
test('review proof and cursor reject rebind, modification and expiration',()=>{
  const k=randomBytes(32),scope=['A','B'],expiry=Date.now()+300000;
  const proof=confirmation(k,scope,expiry);
  assert(confirmed(k,scope,proof));
  assert(!confirmed(k,['B','A'],proof));
  assert(!confirmed(k,scope,confirmation(k,scope,Date.now()-1)));
  assert(!confirmed(randomBytes(32),scope,proof));
  const c=encodeCursor(k,scope,['private']);
  assert.deepEqual(decodeCursor(k,scope,c),['private']);
  assert.throws(()=>decodeCursor(k,['A'],c));
  assert.throws(()=>decodeCursor(k,scope,c+'a'));
  const original=Date.now;
  try {Date.now=()=>original()+901000;assert.throws(()=>decodeCursor(k,scope,c));}
  finally{Date.now=original;}
});
test('customer secrets are optional together and independently validated',()=>{
  const env=testEnv(),params=keys();
  assert.equal(readConfig(env).customers,undefined);
  assert(readConfig({...env,...params}).customers);
  assert.throws(()=>readConfig({...env,CUSTOMER_REVIEW_KEY:params.CUSTOMER_REVIEW_KEY}));
  assert.throws(()=>readConfig({...env,...params,CUSTOMER_CURSOR_KEY:env.JWT_SIGNING_KEY}));
  assert.throws(()=>readConfig({...env,...params,CUSTOMER_CURSOR_KEY:params.CUSTOMER_REVIEW_KEY}));
});
