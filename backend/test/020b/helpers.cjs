require('reflect-metadata');
const assert=require('node:assert/strict');
const {randomBytes,randomInt}=require('node:crypto');
const {setup,key,profile}=require('../017/helpers.cjs');
const {paymentKeys}=require('../../dist/config/payment-keys');
const {PaymentCrypto}=require('../../dist/modules/settings/payment-crypto.service');
const {ReceiptService}=require('../../dist/modules/settings/receipt.service');
const {SettingsAuditService}=require('../../dist/modules/settings/audit.service');
const {SettingsRepository}=require('../../dist/modules/settings/settings.repository');
const {AssetRepository}=require('../../dist/modules/settings/asset.repository');
const {AssetService}=require('../../dist/modules/settings/asset.service');
const secret=()=>randomBytes(32).toString('hex');
const ring=(active='current',entries=[[active,secret()]])=>paymentKeys({
  PAYMENT_ACTIVE_KID:active,PAYMENT_KEYRING:entries.map(([id,value])=>id+'='+value).join(',')
},[]);
const invoice=(version,changes)=>({section:'invoice',version,changes});
const payment=(version,changes)=>({section:'payment',version,changes});
const bank=()=>({holder:'Synthetic Holder '+key(),bankName:'Synthetic Bank '+key(),branch:'Test '+key(),
  accountNumber:'000'+Array.from({length:13},()=>randomInt(10)).join(''),ifsc:'TEST0'+randomBytes(3).toString('hex').toUpperCase()});
const upi=()=>key()+'@synthetic.invalid';
const instructions=()=>'Synthetic note '+key();
const replaceBank=(value=bank())=>({action:'replaceBank',bank:value});
const replaceUpi=(value=upi())=>({action:'replaceUpi',upiId:value});
const replaceInstructions=(value=instructions())=>({action:'replaceInstructions',instructions:value});
const visibility=(showBank,showUpi)=>({action:'visibility',showBank,showUpi});
const scope=a=>({tenantId:a.tenant._id});
const safe=(evidence,markers)=>{
  const data=JSON.stringify(evidence);
  for(const marker of markers)assert(!data.includes(marker),'Sensitive sentinel present');
};

async function harness(t,media=false){
  const h=await setup(t,true,media?require('../020a/fixtures.cjs').root():undefined);
  h.config.paymentKeys=ring();
  const view=async a=>(await h.get(a).expect(200)).body;
  const saved=a=>h.db.collection('settings').findOne(scope(a));
  const events=async(a,q)=>(await h.audit(a,q).expect(200)).body.items;
  const grant=async(a,v,p='payment')=>(await h.verify(a,v,p).expect(200)).body.grant;
  const send=(a,cmd,g,k=key())=>{
    const r=h.change(a,cmd,k);
    return g?r.set('Settings-Grant',g):r;
  };
  const pay=async(a,v,changes,k)=> (await send(a,payment(v,changes),await grant(a,v),k).expect(200)).body;
  const receipts=a=>h.db.collection('idempotencyKeys').find({...scope(a),operation:'settings.v1'}).toArray();
  const pending=a=>h.db.collection('refreshSessions').countDocuments({...scope(a),settingsGrant:{$exists:true}});
  return {...h,view,saved,events,grant,sendEdit:send,pay,receipts,pending,crypto:h.app.get(PaymentCrypto),
    repo:h.app.get(SettingsRepository),auditService:h.app.get(SettingsAuditService),receiptService:h.app.get(ReceiptService),
    assets:h.app.get(AssetRepository),media:h.app.get(AssetService)};
}
module.exports={harness,ring,secret,key,profile,invoice,payment,bank,upi,instructions,replaceBank,replaceUpi,
  replaceInstructions,visibility,scope,safe};
