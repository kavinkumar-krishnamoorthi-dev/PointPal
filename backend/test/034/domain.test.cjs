'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {command,derived,merged,sellerRules}=require('../../dist/modules/products/product.dto');
const {directory}=require('../../dist/modules/products/product-query.service');
const {decodeCursor,encodeCursor}=require('../../dist/common/record-security');
const customer=require('../../dist/modules/customers/customer-security');
const {ProductsController}=require('../../dist/modules/products/products.controller');
const {PROTECTED_POLICY,Permission}=require('../../dist/common/authorization-policy');
const {readConfig}=require('../../dist/config/config');
const {testEnv}=require('../config-fixture.cjs');
const {item,keys}=require('./helpers.cjs');
const create=v=>command('create',v).changes;
test('text, codes and exact decimals are canonical',()=>{
  const p=create(item('  tea   250 ',{name:' A  B ',category:' Hot  Drinks ',retailPrice:'180.500000',wholesalePrice:'0.0',lowStockThreshold:'10.000'}));
  assert.equal(p.sku,'tea 250');
  assert.deepEqual([p.retailPrice,p.wholesalePrice,p.lowStockThreshold],['180.5','0','10']);
  assert.deepEqual(derived(p),{nameKey:'a b',skuNormalized:'TEA 250',categoryKey:'hot drinks'});
  assert.equal(create(item('A',{retailPrice:'9999999999.999999'})).retailPrice,'9999999999.999999');
  assert.equal(create(item('A',{retailPrice:'0.000001'})).retailPrice,'0.000001');
  assert.equal(create(item('A',{name:'தேநீர்'})).name,'தேநீர்');
});
for(const [field,values] of Object.entries({
  sku:['',null,'-A','A-','A*B','é','A'.repeat(65),1],name:['',null,'a\nb','a'.repeat(201)],type:['combo',null],unit:['pcs',null,'service','hour'],
  retailPrice:[180,'-1','+1','1e3','01','1.','.5','1.1234567','10000000000','',null,{$gt:'0'}],wholesalePrice:[null,'abc'],
  lowStockThreshold:['1.0001','-1',5],barcode:['has space','-1',' '],hsnSac:['12345','9983','99','ABCD'],priceMode:['auto',null],
  taxCategoryId:['x',{},null],category:['','a'.repeat(101)],active:[true],tenantId:['forged'],quantity:['5'],mrp:['200'],version:[1],
})) test('reject invalid '+field,()=>{for(const value of values) assert.throws(()=>create(item('A',{[field]:value})),String(value));});
test('goods and services validate the merged product',()=>{
  const service=item('S',{type:'service',unit:'hour',hsnSac:'998311'});
  assert.equal(create(service).hsnSac,'998311');
  assert.throws(()=>create({...service,lowStockThreshold:'1'}));
  assert.throws(()=>create({...service,hsnSac:'0902'}));
  const goods=create(item('G',{lowStockThreshold:'5',hsnSac:'0902'}));
  assert.throws(()=>merged(goods,{type:'service'}));
  assert.equal(merged(goods,{type:'service',lowStockThreshold:null,hsnSac:null}).lowStockThreshold,undefined);
  for(const k of ['sku','retailPrice','unit']) assert.throws(()=>command('update',{version:1,[k]:null},'a'.repeat(24)));
  assert.throws(()=>command('update',{version:1},'a'.repeat(24)));
});
test('seller rules require a basis for GST and refuse only new tax values otherwise',()=>{
  const plain=create(item()),basis={...plain,priceMode:'inclusive'};
  assert.throws(()=>sellerRules('regular',plain,{}));
  sellerRules('regular',basis,{});
  sellerRules('unregistered',basis,{name:'Kept'});
  sellerRules('unregistered',plain,{priceMode:null,taxCategoryId:null});
  assert.throws(()=>sellerRules('unregistered',basis,{priceMode:'inclusive'}));
  assert.throws(()=>sellerRules('unregistered',plain,{taxCategoryId:'a'.repeat(24)}));
});
test('list queries are closed and cursors are bound to their module',()=>{
  for(const q of [{limit:'0'},{limit:1},{status:'all'},{mode:'name'},{term:'a'},{mode:'browse',term:'a'},{mode:'sku',term:'A',sort:'nameAsc'},
    {mode:'barcode',term:'a b'},{mode:'sku',term:'(.*)'},{type:['goods']},{taxStatus:'any'},{tenantId:'a'}]) assert.throws(()=>directory(q),JSON.stringify(q));
  assert.equal(directory({mode:'sku',term:'tea-'}).term,'TEA-');
  const k=Buffer.alloc(32,7),scope=['a'];
  assert.deepEqual(decodeCursor('products.cursor.v1',k,scope,encodeCursor('products.cursor.v1',k,scope,['x'])),['x']);
  assert.throws(()=>decodeCursor('products.cursor.v1',k,scope,customer.encodeCursor(k,scope,['x'])));
});
test('each endpoint requires its exact grants and product keys are independent',()=>{
  const r=Permission.ProductsRead,w=Permission.ProductsWrite;
  for(const [method,required] of Object.entries({list:[r],options:[r],detail:[r],activity:[r],review:[r,w],receipt:[r,w],
    create:[w],update:[w],archive:[w],restore:[w]}))
    assert.deepEqual(Reflect.getMetadata(PROTECTED_POLICY,ProductsController.prototype[method]),{scope:'business',required});
  const env=testEnv(),p=keys();
  assert.equal(readConfig(env).products,undefined);
  assert(readConfig({...env,...p}).products);
  for(const bad of [{PRODUCT_REVIEW_KEY:p.PRODUCT_REVIEW_KEY},{...p,PRODUCT_CURSOR_KEY:env.JWT_SIGNING_KEY},
    {...p,PRODUCT_CURSOR_KEY:p.PRODUCT_REVIEW_KEY}]) assert.throws(()=>readConfig({...env,...bad}));
});
