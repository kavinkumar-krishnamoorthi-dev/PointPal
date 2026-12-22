require('reflect-metadata');
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {syntheticGstin}=require('../../../test-support/gstin.cjs');
const {completionInput}=require('../registration-fixture.cjs');
const {parseChange}=require('../../dist/modules/settings/settings.dto');
const {parseRate,parseRetirement,parseRateFilter,percentage}=require('../../dist/modules/settings/tax-rate.dto');
const {indiaDay,lifecycle}=require('../../dist/modules/settings/tax-rate.service');
const {FinancialService,financialView}=require('../../dist/modules/settings/financial.service');
const {fingerprint}=require('../../dist/modules/settings/receipt.service');
const {randomBytes}=require('node:crypto');
const {address,outletAddress}=completionInput();
const regular={registrationType:'regular',gstin:syntheticGstin('33'),address,outletAddress};
const registration=changes=>parseChange({section:'registration',version:1,outletVersion:1,changes});
const finance=changes=>parseChange({section:'financial',version:1,changes});
const rate={version:1,categoryName:'Category',rate:'12.340000',sourceRef:'Review',treatment:'taxable',effectiveFrom:'2028-02-29'};

test('registration preserves two complete addresses and validates the normalized uppercase format',()=>{
  assert.deepEqual(registration({...regular,gstin:' '+regular.gstin+' '}).changes,regular);
  const non={address,outletAddress,registrationType:'unregistered'};
  assert.deepEqual(registration(non).changes,non);
  for(const changes of [{...regular,registrationType:'composition'},{...regular,gstin:undefined},
    {...regular,gstin:regular.gstin.toLowerCase()},{...regular,gstin:'bad'},{...regular,gstin:syntheticGstin('07')},
    {...non,gstin:null},{...non,gstin:regular.gstin},{...non,address:{...address,stateCode:'07'}},
    {...non,outletAddress:{...outletAddress,postalCode:'123'}},{...non,address:{...address,line1:''}},
    {...non,tenantId:'x'},{...non,outletAddress:{...outletAddress,role:'owner'}},{...non,effectiveFrom:'2028-03-01'}])
    assert.throws(()=>registration(changes));
});

test('decimal strings retain exact percentage points and reject ambiguous inputs',()=>{
  for(const [raw,expected] of [['0','0'],['0.000000','0'],['0.000001','0.000001'],['12.340000','12.34'],
    ['10.000000','10'],['99.999999','99.999999'],['100.000000','100']]) assert.equal(percentage(raw),expected);
  for(const value of [null,0,12,1.5,{},[],true,'-1','-0','+1','01','1.',' 1','1\n','1.0000000','.12',
    '101','100.000001','1e2','NaN','∞','0x10']) assert.throws(()=>percentage(value));
});

test('rate classification and closed first/successor/retirement shapes',()=>{
  assert.equal(parseRate(rate).rate,'12.34');
  for(const treatment of ['exempt','nil','nonGST']){
    assert.equal(parseRate({...rate,treatment,rate:'0.00'}).treatment,treatment);
    assert.throws(()=>parseRate({...rate,treatment}));
  }
  for(const changes of [{treatment:'zero-rated'},{rate:'0'},{sourceRef:''},{sourceRef:'x'.repeat(121)},
    {categoryName:'x'.repeat(101)},{categoryName:' '},{effectiveFrom:'2027-02-29'},{effectiveFrom:'2028-04-31'},
    {categoryId:'a'.repeat(24)},{version:0},{tenantId:'forged'}]) assert.throws(()=>parseRate({...rate,...changes}));
  const {categoryName,...other}=rate;
  const next={...other,categoryId:'A'.repeat(24),rateVersion:1};
  assert.equal(parseRate(next).categoryId,'a'.repeat(24));
  assert.throws(()=>parseRate(other));
  const stop={version:1,rateVersion:1,effectiveTo:'2028-03-01'};
  assert.equal(parseRetirement(next.categoryId,stop).section,'retire');
  assert.throws(()=>parseRetirement('bad',stop));
  assert.throws(()=>parseRetirement(next.categoryId,{...stop,rate:'2'}));
  for(const bad of [{status:'retired'},{categoryId:'bad'},{asOf:'2027-02-29'},{limit:'101'},{cursor:['x']},{actor:'x'}])
    assert.throws(()=>parseRateFilter(bad));
});

