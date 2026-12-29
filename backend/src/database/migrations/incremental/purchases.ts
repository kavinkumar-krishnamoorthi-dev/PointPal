import { createHash } from 'node:crypto';
import { mongo } from 'mongoose';
import { valueText } from '../../../modules/inventory/costing';
import { fiscalYear, minor, numberKey } from '../../../modules/purchases/purchase.dto';
import { ensure } from '../../atlas/guards';
import { canonicalSupplier } from '../../supplier-schema';
import { holder, inventoryData, sourceKey, stock, stockQuantity, StockSources, stockValue } from './inventory';
import { inventoryValidators } from './inventory-validators';
import { migrationId, operations, purchaseManifest } from './purchase-manifest';
import { purchaseValidators } from './purchase-validators';
import type { Checkpoint } from './run';
import { runSuccessor } from './successor';
import { Command, Evidence, Mode, parseAtlasSuccessor, successorGrants } from './target';

const documents=['purchases','supplierPayments','purchaseReturns','documentBalances'];
const rules={...inventoryValidators,...purchaseValidators};
const atlasGrants=successorGrants(operations,['customers','products',...stock,'suppliers',...documents]);
export const targets010=(argv:string[])=>argv[0]==='--local-047'||(argv[0]==='--atlas-sandbox'&&argv[3]==='--to='+migrationId);
export function parse010(argv:string[],env:NodeJS.ProcessEnv):Command {
  if(argv[0]==='--atlas-sandbox') return parseAtlasSuccessor(argv,env,'009',migrationId,atlasGrants);
  const [scope,mode,base,target,confirm,recovery]=argv;
  ensure(env.NODE_ENV==='test' && scope==='--local-047' && base==='--from=009' && target==='--to='+migrationId
    && ['status','preflight','dry-run','verify','apply'].includes(mode),'local-010-only');
  if(mode==='apply') ensure(confirm==='--confirm=pointpal_test_016:'+migrationId && (argv.length===5 ||
    (argv.length===6 && /^--resume=[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(recovery))),'confirmation');
  else ensure(argv.length===4,'read-only-arguments');
  return {mode:mode as Mode,target:'local',resume:recovery?.slice(9)};
}

async function checkSuppliers(db:mongo.Db) {
  const links=new Set<string>();
  for await(const m of db.collection('memberships').find({},{projection:{tenantId:1,userId:1}})) links.add(m.tenantId+':'+m.userId);
  for await(const row of db.collection('suppliers').find()) {
    ensure(['createdBy','updatedBy','archivedBy'].every(k=>!row[k] || links.has(row.tenantId+':'+row[k])),'supplier-reference');
    ensure(!row.archivedAt || (row.createdAt<=row.archivedAt && row.archivedAt<=row.updatedAt),'supplier-lifecycle');
    const keys=canonicalSupplier(row);
    ensure((['nameKey','phoneKey','emailKey'] as const).every(k=>row[k]===keys[k]),'supplier-key');
  }
  for(const [name,match,field] of [
    ['auditLogs',{domain:'suppliers'},'targetId'],['idempotencyKeys',{operation:'suppliers.v1'},'resultId'],
  ] as const) {
    const missing=await db.collection(name).aggregate([
      {$match:match},{$lookup:{from:'suppliers',localField:field,foreignField:'_id',as:'target'}},
      {$unwind:{path:'$target',preserveNullAndEmptyArrays:true}},
      {$match:{$expr:{$ne:['$tenantId','$target.tenantId']}}},{$limit:1},{$project:{_id:1}},
    ]).hasNext();
    ensure(!missing,'supplier-history-reference');
  }
}
// Every goods line of a posted bill adds one entry. A cancellation removes each product once.
async function purchaseSources(db:mongo.Db) {
  const sources:StockSources=new Map();
  for await(const bill of db.collection('purchases').find({status:{$ne:'draft'}},{projection:{tenantId:1,outletId:1,receivedDate:1,postedBy:1,
    cancellation:1,lines:1}})) {
    const {tenantId,outletId,cancellation}=bill, removed=new Map<string,bigint>();
    for(const line of bill.lines) {
      if(line.type!=='goods') continue;
      const {productId,lineId}=line, quantity=stockQuantity(line.quantity);
      sources.set(sourceKey('purchase',bill._id,lineId,productId),{holder:holder({tenantId,outletId,productId}),actorId:String(bill.postedBy),
        businessDate:bill.receivedDate,kind:'purchase',quantity,value:stockValue(line.inventoryValue)});
      removed.set(String(productId),(removed.get(String(productId))??0n)+quantity);
    }
    if(cancellation) for(const [productId,quantity] of removed) sources.set(sourceKey('purchaseCancellation',bill._id,'1',productId),{
      holder:holder({tenantId,outletId,productId}),actorId:String(cancellation.actorId),businessDate:cancellation.date,
      kind:'purchaseCancellation',quantity:-quantity});
  }
  return sources;
}

// The database cannot compare rows. Prove that every bill agrees with its payments, balance, stock and history.
async function checkPurchases(db:mongo.Db) {
  const ids=async(name:string,field:string)=>{
    const known=new Set<string>();
    for await(const r of db.collection(name).find({},{projection:{tenantId:1,[field]:1}})) known.add(r.tenantId+':'+r[field]);
    return known;
  };
  const people=await ids('memberships','userId'), outlets=await ids('outlets','_id'), suppliers=await ids('suppliers','_id'), products=await ids('products','_id');
  type Bill={place:string;supplierId:string;total?:bigint;date:string;dueDate?:string;last:string;cancelled:boolean;settled:bigint;events:number;balanced:boolean};
  const bills=new Map<string,Bill>();
  const place=(r:mongo.Document)=>r.tenantId+':'+r.outletId;
  for await(const b of db.collection('purchases').find()) {
    const own=(id:unknown)=>b.tenantId+':'+id;
    ensure(outlets.has(place(b)) && suppliers.has(own(b.supplierId)) && b.lines.every((l:mongo.Document)=>products.has(own(l.productId)))
      && [b.createdBy,b.postedBy,b.cancellation?.actorId].every(id=>!id || people.has(own(id))),'purchase-reference');
    ensure(b.billNumberNormalized===numberKey(b.supplierBillNumber) && b.fiscalYear===fiscalYear(b.businessDate),'purchase-key');
    bills.set(String(b._id),{place:place(b),supplierId:String(b.supplierId),total:b.totals && minor(b.totals.totalMinor),date:b.businessDate,dueDate:b.dueDate,
      last:b.cancellation?.date??b.businessDate,cancelled:b.status==='cancelled',settled:0n,events:b.cancellation?2:1,balanced:false});
    if(!b.cancellation) continue;
    let difference=0n;
    for(const l of b.lines) if(l.inventoryValue!==undefined) difference+=stockValue(l.inventoryValue);
    for await(const m of db.collection('stockMovements').find({tenantId:b.tenantId,sourceType:'purchaseCancellation',sourceId:b._id})) difference+=stockValue(m.deltaValue);
    ensure(valueText(difference)===String(b.cancellation.valuationDifference),'purchase-cancellation');
  }
  const payments=new Map<string,mongo.Document>(), reversed=new Set<string>();
  for await(const p of db.collection('supplierPayments').find()) payments.set(String(p._id),p);
  for(const p of payments.values()) {
    const bill=bills.get(String(p.purchaseId));
    ensure(bill && bill.total!==undefined && bill.place===place(p) && bill.supplierId===String(p.supplierId) && people.has(p.tenantId+':'+p.actorId)
      && p.businessDate>=bill.date,'payment-reference');
    if(p.kind==='reversal') {
      const first=payments.get(String(p.reversesId));
      ensure(first && first.kind==='payment' && String(first.purchaseId)===String(p.purchaseId) && first.amountMinor===p.amountMinor
        && first.method===p.method && p.businessDate>=first.businessDate && !reversed.has(String(first._id)),'payment-reversal');
      reversed.add(String(first._id));
    }
    bill.settled+=p.kind==='payment'?minor(p.amountMinor):-minor(p.amountMinor);
    bill.events++;
    if(p.businessDate>bill.last) bill.last=p.businessDate;
  }
  for await(const o of db.collection('documentBalances').find()) {
    const bill=bills.get(String(o.sourceId));
    ensure(bill && !bill.balanced && bill.total===minor(o.originalMinor) && bill.place===place(o) && bill.supplierId===String(o.partyId)
      && bill.date===o.documentDate && bill.dueDate===o.dueDate && minor(o.adjustedMinor)===(bill.cancelled?bill.total:0n)
      && minor(o.settledMinor)===bill.settled && bill.last===o.lastEventDate && bill.events===o.version,'purchase-balance');
    bill.balanced=true;
  }
  ensure([...bills.values()].every(b=>b.balanced===(b.total!==undefined)),'purchase-balance');
  // A discarded draft leaves only its history.
  const discarded=new Set<string>();
  for await(const e of db.collection('auditLogs').find({domain:'purchases',action:'purchase.discard'},{projection:{tenantId:1,targetId:1}}))
    discarded.add(e.tenantId+':'+e.targetId);
  for(const [name,match,field,event] of [['auditLogs',{domain:'purchases'},'targetId','paymentId'],
    ['idempotencyKeys',{operation:'purchases.v1'},'purchaseId','resultId']] as const) {
    for await(const row of db.collection(name).find(match)) {
      const id=String(row[field]), bill=bills.get(id), key=row.tenantId+':'+id;
      ensure(bill?bill.place.startsWith(row.tenantId+':') && !discarded.has(key):discarded.has(key),'purchase-history-reference');
      const payment=row[event];
      if(payment && String(payment)!==id) ensure(String(payments.get(String(payment))?.purchaseId)===id,'purchase-history-reference');
    }
  }
  ensure(!await db.collection('purchaseReturns').findOne(),'purchase-return-unsupported');
}
async function data(db:mongo.Db,done:boolean) {
  // No release has written these collections before 010. Never guess the origin of an existing row.
  if(!done) {
    let rows=0;
    for(const name of ['suppliers',...documents]) rows+=await db.collection(name).countDocuments();
    ensure(!rows,'purchases-not-empty '+rows);
    ensure(!await db.collection('auditLogs').findOne({domain:{$in:['suppliers','purchases']}}) &&
      !await db.collection('idempotencyKeys').findOne({operation:/^(?:suppliers|purchases)\./}),'premature-purchase-writes');
  }
  const {counts,digest}=await inventoryData(db,true,rules,done?await purchaseSources(db):undefined);
  const hash=createHash('sha256').update(digest);
  for(const name of stock)
    for await(const row of db.collection(name).find({},{raw:true}).sort({_id:1})) hash.update(row as unknown as Buffer);
  if(done) {
    await checkSuppliers(db);
    await checkPurchases(db);
  }
  return {counts,digest:hash.digest('hex')};
}
export async function runPurchases(client:mongo.MongoClient,argv:string[],env:NodeJS.ProcessEnv,
  evidence?:Evidence,checkpoint?:Checkpoint) {
  return runSuccessor(client,parse010(argv,env),{manifest:purchaseManifest,indexes:115,validators:21,
    data:(db,{done})=>data(db,done)},evidence,checkpoint);
}
