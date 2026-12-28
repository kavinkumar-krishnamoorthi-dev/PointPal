import { createHash } from 'node:crypto';
import { mongo } from 'mongoose';
import { average, quantityPlaces, scaled, valuePlaces } from '../../../modules/inventory/costing';
import { ensure } from '../../atlas/guards';
import { inventoryManifest, migrationId, operations } from './inventory-manifest';
import { inventoryValidators } from './inventory-validators';
import { productData } from './products';
import type { Checkpoint } from './run';
import { runSuccessor } from './successor';
import { Command, Evidence, Mode, parseAtlasSuccessor, successorGrants } from './target';

export const stock=['stockBalances','stockMovements','stockAdjustments'];
const atlasGrants=successorGrants(operations,['customers','products',...stock]);
export const targets009=(argv:string[])=>argv[0]==='--local-041'||(argv[0]==='--atlas-sandbox'&&argv[3]==='--to='+migrationId);
export function parse009(argv:string[],env:NodeJS.ProcessEnv):Command {
  if(argv[0]==='--atlas-sandbox') return parseAtlasSuccessor(argv,env,'008',migrationId,atlasGrants);
  const [scope,mode,base,target,confirm,recovery]=argv;
  ensure(env.NODE_ENV==='test' && scope==='--local-041' && base==='--from=008' && target==='--to='+migrationId
    && ['status','preflight','dry-run','verify','apply'].includes(mode),'local-009-only');
  if(mode==='apply') ensure(confirm==='--confirm=pointpal_test_016:'+migrationId && (argv.length===5 ||
    (argv.length===6 && /^--resume=[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(recovery))),'confirmation');
  else ensure(argv.length===4,'read-only-arguments');
  return {mode:mode as Mode,target:'local',resume:recovery?.slice(9)};
}

export type StockSource={holder:string;actorId:string;businessDate:string;kind:string;reason?:string;quantity:bigint;value?:bigint};
export type StockSources=Map<string,StockSource>;
export const holder=(r:mongo.Document)=>[r.tenantId,r.outletId,r.productId].join(':');
export const sourceKey=(type:string,id:unknown,lineId:string,productId:unknown)=>[type,id,lineId,productId].join(':');
export const stockQuantity=(v:unknown)=>scaled(String(v),quantityPlaces), stockValue=(v:unknown)=>scaled(String(v),valuePlaces);
// Validators see one row at a time. Rebuild every balance from its complete history here.
// A later migration also passes the entries that its own documents must have caused.
async function checkStock(db:mongo.Db,sources:StockSources) {
  const links=new Set<string>(),outlets=new Set<string>(),goods=new Map<string,boolean>();
  for await(const m of db.collection('memberships').find({},{projection:{tenantId:1,userId:1}})) links.add(m.tenantId+':'+m.userId);
  for await(const o of db.collection('outlets').find({},{projection:{tenantId:1}})) outlets.add(o.tenantId+':'+o._id);
  for await(const p of db.collection('products').find({type:'goods'},{projection:{tenantId:1,active:1}})) goods.set(p.tenantId+':'+p._id,p.active);
  const owned=(r:mongo.Document)=>outlets.has(r.tenantId+':'+r.outletId) && goods.has(r.tenantId+':'+r.productId);
  for await(const a of db.collection('stockAdjustments').find()) {
    ensure(owned(a) && links.has(a.tenantId+':'+a.actorId),'stock-reference');
    sources.set(sourceKey('stockAdjustment',a._id,'1',a.productId),{holder:holder(a),actorId:String(a.actorId),businessDate:a.businessDate,reason:a.reason,
      kind:a.kind==='opening'?'opening':'adjustment',quantity:a.kind==='decrease'?-stockQuantity(a.quantity):stockQuantity(a.quantity)});
  }
  const quantity=stockQuantity, value=stockValue;
  const held=new Map<string,{quantity:bigint;value:bigint;sequence:number;date:string}>();
  for await(const m of db.collection('stockMovements').find().sort({tenantId:1,outletId:1,productId:1,sequence:1})) {
    const key=holder(m), prior=held.get(key)??{quantity:0n,value:0n,sequence:0,date:''}, id=sourceKey(m.sourceType,m.sourceId,m.sourceLineId,m.productId), source=sources.get(id);
    ensure(source && sources.delete(id) && source.holder===key && source.actorId===String(m.actorId)
      && source.businessDate===m.businessDate && source.reason===m.reason && source.kind===m.kind
      && source.quantity===quantity(m.deltaQty) && (source.value===undefined || source.value===value(m.deltaValue)),'stock-source');
    const next={quantity:prior.quantity+quantity(m.deltaQty),value:prior.value+value(m.deltaValue),sequence:m.sequence,date:m.businessDate};
    ensure(m.sequence===prior.sequence+1 && m.businessDate>=prior.date && next.quantity===quantity(m.quantityAfter)
      && next.value===value(m.valueAfter),'stock-history');
    held.set(key,next);
  }
  ensure(!sources.size,'stock-source');
  for await(const b of db.collection('stockBalances').find()) {
    const h=held.get(holder(b));
    ensure(h && held.delete(holder(b)) && h.quantity===quantity(b.quantity) && h.value===value(b.value) && h.sequence===b.sequence
      && h.date===b.lastMovementDate && average(h)===value(b.averageCost),'stock-balance');
    ensure(!h.quantity || goods.get(b.tenantId+':'+b.productId),'stock-archived');
  }
  ensure(!held.size,'stock-balance');
  for(const [name,match,field] of [
    ['auditLogs',{domain:'inventory'},'targetId'],['idempotencyKeys',{operation:'inventory.v1'},'resultId'],
  ] as const) {
    const missing=await db.collection(name).aggregate([
      {$match:match},{$lookup:{from:'stockAdjustments',localField:field,foreignField:'_id',as:'target'}},
      {$unwind:{path:'$target',preserveNullAndEmptyArrays:true}},
      {$match:{$expr:{$or:[{$ne:['$tenantId','$target.tenantId']},{$ne:['$productId','$target.productId']}]}}},{$limit:1},{$project:{_id:1}},
    ]).hasNext();
    ensure(!missing,'stock-history-reference');
  }
}
// A later migration passes its own shared-collection rules.
export async function inventoryData(db:mongo.Db,done:boolean,validators=inventoryValidators,sources:StockSources=new Map()) {
  // No release has written stock before 009. Never guess the origin of an existing row.
  if(!done) {
    let rows=0;
    for(const name of stock) rows+=await db.collection(name).countDocuments();
    ensure(!rows,'stock-not-empty '+rows);
    ensure(!await db.collection('auditLogs').findOne({domain:'inventory'}) &&
      !await db.collection('idempotencyKeys').findOne({operation:/^inventory\./}),'premature-stock-writes');
  }
  const {counts,digest}=await productData(db,true,validators);
  const hash=createHash('sha256').update(digest);
  for await(const row of db.collection('products').find({},{raw:true}).sort({_id:1})) hash.update(row as unknown as Buffer);
  if(done) await checkStock(db,sources);
  return {counts,digest:hash.digest('hex')};
}

export async function runInventory(client:mongo.MongoClient,argv:string[],env:NodeJS.ProcessEnv,
  evidence?:Evidence,checkpoint?:Checkpoint) {
  return runSuccessor(client,parse009(argv,env),{manifest:inventoryManifest,indexes:102,validators:17,
    data:(db,{done})=>inventoryData(db,done)},evidence,checkpoint);
}
