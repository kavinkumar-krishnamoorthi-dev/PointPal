const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomBytes,createDecipheriv}=require('node:crypto');
const {isDeepStrictEqual}=require('node:util');
const {mongo}=require('mongoose');
const {invoice,payment,replaceBank,replaceUpi,replaceInstructions,visibility,bank,upi,instructions,ring,secret}=require('./helpers.cjs');
const {parseChange}=require('../../dist/modules/settings/settings.dto');
const {invoiceView}=require('../../dist/modules/settings/invoice.service');
const {PaymentCrypto}=require('../../dist/modules/settings/payment-crypto.service');
const {paymentSummary}=require('../../dist/modules/settings/payment.service');
const {testEnv}=require('../config-fixture.cjs');
const {readConfig}=require('../../dist/config/config');
const parseInvoice=changes=>parseChange(invoice(1,changes)).changes;
const parsePay=changes=>parseChange(payment(1,changes)).changes;
const denied=e=>e.status===503&&e.code==='PAYMENT_UNAVAILABLE';
const context=()=>({tenant:randomBytes(12).toString('hex'),seller:randomBytes(12).toString('hex')});

test('invoice defaults and closed optional controls preserve mandatory fields',()=>{
  assert.deepEqual(invoiceView({}),{template:'standard-a4',showLogo:false,showSignature:false,
    amountInWords:false,showContact:false,terms:undefined,footer:undefined});
  for(const template of ['standard-a4','thermal-80'])assert.equal(parseInvoice({template}).template,template);
  for(const template of ['thermal-58','custom','a4','',null])assert.throws(()=>parseInvoice({template}));
  for(const k of ['showGstin','showTax','hideTotals','showSeller','paper','templateId','logoId','signatureId',
    'showBank','showUpi','address','storage','paymentDetails','signature','template.footer'])
    assert.throws(()=>parseInvoice({[k]:false}));
  for(const v of [1,'true',null])assert.throws(()=>parseInvoice({showLogo:v}));
  assert.throws(()=>parseChange({...invoice(1,{showContact:true}),outletVersion:1}));
  assert.equal(invoiceView({template:{terms:'Legacy'}}).terms,'Legacy');
  assert.throws(()=>invoiceView({terms:'First',template:{terms:'Second'}}));
});

test('plain text uses NFC code points, normalized newlines, length and line caps, explicit clears',()=>{
  assert.deepEqual(parseInvoice({terms:' Cafe\u0301\r\none\rtwo ',footer:null}),{terms:'Café\none\ntwo',footer:null});
  for(const [field,limit,lines] of [['terms',1500,20],['footer',240,3],['instructions',500,8]]){
    const run=value=>field==='instructions'?parsePay(replaceInstructions(value)):parseInvoice({[field]:value});
    run('🧾'.repeat(limit));
    run(Array(lines).fill('x').join('\n'));
    for(const v of ['🧾'.repeat(limit+1),Array(lines+1).fill('x').join('\n'),'  ','hi\t','\0','<script>',
      '{{value}}','$'+'{value}','javascript:alert(1)','https://example.invalid'])assert.throws(()=>run(v));
  }
  for(const value of [bank().accountNumber,bank().ifsc,upi(),'UPI: sensitive'])assert.throws(()=>parseInvoice({footer:value}));
});

test('bank identifiers stay strings with leading zeros and optional branch is replaced as a group',()=>{
  const b=bank();
  for(const n of [6,34]){
    const value={...b,accountNumber:'0'.repeat(n)};
    assert(parsePay(replaceBank(value)).bank.accountNumber===value.accountNumber);
  }
  delete b.branch;
  assert(!Object.hasOwn(parsePay(replaceBank(b)).bank,'branch'));
  for(const field of ['accountNumber','holder','bankName','ifsc']){
    const value={...b};delete value[field];
    assert.throws(()=>parsePay(replaceBank(value)));
  }
  for(const v of [1,'1'.repeat(5),'0'.repeat(35),'****1234','A'.repeat(9),'０'.repeat(9),null])
    assert.throws(()=>parsePay(replaceBank({...b,accountNumber:v})));
  for(const ifsc of ['TEST1ABCDEF','test0ABCDEF','TEST0ABCDE!','TEST0ABCDE'])
    assert.throws(()=>parsePay(replaceBank({...b,ifsc})));
  for(const field of ['holder','bankName','branch'])
    assert.throws(()=>parsePay(replaceBank({...b,[field]:'x'.repeat(121)})));
});

