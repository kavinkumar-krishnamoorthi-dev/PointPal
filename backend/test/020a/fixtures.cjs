const assert=require('node:assert/strict');
const sharp=require('sharp');
const {basename}=require('node:path');
const {setup,base,key}=require('../017/helpers.cjs');
const {PrivateStore}=require('../../dist/modules/attachments/private-store');
const {Decoder}=require('../../dist/modules/attachments/decoder');
const {AssetRepository}=require('../../dist/modules/settings/asset.repository');
const {SettingsRepository}=require('../../dist/modules/settings/settings.repository');
const {ReceiptService}=require('../../dist/modules/settings/receipt.service');
const image=(width=12,height=7,background='#db412280')=>sharp({create:{width,height,channels:4,background}});
const png=()=>image().withExif({IFD0:{Artist:'synthetic marker'}}).png().toBuffer();
const jpeg=()=>image(7,9).withMetadata({orientation:6}).jpeg().toBuffer();
const scope=a=>({tenantId:a.tenant._id});
function root(){
  assert.equal(process.env.POINTPAL_020A_ISOLATED,'1');
  const dir=process.env.POINTPAL_020A_TEST_ROOT;
  assert.match(basename(dir),/^pp020a[a-f0-9]{8}$/);
  return dir;
}
async function harness(t,configured=true){
  const h=await setup(t,true,configured?root():undefined);
  const request=(a,method,kind,g)=>{
    const r=h.send(a,method,base+'/assets/'+kind);
    if(g)r.set('Settings-Grant',g);
    return r;
  };
  const write=(a,method,v,{kind='logo',k=key(),g}={})=>request(a,method,kind,g)
    .set('Settings-Version',String(v)).set('Idempotency-Key',k);
  const put=(a,v,data,options={})=>write(a,'put',v,options).attach('file',data,
    {filename:options.name??'sample.png',contentType:options.mime??'image/png'});
  const get=(a,kind='logo',g)=>request(a,'get',kind,g);
  const del=(a,v,options)=>write(a,'delete',v,options);
  const grant=async(a,v,purpose)=>(await h.verify(a,v,purpose).expect(200)).body.grant;
  const view=async a=>(await h.get(a).expect(200)).body;
  const saved=a=>h.db.collection('settings').findOne(scope(a));
  const versions=a=>h.db.collection('attachments').find(scope(a)).sort({createdAt:1}).toArray();
  const events=async a=>(await h.audit(a).expect(200)).body.items;
  return {...h,put,write,getImage:get,del,grant,view,saved,versions,events,
    store:h.app.get(PrivateStore),decoder:h.app.get(Decoder),repo:h.app.get(SettingsRepository),
    assets:h.app.get(AssetRepository),receipts:h.app.get(ReceiptService)};
}
module.exports={harness,scope,key,image,png,jpeg,root};
