'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {parse}=require('yaml');
const Ajv=require('ajv-draft-04');
const {harness,opening,increase,decrease,key,item}=require('./helpers.cjs');
const api=parse(fs.readFileSync(path.resolve(__dirname,'../../../docs/openapi.yaml'),'utf8'),{maxAliasCount:-1});
test('live inventory requests and responses match the published contract',async t=>{
  const ajv=new (Ajv.default??Ajv)({strict:false,validateFormats:false,allErrors:true});
  ajv.addSchema({id:'api',components:api.components},'api');
  const compile=schema=>ajv.compile(JSON.parse(JSON.stringify(schema).replaceAll('"#/','"api#/')));
  const done=new Set(), input=compile({$ref:'#/components/schemas/StockEntryInput'});
  const matches=(method,route,res)=>{
    const operation=api.paths[route][method];
    assert.equal(operation['x-implementation-status'],'implemented',route);
    let response=operation.responses[res.status];
    assert(response,method+' '+route+' undocumented '+res.status);
    if(response.$ref) response=api.components.responses[response.$ref.split('/').pop()];
    const validate=compile(response.content['application/json'].schema);
    assert(validate(res.body),method+' '+route+' '+res.status+' '+ajv.errorsText(validate.errors)+JSON.stringify(res.body));
    if(res.status<300 && route.startsWith('/inventory')) done.add(operation.operationId);
    return res;
  };
  const sent=body=>{assert(input(body),JSON.stringify(body)+ajv.errorsText(input.errors));return body;};
  const h=await harness(t),a=await h.account(true),b=await h.account(),k=key();
  const id=await h.goods(a,'A',{priceMode:'inclusive',category:'Tea',lowStockThreshold:'5',indicativePurchaseCost:'9.5'});
  await h.goods(a,'B',{priceMode:'inclusive'});
  const adjust='/inventory/adjustments',one='/inventory/products/{id}';
  matches('get',one,await h.stockGet(a,'/products/'+id));
  matches('post',adjust+'/preview',await h.preview(a,sent(opening(id,'3','10'))));
  matches('post',adjust,await h.save(a,sent(opening(id,'3','10',{note:'Count'})),k));
  matches('post',adjust+'/preview',await h.preview(a,sent(decrease(id,1,'1'))));
  matches('post',adjust,await h.save(a,sent(increase(id,1,'1','10.333333'))));
  matches('post',adjust,await h.save(a,sent(decrease(id,2,'1',{reason:'other',note:'Gift'}))));
  matches('get','/inventory/receipt',await h.stockGet(a,'/receipt').set('Inventory-Receipt-Key',k));
  matches('get',one,await h.stockGet(a,'/products/'+id));
  for(const owner of [a,b]) for(const p of ['','/alerts','/movements']) matches('get','/inventory'+p,await h.stockGet(owner,p,{limit:1}));
  matches('get','/inventory/movements',await h.stockGet(a,'/movements',{productId:id}));
  matches('get','/products',await h.read(a));
  matches('get','/products/{id}',await h.read(a,'/'+id));
  for(const [status,method,route,request] of [
    [409,'post',adjust,h.save(a,opening(id,'1','1'))],[409,'post',adjust,h.save(a,decrease(id,3,'100'))],[409,'post',adjust,h.save(a,decrease(id,1,'1'))],
    [422,'post',adjust,h.save(a,decrease(id,3,'1.5'))],[400,'post',adjust,h.save(a,{})],[404,'post',adjust,h.save(b,decrease(id,3,'1'))],
    [409,'post',adjust+'/preview',h.preview(a,decrease(id,3,'100'))],[404,'get',one,h.stockGet(b,'/products/'+id)],[401,'get','/inventory',h.stockGet(null)],
    [409,'post','/products/{id}/archive',h.write(a,'/'+id+'/archive',{version:1})],
  ]) assert.equal(matches(method,route,await request).status,status);
  // The published input schema refuses what the service refuses.
  for(const body of [opening(id,'1','1',{version:1}),increase(id,1,'1','1',{reason:'damaged'}),decrease(id,1,'1',{unitCost:'1'}),decrease(id,1,'1',{sequence:1})]) assert(!input(body));
  const live=Object.entries(api.paths).filter(([p])=>p.startsWith('/inventory')).flatMap(([,v])=>Object.values(v)).map(o=>o.operationId);
  assert.deepEqual([...done].sort(),live.sort());
  assert.equal(live.length,7);
});