test('UPI preserves case and requires a single separator and alphanumerics on each side',()=>{
  for(const value of ['a@b','A_1.-@b-C.D','a'.repeat(126)+'@b'])assert(parsePay(replaceUpi(value)).upiId===value);
  for(const v of ['a@','@b','a@b@c','----@x','xx@.-','a@b_c','****@****','a'.repeat(127)+'@b',null])
    assert.throws(()=>parsePay(replaceUpi(v)));
});

test('one strict command, no null replacement or partial visibility and no scope or raw metadata',()=>{
  for(const action of ['removeBank','removeUpi','removeInstructions'])assert.deepEqual(parsePay({action}),{action});
  for(const edit of [{},null,{action:'replaceBank'},replaceBank(null),replaceInstructions(null),
    {...replaceUpi(),bank:bank()},{...replaceBank(),tenantId:'x'},{action:'removeUpi',upiId:''},
    {action:'visibility',showBank:false},visibility(1,false),{action:'unmask'},replaceBank({...bank(),confirm:'x'})])
    assert.throws(()=>parsePay(edit));
  assert.throws(()=>parseChange({...payment(1,replaceBank()),outletVersion:1}));
});

test('strict independent key configuration without implicit fallback',()=>{
  const env={...testEnv(),SETTINGS_RECEIPT_KEY:secret(),SETTINGS_CURSOR_KEY:secret()};
  const s=secret(),other=secret();
  const read=(id,entries)=>readConfig({...env,PAYMENT_ACTIVE_KID:id,PAYMENT_KEYRING:entries});
  assert.equal(read().paymentKeys,undefined);
  assert.equal(read('next','old='+s+',next='+other).paymentKeys.keys.size,2);
  for(const [id,entries] of [['x'],[undefined,'x='+s],['y','x='+s],['x','x='+s+',x='+other],
    ['x','x='+s+',y='+s],['x','x='+'0'.repeat(64)],['x','x='+s.slice(1)],['x','x='+s+','],
    ['x','a b='+s],['x','x= '+s],['x','x='+s+'='],['x','x='+'g'.repeat(64)]])
    assert.throws(()=>read(id,entries),/Invalid payment key configuration/);
  for(const k of ['JWT_SIGNING_KEY','OUTBOX_ENCRYPTION_KEY','SETTINGS_RECEIPT_KEY','SETTINGS_CURSOR_KEY'])
    assert.throws(()=>read('x','x='+env[k]),/Invalid payment key configuration/);
});

test('groups use randomized BSON envelopes with byte-length-prefixed authenticated context',()=>{
  const config={paymentKeys:ring()},crypto=new PaymentCrypto(config),ctx=context(),nonces=new Set();
  for(const [group,value] of [['bank',bank()],['upi',upi()],['instructions',instructions()]]){
    const sealed=crypto.seal(ctx,group,value);
    const next=crypto.seal(ctx,group,value);
    assert(!sealed.ciphertext.value().equals(next.ciphertext.value()));
    for(const entry of [sealed,next]){
      for(const name of ['nonce','ciphertext','tag'])assert(entry[name] instanceof mongo.Binary);
      assert.equal(entry.nonce.length(),12);
      assert.equal(entry.tag.length(),16);
      nonces.add(entry.nonce.value().toString('hex'));
      assert(isDeepStrictEqual(crypto.open(ctx,group,entry),value));
    }
    const decipher=createDecipheriv('aes-256-gcm',config.paymentKeys.keys.get(sealed.kid),sealed.nonce.value(),{authTagLength:16});
    const parts=['PointPalPayment','1',sealed.kid,ctx.tenant,ctx.seller,group];
    decipher.setAAD(Buffer.concat(parts.map(str=>{
      const encoded=Buffer.alloc(4+Buffer.byteLength(str));
      encoded.writeUInt32BE(encoded.length-4);encoded.write(str,4);return encoded;
    })));
    decipher.setAuthTag(sealed.tag.value());
    assert(isDeepStrictEqual(JSON.parse(Buffer.concat([decipher.update(sealed.ciphertext.value()),decipher.final()]).toString()),value));
  }
  assert.equal(nonces.size,6);
});

