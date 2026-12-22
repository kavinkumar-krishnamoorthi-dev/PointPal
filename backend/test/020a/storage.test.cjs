require('reflect-metadata');
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {dirname,join}=require('node:path');
const fs=require('node:fs/promises');
const {randomBytes}=require('node:crypto');
const {root,png}=require('./fixtures.cjs');
const {LocalPrivateStore,newObjectKey,sha256}=require('../../dist/modules/attachments/private-store');
const tenant=()=>randomBytes(12).toString('hex');
const closed=error=>error.code==='STORAGE_UNAVAILABLE'&&!JSON.stringify(error).includes(root());
async function store(mediaRoot){
  const adapter=new LocalPrivateStore({mediaRoot});
  await adapter.onModuleInit();
  return adapter;
}
async function fixture(){
  const s=await store(root()),id=tenant(),bytes=await png();
  const ref={objectKey:newObjectKey(id,'logo'),purpose:'logo',checksum:sha256(bytes),sizeBytes:bytes.length};
  return {s,id,bytes,ref};
}

test('private store has no source, relative, missing, or unconfigured fallback',async()=>{
  for(const dir of [undefined,'.',process.cwd(),join(root(),tenant())]){
    const s=await store(dir);
    await assert.rejects(s.ready(),closed);
  }
});

test('immutable create, exact reads and missing, corrupt, cross-purpose and cross-tenant refusal',async()=>{
  const {s,id,bytes,ref}=await fixture();
  await assert.rejects(s.read(id,ref),closed);
  await s.put(id,ref,bytes);
  await assert.rejects(s.put(id,ref,bytes),closed);
  assert.deepEqual(await s.read(id,ref),bytes);
  await assert.rejects(s.read(tenant(),ref),closed);
  for(const change of [{purpose:'signature'},{checksum:'0'.repeat(64)},{sizeBytes:bytes.length-1},
    {objectKey:'../'+ref.objectKey},{objectKey:join(root(),ref.objectKey)}]){
    await assert.rejects(s.read(id,{...ref,...change}),closed);
  }
});

test('reparse point or symbolic root is refused and hard links cannot alias approved files',async()=>{
  const {s,id,ref,bytes}=await fixture();
  // Test the redirect outside the flat object store. Its directory ACL
  // deliberately grants no rights to newly created subdirectories.
  const scratch=await fs.mkdtemp(join(dirname(root()),'pp020a-links-'));
  const alias=join(scratch,'alias'),target=join(scratch,'target');
  await fs.mkdir(target,{mode:0o700});
  await fs.symlink(target,alias,process.platform==='win32'?'junction':'dir');
  const redirected=await store(alias);
  await assert.rejects(redirected.ready(),closed);
  await s.put(id,ref,bytes);
  const linked={...ref,objectKey:newObjectKey(id,'logo')};
  await fs.link(join(root(),ref.objectKey),join(root(),linked.objectKey));
  await assert.rejects(s.read(id,linked),closed);
  await assert.rejects(s.read(id,ref),closed);
});
