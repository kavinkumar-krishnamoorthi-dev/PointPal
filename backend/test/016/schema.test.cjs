const { test } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { schemas } = require('../../dist/database/schemas');
const { oid, rate, mutable } = require('./helpers.cjs');
const model = name => mongoose.models[name] ?? mongoose.model(name,schemas[name]);
const settings = () => ({tenantId:oid(),legalName:'Synthetic',currency:'INR',timezone:'Asia/Kolkata',invoiceSeries:'INV',creditSeries:'CN'});
test('single registration, optional fields absent and ordinary presets retained', async()=>{
  assert.equal(Object.keys(schemas).length,28);
  const doc = new (model('settings'))({...settings(),template:{templateId:'standard-a4',version:'1',paper:'A4'}});
  await doc.validate();
  assert.equal(doc.version,1);
  for(const key of ['payment','signatureId','invoiceFormat','constitution','firstFiscalUseAt']) assert(!Object.hasOwn(doc.toObject(),key));
  assert.equal(doc.invoiceSeries,'INV');
  assert.equal(doc.creditSeries,'CN');
  assert.equal(schemas.settings.path('payment').options.select,false);
  assert.equal(schemas.refreshSessions.path('settingsGrant').options.select,false);
  assert.equal(schemas.refreshSessions.indexes().filter(([,o])=>o.expireAfterSeconds===0).length,1);
});
test('decimal percentages and unsupported numeric values',async()=>{
  const Rate=model('taxRates'), base=rate(oid());
  assert.equal(new Rate(base).rate.toString(),'1.234567');
  for(const value of ['0','-1','100.1','1.2345678','Infinity','NaN']) await assert.rejects(new Rate({...base,rate:value}).validate());
});
test('envelope lengths and template allowlist',async()=>{
  const Settings=model('settings'),bank={schema:1,kid:'test',nonce:Buffer.alloc(12),tag:Buffer.alloc(16),ciphertext:Buffer.alloc(1)};
  await new Settings({...settings(),payment:{bank,showBank:false,showUpi:false}}).validate();
  await assert.rejects(new Settings({...settings(),payment:{bank:{...bank,nonce:Buffer.alloc(8)},showBank:false,showUpi:false}}).validate());
  await assert.rejects(new Settings({...settings(),template:{templateId:'thermal-58',version:'1',paper:'thermal'}}).validate());
  await assert.rejects(new Settings({...settings(),currency:'USD'}).validate());
});
test('business event fields are action specific',async()=>{
  const Audit=model('auditLogs');
  const row={...mutable(),actorId:oid(),tenantId:oid(),action:'settings.profile.update',targetType:'settings',targetId:oid(),
    occurredAt:new Date(),correlationId:'test',domain:'settings',settingsVersion:2,changedFields:['legalName']};
  delete row.version; delete row.updatedAt;
  await new Audit(row).validate();
  await assert.rejects(new Audit({...row,changedFields:['anything']}).validate());
  await assert.rejects(new Audit({...row,after:{version:2}}).validate());
});
