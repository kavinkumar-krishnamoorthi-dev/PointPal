require('reflect-metadata');
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {Readable}=require('node:stream');
const {crc32}=require('node:zlib');
const {readFileSync}=require('node:fs');
const {resolve}=require('node:path');
const {Decoder}=require('../../dist/modules/attachments/decoder');
const {readImage}=require('../../dist/modules/attachments/upload');
const {png,jpeg,image}=require('./fixtures.cjs');
const decoder=new Decoder();
const decode=(bytes,kind='logo',mime='image/png')=>decoder.decode(kind,{bytes,mime});
const status=expected=>error=>error.status===expected;

function form(bytes,filename='test.png',mime='image/png',declared,field='file'){
  const start='--pointpal\r\nContent-Disposition: form-data; name="'+field+'"; filename="'+filename+'"\r\nContent-Type: '+mime+'\r\n\r\n';
  const req=Readable.from([Buffer.from(start),bytes,Buffer.from('\r\n--pointpal--\r\n')]);
  req.headers={'content-type':'multipart/form-data; boundary=pointpal','content-length':declared};
  return req;
}

test('multipart rejects misleading suffixes, path components, magic, MIME and control characters',async()=>{
  const bytes=await png();
  await assert.rejects(readImage(form(bytes,'test.png','image/png',undefined,'FILE'),'logo'),status(400));
  for(const name of ['../a.png','C:\\a.png','a/b.png','x\0.png','a%2fb.png'])
    await assert.rejects(readImage(form(bytes,name),'logo'),status(400));
  for(const name of ['bad.png.exe','a.exe.png','wrong.jpg','x.svg'])
    await assert.rejects(readImage(form(bytes,name),'logo'),status(415));
  await assert.rejects(readImage(form(bytes,'test.png','image/jpeg'),'logo'),status(415));
  for(const payload of ['GIF89a','<svg/>','RIFFwebp','MZ','%PDF'])
    await assert.rejects(readImage(form(Buffer.from(payload)),'logo'),status(415));
});

test('byte caps include actual chunked input and declared envelope size for both purposes',async()=>{
  for(const [purpose,limit] of [['logo',2097152],['signature',1048576]]){
    const bytes=Buffer.alloc(limit+1);
    (await png()).copy(bytes);
    for(const size of [limit-1,limit])assert.equal((await readImage(form(bytes.subarray(0,size)),purpose)).bytes.length,size);
    await assert.rejects(readImage(form(bytes),purpose),status(413));
    await assert.rejects(readImage(form(bytes.subarray(0,100),'test.png','image/png',limit+16385),purpose),status(413));
  }
});

test('controlled encoding is deterministic, strips metadata and rejects truncated, corrupt and trailing data',async()=>{
  const p=await png(),j=await jpeg();
  assert.deepEqual((await decode(p)).bytes,(await decode(p)).bytes);
  const bad=Buffer.from(p);
  bad[30]^=1;
  for(const bytes of [bad,p.subarray(0,-1),Buffer.concat([p,j])])await assert.rejects(decode(bytes),status(422));
  for(const bytes of [j.subarray(0,-2),Buffer.concat([j,j])])
    await assert.rejects(decode(bytes,'logo','image/jpeg'),status(422));
});

test('animation control and forged excessive IHDR dimensions are rejected before pixel decode',async()=>{
  const p=await png();
  const actl=Buffer.alloc(20);
  actl.writeUInt32BE(8);
  actl.write('acTL',4);
  actl.writeUInt32BE(2,8);
  actl.writeUInt32BE(crc32(actl.subarray(4,16)),16);
  await assert.rejects(decode(Buffer.concat([p.subarray(0,33),actl,p.subarray(33)])),status(422));
  p.writeUInt32BE(50000,16);
  p.writeUInt32BE(50000,20);
  p.writeUInt32BE(crc32(p.subarray(12,29)),29);
  await assert.rejects(decode(p),status(422));
});

test('approved pixel ceilings, each dimension and rotated signature bounds',async()=>{
  for(const [kind,w,h] of [['signature',1600,800],['logo',2048,2048]]){
    const exact=await decode(await image(w,h).png().toBuffer(),kind);
    assert.equal(exact.width*exact.height,w*h);
    for(const [width,height] of [[w+1,1],[1,h+1]])await assert.rejects(
      decode(await image(width,height).png().toBuffer(),kind),status(422));
  }
  const rotated=await image(900,300).withMetadata({orientation:6}).jpeg().toBuffer();
  await assert.rejects(decode(rotated,'signature','image/jpeg'),status(422));
});

test('one worker per host, forced deadline kills the process and releases the lease',async t=>{
  const p=await png();
  const started=decode(p);
  await assert.rejects(new Decoder().decode('logo',{bytes:p,mime:'image/png'}),status(429));
  await started;
  const timer=setTimeout;
  const mock=t.mock.method(global,'setTimeout',(fn,ms,...args)=>timer(fn,ms===5000?1:ms,...args));
  try{await assert.rejects(decode(p),status(503));}finally{mock.mock.restore();}
  assert.equal((await decode(p)).width,12);
});

test('asset API contract declares closed single file input and scope-bound routes',()=>{
  const spec=require('yaml').parse(readFileSync(resolve(__dirname,'../../../docs/openapi.yaml'),'utf8'),
    {maxAliasCount:-1,strict:true,uniqueKeys:true});
  const routes=spec.paths['/settings/assets/{purpose}'];
  for(const op of ['get','put','delete']){
    assert.equal(routes[op]['x-implementation-status'],'implemented');
    assert.deepEqual(routes[op].security,[{bearerAuth:[]}]);
    assert.deepEqual(routes[op].parameters[0].schema.enum,['logo','signature']);
    for(const key of ['Settings-Version','Idempotency-Key'])
      assert.equal(routes[op].parameters.some(p=>p.name===key&&p.required),op!=='get');
  }
  const input=spec.components.schemas.SettingsImage;
  assert.equal(input.additionalProperties,false);
  assert.deepEqual(input.required,['file']);
});
