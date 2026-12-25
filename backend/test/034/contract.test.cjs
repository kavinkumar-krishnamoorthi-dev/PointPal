'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {parse}=require('yaml');
const Ajv=require('ajv-draft-04');
const {harness,item,gst,key}=require('./helpers.cjs');
const api=parse(fs.readFileSync(path.resolve(__dirname,'../../../docs/openapi.yaml'),'utf8'),{maxAliasCount:-1});
test('live product responses match the published contract',async t=>{
  const ajv=new (Ajv.default??Ajv)({strict:false,validateFormats:false,allErrors:true});
  ajv.addSchema({id:'api',components:api.components},'api');
  const done=new Set();
  const matches=(method,route,res)=>{
    const operation=api.paths[route][method];
    assert.equal(operation['x-implementation-status'],'implemented',route);
    let response=operation.responses[res.status];
    assert(response,method+' '+route+' undocumented '+res.status);
    if(response.$ref) response=api.components.responses[response.$ref.split('/').pop()];
    const schema=JSON.parse(JSON.stringify(response.content['application/json'].schema).replaceAll('"#/','"api#/'));
    const validate=ajv.compile(schema);
    assert(validate(res.body),method+' '+route+' '+res.status+' '+ajv.errorsText(validate.errors)+JSON.stringify(res.body));
    if(res.status<300) done.add(operation.operationId);
    return res;
  };
  const h=await harness(t),a=await h.account(true),b=await h.account(),tax=await h.category(a),k=key();
  const full=gst('A',{taxCategoryId:tax.id,barcode:'890',category:'Tea',hsnSac:'0902',wholesalePrice:'150',indicativePurchaseCost:'99.5',lowStockThreshold:'5'});
  const created=matches('post','/products',await h.write(a,'',full,k)), id='/'+created.body.resultId;
  matches('post','/products',await h.write(b,'',item()));
  for(const owner of [a,b]) {
    matches('get','/products',await h.read(owner));
    matches('get','/products/options',await h.read(owner,'/options'));
  }
  matches('get','/products/receipt',await h.read(a,'/receipt').set('Product-Receipt-Key',k));
  matches('post','/products/duplicate-check',await h.review(a,'create',gst('B',{barcode:'890'}),key()));
  matches('post','/products/duplicate-check',await h.review(a,'create',gst('B'),key()));
  matches('get','/products/{id}',await h.read(a,id));
  matches('patch','/products/{id}',await h.write(a,id,{version:1,name:'Edited'}));
  matches('post','/products/{id}/archive',await h.write(a,id+'/archive',{version:2}));
  matches('get','/products/{id}',await h.read(a,id));
  matches('get','/products',await h.read(a,'',{status:'archived'}));
  matches('post','/products/{id}/restore',await h.write(a,id+'/restore',{version:3}));
  matches('get','/products/{id}/activity',await h.read(a,id+'/activity',{limit:1}));
  for(const [status,method,route,request] of [
    [409,'post','/products',h.write(a,'',gst('a'))],[409,'post','/products',h.write(a,'',gst('B',{barcode:'890'}))],
    [409,'patch','/products/{id}',h.write(a,id,{version:1,name:'Late'})],[422,'post','/products',h.write(a,'',item('C'))],
    [400,'post','/products',h.write(a,'',item('C',{mrp:'1'}))],[404,'get','/products/{id}',h.read(b,id)],[401,'get','/products',h.read(null)],
  ]) assert.equal(matches(method,route,await request).status,status);
  const live=Object.entries(api.paths).filter(([p])=>p.startsWith('/products')).flatMap(([,v])=>Object.values(v))
    .filter(o=>o['x-implementation-status']==='implemented').map(o=>o.operationId);
  assert.deepEqual([...done].sort(),live.sort());
  assert.equal(live.length,10);
});
