const {test}=require('node:test');
const assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const {realpathSync,existsSync,readFileSync}=require('node:fs');
const {join,resolve}=require('node:path');
const {randomBytes,createHash}=require('node:crypto');
const {mongo}=require('mongoose');
const {fresh,invoke,businesses,rate,fingerprint,mutable,ledger}=require('./helpers.cjs');
const {checkedDatabase,localClient}=require('../../dist/database/migrations/incremental/target');

function docker(...args){
  try{return execFileSync('docker',args,{stdio:['ignore','pipe','pipe'],encoding:'utf8',timeout:60000}).trim();}
  catch{throw new Error('Isolated Docker rehearsal failed at '+args[0]+' '+(args[0]==='exec'?args[2]:''));}
}
test('H: restore a quiescent BSON archive into a new isolated namespace',async t=>{
  const project=process.env.POINTPAL_016_PROJECT;
  assert.match(project,/^pp016[a-f0-9]{8}$/);
  const container=project+'-mongo-1';
  const folder=realpathSync(process.env.POINTPAL_016_BACKUP);
  assert(!folder.toLowerCase().startsWith(realpathSync(resolve(__dirname,'../../..')).toLowerCase()));
  assert.match(docker('context','inspect','--format','{{.Endpoints.docker.Host}}'),/^(npipe:|unix:)/);
  assert.equal(docker('inspect','-f','{{.Id}}',container),docker('compose','-p',project,'-f','../docker-compose.yml','ps','-q','mongo'));
  assert.equal(docker('port',container,'27017/tcp'),'127.0.0.1:27017');
  const {db,client}=await fresh(t);
  const [gst,non]=await businesses(db);
  await invoke(client);
  await db.collection('taxRates').insertOne(rate(gst.tenantId));
  const amount='9007199254740993';
  await db.collection('invoices').insertOne({...mutable(),tenantId:gst.tenantId,outletId:gst.outletId,
    status:'draft',totals:{totalMinor:mongo.Long.fromString(amount)}});
  const source=db.databaseName, target='pointpal_test_016_'+randomBytes(6).toString('hex');
  const other=localClient(target);
  t.after(()=>other.close());
  const copy=await checkedDatabase(other,{target:'local',mode:'status'});
  assert.notEqual(source,target);
  assert.equal((await copy.listCollections().toArray()).length,0);
  const before=await fingerprint(db);
  const path=join(folder,source+'.archive');
  assert(!existsSync(path));
  docker('exec',container,'mongodump','--db='+source,'--archive=/tmp/'+source,'--quiet');
  docker('cp',container+':/tmp/'+source,path);
  docker('cp',path,container+':/tmp/'+target);
  const digest=createHash('sha256').update(readFileSync(path)).digest('hex');
  assert.equal(docker('exec',container,'sha256sum','/tmp/'+target).split(' ')[0],digest);
  docker('exec',container,'mongorestore','--archive=/tmp/'+target,'--nsFrom='+source+'.*','--nsTo='+target+'.*',
    '--stopOnError','--numParallelCollections=1','--quiet');
  assert.equal(await fingerprint(db),before);
  const state=await invoke(other,'verify');
  assert.equal(state.inventory.applied,6);
  assert.equal(await fingerprint(copy),before);
  for(const {tenantId,userId,outletId} of [gst,non]){
    assert(await copy.collection('memberships').findOne({tenantId,userId,role:'owner',status:'active'}));
    assert(await copy.collection('outlets').findOne({_id:outletId,tenantId}));
    assert(await copy.collection('users').findOne({_id:userId,status:'active',authVersion:1}));
    assert(await copy.collection('settings').findOne({tenantId,registrationType:tenantId===gst.tenantId?'regular':'unregistered'}));
  }
  const tax=await copy.collection('taxRates').findOne({});
  assert.equal(tax.rate._bsontype,'Decimal128');
  assert.equal(tax.rate.toString(),'1.234567');
  const draft=await copy.collection('invoices').findOne({},{promoteLongs:false});
  assert.equal(draft.totals.totalMinor._bsontype,'Long');
  assert.equal(draft.totals.totalMinor.toString(),amount);
  const counts={};
  for(const x of await copy.listCollections().toArray()){
    const count=await copy.collection(x.name).countDocuments();
    assert.equal(count,await db.collection(x.name).countDocuments());
    if(count)counts[x.name]=count;
  }
  assert.equal(counts[ledger],6);
  console.log('Verified archive',state.inventory,counts);
});