test('India midnight and exclusive interval end',()=>{
  assert.equal(indiaDay(new Date('2028-03-31T18:29:59Z')),'2028-03-31');
  assert.equal(indiaDay(new Date('2028-03-31T18:30:00Z')),'2028-04-01');
  const row={effectiveFrom:'2028-04-01',effectiveTo:'2028-05-01'};
  assert.equal(lifecycle(row,'2028-03-31'),'scheduled');
  assert.equal(lifecycle(row,'2028-04-01'),'active');
  assert.equal(lifecycle(row,'2028-05-01'),'inactive');
});

test('financial read defaults are no-ops and fixed invariants have no writer',()=>{
  const service=new FinancialService();
  const seller={registrationType:'unregistered',defaultPriceTier:'wholesale'};
  assert.deepEqual(financialView(seller),{dateFormat:'DD/MM/YYYY',indianGrouping:true,defaultPriceTier:'wholesale'});
  assert.deepEqual(service.changes(seller,finance(financialView(seller))),{});
  assert.throws(()=>service.changes(seller,finance({priceMode:'inclusive'})));
  for(const field of ['currency','timezone','financialYear','valuation','negativeStock','costScale','quantityScale','paymentTerms','fiscalFence'])
    assert.throws(()=>finance({[field]:true}));
  for(const bad of [{priceMode:null},{defaultPriceTier:'other'},{dateFormat:'MM/DD/YYYY'},{indianGrouping:'false'},{}])
    assert.throws(()=>finance(bad));
});

test('receipt fingerprints normalize decimals and bind the rate path',()=>{
  const secret=randomBytes(32);
  const hash=c=>fingerprint(secret,'actor','tenant',c);
  assert.equal(hash(parseRate(rate)),hash(parseRate({...rate,rate:'12.34'})));
  const patch={version:1,rateVersion:1,effectiveTo:'2028-03-01'};
  assert.notEqual(hash(parseRetirement('a'.repeat(24),patch)),hash(parseRetirement('b'.repeat(24),patch)));
});

test('OpenAPI and implementation agree on sections, statuses, required receipt headers and exact percentages',()=>{
  const {readFileSync}=require('node:fs');
  const {resolve}=require('node:path');
  const api=require('yaml').parse(readFileSync(resolve(__dirname,'../../../docs/openapi.yaml'),'utf8'),
    {maxAliasCount:-1,strict:true,uniqueKeys:true});
  const patch=api.paths['/settings'].patch;
  assert.equal(patch['x-implementation-status'],'implemented');
  assert.deepEqual(patch['x-implemented-sections'],['profile','outlet','registration','financial','invoice','payment']);
  assert.deepEqual(patch['x-planned-sections'],[]);
  const list=api.paths['/settings/tax-rates'];
  for(const [operation,status] of [[list.get,200],[list.post,201],[api.paths['/settings/tax-rates/{id}'].patch,200]]){
    assert.equal(operation['x-implementation-status'],'implemented');
    assert(operation.responses[status]);
    assert.deepEqual(operation.security,[{bearerAuth:[]}]);
    assert.equal(operation.parameters.some(p=>p.name==='Idempotency-Key'&&p.required),operation!==list.get);
  }
  const wire=new RegExp(api.components.schemas.TaxPercent.pattern);
  for(const value of ['0','100','99.999999','100.000000','100.000001','-1','1.0000000','1e2'])
    assert.equal(wire.test(value),require('../../dist/database/business-settings').percent.test(value));
});