test('malformed envelopes, altered data and substituted context fail closed',()=>{
  const crypto=new PaymentCrypto({paymentKeys:ring()}),ctx=context(),e=crypto.seal(ctx,'upi',upi());
  for(const field of ['nonce','tag','ciphertext']){
    const data=Buffer.from(e[field].value());data[0]^=1;
    for(const v of [new mongo.Binary(data),Buffer.from(data),new mongo.Binary(Buffer.alloc(0)),new mongo.Binary(data,1)])
      assert.throws(()=>crypto.open(ctx,'upi',{...e,[field]:v}),denied);
  }
  for(const patch of [{kid:'missing'},{schema:2},{extra:true}])assert.throws(()=>crypto.open(ctx,'upi',{...e,...patch}),denied);
  for(const property of ['seller','tenant'])
    assert.throws(()=>crypto.open({...ctx,[property]:context()[property]},'upi',e),denied);
  for(const group of ['bank','instructions'])assert.throws(()=>crypto.open(ctx,group,e),denied);
});

test('old key reads historical groups and new writes select the new key',()=>{
  const a=secret(),b=secret(),ctx=context(),value=instructions();
  const config={paymentKeys:ring('old',[['old',a]])},crypto=new PaymentCrypto(config);
  const e=crypto.seal(ctx,'instructions',value);
  config.paymentKeys=ring('new',[['old',a],['new',b]]);
  assert(crypto.open(ctx,'instructions',e)===value);
  assert.equal(crypto.seal(ctx,'instructions',value).kid,'new');
  config.paymentKeys=ring('new',[['new',b]]);
  assert.throws(()=>crypto.open(ctx,'instructions',e),denied);
  config.paymentKeys=undefined;
  assert.throws(()=>crypto.seal(ctx,'instructions',value),denied);
});

test('masking never echoes short values or unconfigured methods',()=>{
  const flags={showBank:false,showUpi:false};
  assert.deepEqual(paymentSummary({},flags),{...flags,bankPresent:false,upiPresent:false,instructionsPresent:false});
  for(const n of [1,4])assert(!paymentSummary({bank:{accountNumber:'1'.repeat(n)}},flags).bankHint);
  const b=bank(),p=paymentSummary({bank:b,upi:'x@y',instructions:instructions()},flags);
  assert(p.bankHint==='****'+b.accountNumber.slice(-4)&&p.upiHint==='****@****');
  assert(!Object.hasOwn(p,'instructions'));
});

test('all eleven Settings operations and six command sections are represented',()=>{
  const spec=require('yaml').parse(require('node:fs').readFileSync(require('node:path').resolve(__dirname,'../../../docs/openapi.yaml'),'utf8'),
    {maxAliasCount:-1,strict:true,uniqueKeys:true});
  const ops=Object.entries(spec.paths).filter(([path])=>path.startsWith('/settings')).flatMap(([,methods])=>Object.values(methods));
  assert.equal(ops.length,11);
  assert(ops.every(op=>op['x-implementation-status']==='implemented'));
  assert.equal(spec.components.schemas.settingsPatch.oneOf.length,6);
  assert.equal(spec.components.schemas.PaymentChange.properties.changes.oneOf.length,7);
});

test('enabling marks checks only matching active tenant bindings before persisting any change',async()=>{
  const {InvoiceService}=require('../../dist/modules/settings/invoice.service');
  const calls=[],events=[];
  const scope={seller:{version:1}};
  const svc=new InvoiceService({revise:async()=>calls.push('write')},
    {append:async(s,action,fields)=>events.push(fields)},
    {current:async(s,kind)=>{assert.equal(s,scope);calls.push(kind);return kind==='logo'?{}:undefined;}});
  await assert.rejects(svc.apply(scope,invoice(1,{showLogo:true,showSignature:true})),e=>e.status===422);
  assert.deepEqual(calls,['logo','signature']);
  assert.equal(events.length,0);
  await svc.apply(scope,invoice(1,{showLogo:true}));
  assert.deepEqual(events,[['showLogo']]);
});
