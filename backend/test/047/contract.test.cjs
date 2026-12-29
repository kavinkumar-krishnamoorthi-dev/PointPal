'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {parse}=require('yaml');
const Ajv=require('ajv-draft-04');
const {harness,minimal,registered,key}=require('./helpers.cjs');
const api=parse(fs.readFileSync(path.resolve(__dirname,'../../../docs/openapi.yaml'),'utf8'),{maxAliasCount:-1});
test('live supplier requests and responses match the published contract',async t=>{
  const ajv=new (Ajv.default??Ajv)({strict:false,validateFormats:false,allErrors:true});
  ajv.addSchema({id:'api',components:api.components},'api');
  const compile=schema=>ajv.compile(JSON.parse(JSON.stringify(schema).replaceAll('"#/','"api#/')));
  const done=new Set();
  const matches=(method,route,res)=>{
    const operation=api.paths[route][method];
    assert.equal(operation['x-implementation-status'],'implemented',route);
    let response=operation.responses[res.status];
    assert(response,method+' '+route+' undocumented '+res.status);
    if(response.$ref) response=api.components.responses[response.$ref.split('/').pop()];
    const validate=compile(response.content['application/json'].schema);
    assert(validate(res.body),method+' '+route+' '+res.status+' '+ajv.errorsText(validate.errors)+JSON.stringify(res.body));
    if(res.status<300) done.add(operation.operationId);
    return res;
  };
  const h=await harness(t),a=await h.account(true),b=await h.account(),k=key();
  const address={line1:'Line',line2:'Two',city:'City',stateCode:'33',postalCode:'600001',country:'IN'};
  const full=registered('Mill',{phone:'98765 43210',email:'a@b.test',address,paymentDays:30,notes:'Note'});
  assert(compile({$ref:'#/components/schemas/suppliersInput'})(full));
  const id='/'+matches('post','/suppliers',await h.supplierWrite(a,'',full,k)).body.resultId;
  matches('post','/suppliers',await h.supplierWrite(a,'',minimal('Plain')));
  for(const owner of [a,b]) matches('get','/suppliers',await h.suppliers(owner));
  matches('post','/suppliers/search',await h.supplierPost(a,'/search',{mode:'phone',term:'9876543210'}));
  matches('get','/suppliers/receipt',await h.suppliers(a,'/receipt').set('Supplier-Receipt-Key',k));
  matches('post','/suppliers/duplicate-check',await h.supplierReview(a,'create',full,key()));
  matches('post','/suppliers/duplicate-check',await h.supplierReview(a,'create',minimal('New'),key()));
  matches('get','/suppliers/{id}',await h.suppliers(a,id));
  const patch={version:1,name:'Edited',address:null};
  assert(compile({$ref:'#/components/schemas/suppliersPatch'})(patch));
  matches('patch','/suppliers/{id}',await h.supplierWrite(a,id,patch));
  matches('post','/suppliers/{id}/archive',await h.supplierWrite(a,id+'/archive',{version:2}));
  matches('get','/suppliers/{id}',await h.suppliers(a,id));
  matches('get','/suppliers',await h.suppliers(a,'',{status:'archived'}));
  matches('post','/suppliers/{id}/restore',await h.supplierWrite(a,id+'/restore',{version:3}));
  matches('get','/suppliers/{id}/activity',await h.suppliers(a,id+'/activity',{limit:1}));
  for(const [status,method,route,request] of [[409,'post','/suppliers',h.supplierWrite(a,'',full)],[409,'patch','/suppliers/{id}',h.supplierWrite(a,id,{version:1,name:'Late'})],
    [422,'post','/suppliers',h.supplierWrite(a,'',{...minimal('X'),registrationType:'composition'})],[400,'post','/suppliers',h.supplierWrite(a,'',{...minimal('X'),creditDays:1})],
    [404,'get','/suppliers/{id}',h.suppliers(b,id)],[401,'get','/suppliers',h.suppliers(null)]]) assert.equal(matches(method,route,await request).status,status);
  const live=Object.entries(api.paths).filter(([p])=>p.startsWith('/suppliers') && !p.endsWith('/transactions')).flatMap(([,v])=>Object.values(v))
    .filter(o=>o['x-implementation-status']==='implemented').map(o=>o.operationId);
  assert.deepEqual([...done].sort(),live.sort());
  assert.equal(live.length,10);
});
