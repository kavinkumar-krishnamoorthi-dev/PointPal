const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomBytes}=require('node:crypto');
const {parseChange,parseVerification,parseAudit,receiptKey}=require('../../dist/modules/settings/settings.dto');
const {changesTo,safeAddress}=require('../../dist/modules/settings/profile.service');
const {fingerprint}=require('../../dist/modules/settings/receipt.service');
const {onboardingFields}=require('../../dist/modules/auth/onboarding.service');
const {completionInput}=require('../registration-fixture.cjs');
const {readConfig}=require('../../dist/config/config');
const {testEnv}=require('../config-fixture.cjs');
const {redact}=require('../../dist/common/http');
const change=changes=>parseChange({section:'profile',version:1,changes});
const address=completionInput().address;
test('profile NFC, internal spacing, optional clears, email domain and Unicode limits',()=>{
  const normalized=change({legalName:'  Cafe\u0301  Store ',tradeName:null,email:'Test@EXAMPLE.TEST',website:'https://example.test'});
  assert.equal(normalized.changes.legalName,'Café  Store');
  assert.equal(normalized.changes.email,'Test@example.test');
  assert.equal(normalized.changes.tradeName,null);
  assert.equal(Object.hasOwn(normalized.changes,'phone'),false);
  change({legalName:'🚀'.repeat(200)});
  assert.throws(()=>change({legalName:'🚀'.repeat(201)}));
});
test('reject mass assignment, invalid contact, blank, internal control and forbidden state values',()=>{
  for(const changes of [{},{legalName:null},{tradeName:''},{legalName:'\n'},{email:'bad'},{phone:'1'},
    {constitution:'a'.repeat(81)},{website:'http://example.test'},{website:'https://user@example.test'},
    {address:{...address,postalCode:'000000'}},{address:{...address,stateCode:'00'}},{address:{...address,tenantId:'x'}},
    {'address.city':'x'},{$set:{}},{registrationType:'regular'},{gstin:'invalid'},{version:1}])assert.throws(()=>change(changes));
});
test('outlet requires both versions. No implicit scope or live link',()=>{
  const command={version:2,outletVersion:1,section:'outlet',changes:{address,name:' Outlet '}};
  assert.equal(parseChange(command).changes.name,'Outlet');
  for(const patch of [{version:'2'},{outletVersion:0},{outletId:'other'},{changes:{copy:true}},{changes:{name:'a'.repeat(121)}}])
    assert.throws(()=>parseChange({...command,...patch}));
  assert.deepEqual(changesTo({address},{address:{...address},email:null}),{});
  assert.throws(()=>changesTo({address},{address:{...address,stateCode:'27'}}),{status:409});
  assert(!Object.hasOwn(safeAddress({...address,privateValue:true}),'privateValue'));
});
test('fingerprint binds canonical changes, scope, V, explicit nulls and proof purpose',()=>{
  const key=randomBytes(32),c=change({legalName:' Seller ',email:null});
  const digest=fingerprint(key,'a','t',c);
  assert.equal(fingerprint(key,'a','t',change({email:null,legalName:'Seller'})),digest);
  for(const args of [['a','t',change({legalName:'Seller'})],['a','other',c],['other','t',c],['a','t',{...c,version:2}],['a','t',c,'payment']])
    assert.notEqual(fingerprint(key,...args),digest);
  assert.throws(()=>receiptKey('short'));
});
test('only approved purposes and original password bytes',()=>{
  for(const purpose of ['registration','numbering','payment','signatureRead','signatureWrite'])
    assert.equal(parseVerification({purpose,version:1,currentPassword:' value '}).currentPassword,' value ');
  for(const patch of [{purpose:'profile'},{currentPassword:''},{currentPassword:'a'.repeat(129)},{actorId:'x'}])
    assert.throws(()=>parseVerification({purpose:'payment',version:1,currentPassword:'x',...patch}));
});
test('audit filter allowlist and page bounds',()=>{
  assert.equal(parseAudit({}).limit,25);
  assert.equal(parseAudit({limit:'100'}).limit,100);
  for(const query of [{limit:'101'},{limit:'1.0'},{limit:['1']},{cursor:''},{tenantId:'x'},{action:'auth.login'}])
    assert.throws(()=>parseAudit(query));
});
test('onboarding maps only approved template fields even in direct service calls',()=>{
  const valid=completionInput();
  assert.deepEqual(onboardingFields(valid).settings.template,valid.template);
  for(const patch of [{paymentDetails:''},{payment:{}},{bank:{}},{constructor:{}},{logoId:'x'},{terms:{nested:true}}])
    assert.throws(()=>onboardingFields({...valid,template:{...valid.template,...patch}}));
});
test('receipt and cursor keys are independent and redaction covers grant and payment fields',()=>{
  const key=randomBytes(32).toString('hex');
  assert.throws(()=>readConfig({...testEnv(),SETTINGS_RECEIPT_KEY:key,SETTINGS_CURSOR_KEY:key}));
  assert.deepEqual(Object.values(redact({grant:'x',payment:'x',digest:'x',currentPassword:'x'})),Array(4).fill('[redacted]'));
});
