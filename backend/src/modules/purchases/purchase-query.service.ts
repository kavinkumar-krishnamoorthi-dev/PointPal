import { Injectable, NotFoundException } from '@nestjs/common';
import { mongo, Types } from 'mongoose';
import { Permission } from '../../common/authorization-policy';
import { closed, oid, pageSize, prefixEnd, text, valid } from '../../common/record-input';
import { decodeCursor, encodeCursor } from '../../common/record-security';
import { quantityText, scaled, valuePlaces, valueText } from '../inventory/costing';
import { describeStock, DocumentStock, planRemoval } from '../inventory/document-stock.service';
import { businessDate } from '../inventory/inventory.dto';
import { indiaDay } from '../settings/tax-rate.service';
import { SupplierAccounts } from '../suppliers/supplier-accounts.service';
import { LineAmounts, Totals } from './purchase-calculation';
import { goodsOf } from './purchase-command.service';
import { PurchaseEvaluation } from './purchase-evaluation.service';
import { minor, numberKey, views } from './purchase.dto';
import { Actor, enteredOf, identity, OwedRow, PurchaseRepository, Row, Scope } from './purchase.repository';

const purpose='purchases.cursor.v1', read=[Permission.PurchasesRead], review=[Permission.PurchasesRead,Permission.PurchasesPost];
const moneyText=(value:unknown)=>String(minor(value));
const optional=<T>(value:T|undefined,write:(value:T)=>object)=>value===undefined?{}:write(value);

function period(raw:Record<string,unknown>) {
  const from=raw.from===undefined?undefined:businessDate(raw.from,'from'), to=raw.to===undefined?undefined:businessDate(raw.to,'to');
  valid(!from || !to || from<=to);
  return {from,to};
}
const between=({from,to}:ReturnType<typeof period>)=>({...(from?{$gte:from}:{}),...(to?{$lte:to}:{})});
// Newest first by date and then ID. The inclusive date keeps the index scan next to the cursor.
function newest(dateField:string,idField:string,range:mongo.Document,after?:{date:string;id?:Types.ObjectId;inclusive?:boolean}):mongo.Document {
  if(!after) return Object.keys(range).length?{[dateField]:range}:{};
  const {date,id,inclusive}=after, limit=range.$lte && range.$lte<date?range.$lte:date;
  if(!id) {
    const cap=inclusive?{$lte:limit}:{...(range.$lte?{$lte:range.$lte}:{}),$lt:date};
    return {[dateField]:{...(range.$gte?{$gte:range.$gte}:{}),...cap}};
  }
  return {[dateField]:{...(range.$gte?{$gte:range.$gte}:{}),$lte:limit},
    $or:[{[dateField]:{$lt:date}},{[dateField]:date,[idField]:{$lt:id}}]};
}

export function billDirectory(raw:unknown) {
  closed(raw,['view','supplierId','billNumber','from','to','limit','cursor']);
  const {view='all',supplierId,billNumber}=raw;
  valid(views.includes(view as typeof views[number]));
  return {view:view as typeof views[number],supplierId:supplierId===undefined?undefined:oid(supplierId),
    number:billNumber===undefined?undefined:numberKey(text(billNumber,50,'billNumber')),...period(raw),limit:pageSize(raw.limit,true)};
}
type Place=Pick<Scope,'db'|'session'|'tenantId'|'outletId'>;
export type Directory=ReturnType<typeof billDirectory>;
export type Found={_id:Types.ObjectId;date:string;number?:string};
// Choose the one index that already returns the wanted order. Other filters are tested while reading it.
export async function billPage({db,session,tenantId,outletId}:Place,d:Directory,anchor?:string[],today=indiaDay()):Promise<Found[]> {
  const place={tenantId,outletId}, range=between(d), unpaid=d.view==='owed'||d.view==='overdue';
  const supplier=d.supplierId?new Types.ObjectId(d.supplierId):undefined, last=anchor && new Types.ObjectId(anchor[0]);
  const owing={open:true,...(d.view==='overdue'?{dueDate:{$lt:today}}:{})};
  const purchases=db.collection<Row>('purchases');
  if(d.number!==undefined) {
    const end=prefixEnd(d.number), from=anchor?anchor[1]:d.number;
    const filter:mongo.Document={...place,billNumberNormalized:{$gte:from,...(end?{$lt:end}:{})},...(supplier?{supplierId:supplier}:{}),
      ...(Object.keys(range).length?{businessDate:range}:{}),...(unpaid?{status:'posted'}:d.view==='all'?{}:{status:d.view}),
      ...(last?{$or:[{billNumberNormalized:{$gt:from}},{billNumberNormalized:from,_id:{$gt:last}}]}:{})};
    return purchases.aggregate<Found>([{$match:filter},{$sort:{billNumberNormalized:1,_id:1}},
      ...(unpaid?[{$lookup:{from:'documentBalances',let:{id:'$_id'},as:'owed',pipeline:[
        {$match:{tenantId,sourceType:'purchase',$expr:{$eq:['$sourceId','$$id']}}},{$match:owing},{$project:{_id:1}}]}},{$match:{'owed.0':{$exists:true}}}]:[]),
      {$limit:d.limit+1},{$project:{date:'$businessDate',number:'$billNumberNormalized'}}],{session,hint:'pu010_number'}).toArray();
  }
  const after=anchor && last?{date:anchor[1],id:last}:undefined;
  if(unpaid) {
    const rows=await db.collection('documentBalances').find({...place,sourceType:'purchase',...owing,...(supplier?{partyId:supplier}:{}),
      ...newest('documentDate','sourceId',range,after)},{session,hint:'pu010_open',projection:{sourceId:1,documentDate:1}})
      .sort({documentDate:-1,sourceId:-1}).limit(d.limit+1).toArray();
    return rows.map(r=>({_id:r.sourceId,date:r.documentDate}));
  }
  const rows=await purchases.find({...place,...(supplier?{supplierId:supplier}:{}),...(d.view==='all'?{}:{status:d.view}),
    ...newest('businessDate','_id',range,after)} as mongo.Filter<Row>,{session,projection:{businessDate:1},
    hint:supplier?'pu010_supplier':d.view==='all'?'pu010_browse':'pu010_status'}).sort({businessDate:-1,_id:-1}).limit(d.limit+1).toArray();
  return rows.map(r=>({_id:r._id,date:r.businessDate}));
}

const ranks=['bill','payment','cancellation'] as const;
export type Event={source:number;id:Types.ObjectId;date:string;row:mongo.Document};
// Three ordered reads merged into one list. A cancellation follows the payments of the same day.
export async function supplierEvents({db,session,tenantId,outletId}:Place,supplierId:Types.ObjectId,range:mongo.Document,limit:number,anchor?:string[]) {
  const place={tenantId,outletId,supplierId}, rank=anchor && Number(anchor[1]);
  const after=(source:number)=>anchor && {date:anchor[0],...(source===rank?{id:new Types.ObjectId(anchor[2])}:{inclusive:source<rank!})};
  const bills=(source:number,field:string,hint:string,match:mongo.Document,dates=range)=>db.collection('purchases').find({...place,...match,
    ...newest(field,'_id',dates,after(source))},{session,hint,projection:{supplierBillNumber:1,businessDate:1,'cancellation.date':1,'totals.totalMinor':1}})
    .sort({[field]:-1,_id:-1}).limit(limit+1).toArray();
  const added=await bills(0,'businessDate','pu010_supplier',{status:{$in:['posted','cancelled']}});
  const paid=await db.collection('supplierPayments').find({...place,...newest('businessDate','_id',range,after(1))},{session,hint:'pu010_supplier'})
    .sort({businessDate:-1,_id:-1}).limit(limit+1).toArray();
  // A lower bound keeps bills without a cancellation out of the index scan.
  const removed=await bills(2,'cancellation.date','pu010_cancelled',{status:'cancelled'},{$gte:'2000-01-01',...range});
  const events:Event[]=[...added.map(row=>({source:0,id:row._id,date:row.businessDate as string,row})),
    ...paid.map(row=>({source:1,id:row._id,date:row.businessDate as string,row})),
    ...removed.map(row=>({source:2,id:row._id,date:row.cancellation.date as string,row}))];
  return events.sort((a,b)=>a.date!==b.date?(a.date<b.date?1:-1):b.source-a.source||(String(a.id)<String(b.id)?1:-1)).slice(0,limit+1);
}

const totalsView=(t:Totals)=>({grossMinor:String(t.gross),discountMinor:String(t.discount),taxableMinor:String(t.taxable),cgstMinor:String(t.cgst),
  sgstMinor:String(t.sgst),utgstMinor:String(t.utgst),igstMinor:String(t.igst),roundOffMinor:Number(t.roundOff),totalMinor:String(t.total)});
const amountsView=(a:LineAmounts)=>({grossMinor:String(a.gross),allocatedDiscountMinor:String(a.allocated),taxableMinor:String(a.taxable),
  totalMinor:String(a.total),...optional(a.stockValue,v=>({stockValueMinor:String(v)}))});
function storedAmounts(l:mongo.Document):LineAmounts {
  const t=l.tax;
  return {gross:minor(l.grossMinor),allocated:minor(l.allocatedDiscountMinor),taxable:minor(l.taxableMinor),total:minor(l.totalMinor),
    tax:{treatment:t.treatment,rate:String(t.rate),cgst:minor(t.cgstMinor),sgst:minor(t.sgstMinor),utgst:minor(t.utgstMinor),igst:minor(t.igstMinor),
      recoverable:minor(t.recoverableMinor)},
    ...(l.inventoryValue===undefined?{}:{stockValue:scaled(String(l.inventoryValue),valuePlaces)/10_000n})};
}
function storedTotals(t:mongo.Document):Totals {
  return {gross:minor(t.grossMinor),discount:minor(t.discountMinor),taxable:minor(t.taxableMinor),cgst:minor(t.cgstMinor),sgst:minor(t.sgstMinor),
    utgst:minor(t.utgstMinor),igst:minor(t.igstMinor),roundOff:minor(t.roundingMinor),total:minor(t.totalMinor)};
}
function lineView(line:ReturnType<typeof enteredOf>['lines'][number],product:mongo.Document,a:LineAmounts|undefined,notCharged:boolean) {
  const {lineId,productId,quantity,unitPrice,discountMinor,gst:entered}=line, {sku,name,type,unit,hsnSac}=product;
  const treatment=a?.tax.treatment ?? entered?.treatment ?? (notCharged?'notCharged':undefined);
  const gst=treatment && {treatment,...(treatment==='taxable'?{rate:entered?.rate,claimable:entered?.claimable}:{}),
    ...(a?{cgstMinor:String(a.tax.cgst),sgstMinor:String(a.tax.sgst),utgstMinor:String(a.tax.utgst),igstMinor:String(a.tax.igst)}:{})};
  return {lineId,productId,sku,name,type,unit,hsnSac,quantity,unitPrice,...optional(discountMinor,v=>({discountMinor:String(v)})),
    ...(a?amountsView(a):{}),gst};
}
function owedView(status:Row['status'],b:OwedRow,today=indiaDay()) {
  const state=status==='cancelled'?'cancelled' as const:!b.open?'paid' as const:b.settledMinor?'partial' as const:'unpaid' as const;
  return {outstandingMinor:moneyText(b.outstandingMinor),state,overdue:b.open && b.dueDate!==undefined && b.dueDate<today};
}

@Injectable()
export class PurchaseQueryService {
  constructor(private readonly repo:PurchaseRepository,private readonly evaluation:PurchaseEvaluation,
    private readonly suppliers:SupplierAccounts,private readonly stock:DocumentStock) {}

  list(actor:Actor,raw:unknown) {
    const d=billDirectory(raw), cursor=(raw as Record<string,unknown>).cursor;
    return this.repo.run(actor,read,false,async s=>{
      const ctx=[...identity(s),'bills',d], found=await billPage(s,d,decodeCursor(purpose,s.keys.cursor,ctx,cursor));
      const page=found.slice(0,d.limit), last=page.at(-1), ids=page.map(r=>r._id);
      const rows=new Map((ids.length?await s.db.collection<Row>('purchases').find({tenantId:s.tenantId,outletId:s.outletId,_id:{$in:ids}},{session:s.session,
        projection:{status:1,supplierId:1,'supplier.legalName':1,supplierBillNumber:1,businessDate:1,dueDate:1,'totals.totalMinor':1,version:1}}).toArray():[])
        .map(r=>[String(r._id),r]));
      const posted=[...rows.values()].filter(r=>r.status!=='draft').map(r=>r._id), balances=await this.repo.balances(s,posted);
      const names=await this.suppliers.names(s,[...rows.values()].filter(r=>r.status==='draft').map(r=>r.supplierId));
      const today=indiaDay();
      return {items:ids.map(id=>{
        const r=rows.get(String(id))!, balance=balances.get(String(id));
        return {id:String(id),status:r.status,supplierId:String(r.supplierId),supplierName:r.supplier?.legalName??names.get(String(r.supplierId)),
          billNumber:r.supplierBillNumber,billDate:r.businessDate,dueDate:r.dueDate,...(balance?{totalMinor:moneyText(balance.originalMinor),
            ...owedView(r.status,balance,today)}:{}),version:r.version};
      }),nextCursor:last && found.length>d.limit?encodeCursor(purpose,s.keys.cursor,ctx,[String(last._id),last.number??last.date]):undefined};
    });
  }

  detail(actor:Actor,id:string) {
    return this.repo.run(actor,read,false,async s=>{
      const row=await this.repo.require(s,id), {lines,billDiscountMinor,roundOffMinor,...entered}=enteredOf(row);
      const base={id:String(row._id),status:row.status,...entered,...optional(billDiscountMinor,v=>({billDiscountMinor:String(v)})),
        ...optional(roundOffMinor,v=>({roundOffMinor:Number(v)})),version:row.version,createdAt:row.createdAt,updatedAt:row.updatedAt};
      if(row.status==='draft') {
        const loaded=await this.evaluation.load(s,row), {amounts,totals}=this.evaluation.calculate(loaded);
        const notCharged=loaded.supplier.registrationType!=='regular';
        return {...base,supplierName:loaded.supplier.name,...(totals?{totals:totalsView(totals)}:{}),
          lines:lines.map((l,i)=>lineView(l,loaded.products.get(l.productId)!,amounts[i],notCharged))};
      }
      const b=await this.repo.balance(s,row._id), c=row.cancellation;
      return {...base,supplierName:row.supplier!.legalName,supplier:row.supplier,buyer:row.buyer,placeOfSupply:row.placeOfSupply,
        lines:lines.map((l,i)=>lineView(l,row.lines[i],storedAmounts(row.lines[i]),false)),totals:totalsView(storedTotals(row.totals!)),
        balance:{totalMinor:moneyText(b.originalMinor),cancelledMinor:moneyText(b.adjustedMinor),paidMinor:moneyText(b.settledMinor),...owedView(row.status,b),
          lastEventDate:b.lastEventDate,version:b.version},postedAt:row.postedAt,
        ...(c?{cancellation:{date:c.date,reason:c.reason,valuationDifference:String(c.valuationDifference),actorId:String(c.actorId),createdAt:c.createdAt}}:{})};
    });
  }

  review(actor:Actor,id:string) {
    return this.repo.run(actor,review,false,async s=>{
      const row=await this.repo.require(s,id);
      if(row.status!=='draft') throw new NotFoundException();
      const loaded=await this.evaluation.load(s,row), {problems,required,totals,lines,balances,plan}=await this.evaluation.evaluate(s,row,loaded);
      const received=new Map<string,{quantity:bigint;value:bigint}>();
      for(const {productId,quantity,value} of lines) {
        const prior=received.get(productId)??{quantity:0n,value:0n};
        received.set(productId,{quantity:prior.quantity+quantity,value:prior.value+value});
      }
      return {version:row.version,supplierVersion:loaded.supplier.version,...(totals?{totals:totalsView(totals)}:{}),problems,required,
        stock:totals?[...received].map(([productId,{quantity,value}])=>{
          const held=balances.get(productId);
          return {productId,recorded:!!held,...(held?{before:describeStock(held.holding)}:{}),
            received:{quantity:quantityText(quantity),value:valueText(value)},after:describeStock(plan.after.get(productId)!)};
        }):[]};
    });
  }

  cancellation(actor:Actor,id:string) {
    return this.repo.run(actor,review,false,async s=>{
      const row=await this.repo.require(s,id);
      if(row.status!=='posted') throw new NotFoundException();
      const balance=await this.repo.balance(s,row._id), goods=goodsOf(row);
      const balances=await this.stock.balances(s,goods.map(g=>g.productId)), steps=planRemoval(goods,balances);
      const earliestDate=[row.businessDate,row.receivedDate,balance.lastEventDate,...[...balances.values()].map(b=>b.lastMovementDate)].sort().at(-1)!;
      const base={version:balance.version,earliestDate};
      if(balance.settledMinor || !steps) return {...base,blocked:balance.settledMinor?'PURCHASE_HAS_PAYMENTS' as const:'STOCK_INSUFFICIENT' as const,stock:[]};
      const removed=new Map(steps.map(x=>[x.productId,-x.outcome.change.value]));
      return {...base,stock:goods.map(g=>({productId:g.productId,quantity:quantityText(g.quantity),billValue:valueText(g.value),
        removedValue:valueText(removed.get(g.productId)!)})),
        valuationDifference:valueText(goods.reduce((n,g)=>n+g.value-removed.get(g.productId)!,0n))};
    });
  }

  payments(actor:Actor,id:string,raw:unknown) {
    closed(raw,['limit','cursor']);
    const limit=pageSize(raw.limit,true);
    return this.repo.run(actor,read,false,async s=>{
      const {db,session,tenantId,outletId}=s, bill=await this.repo.require(s,id), events=db.collection('supplierPayments');
      const ctx=[...identity(s),'payments',id,limit], anchor=decodeCursor(purpose,s.keys.cursor,ctx,raw.cursor);
      const found=await events.find({tenantId,outletId,purchaseId:bill._id,...newest('businessDate','_id',{},
        anchor && {date:anchor[1],id:new Types.ObjectId(anchor[0])})},{session,hint:'tenantId_1_purchaseId_1_businessDate_1'})
        .sort({businessDate:-1,_id:-1}).limit(limit+1).toArray();
      const rows=found.slice(0,limit), last=rows.at(-1);
      const reversed=new Set((await events.find({tenantId,reversesId:{$in:rows.filter(r=>r.kind==='payment').map(r=>r._id)}},
        {session,projection:{reversesId:1}}).toArray()).map(r=>String(r.reversesId)));
      return {items:rows.map(r=>({id:String(r._id),kind:r.kind,amountMinor:moneyText(r.amountMinor),date:r.businessDate,method:r.method,
        reference:r.reference,...(r.kind==='payment'?{reversed:reversed.has(String(r._id))}:{reason:r.reason,reversesId:String(r.reversesId)}),
        actorId:String(r.actorId),createdAt:r.createdAt})),
        nextCursor:last && found.length>limit?encodeCursor(purpose,s.keys.cursor,ctx,[String(last._id),last.businessDate]):undefined};
    });
  }

  transactions(actor:Actor,id:string,raw:unknown) {
    closed(raw,['from','to','limit','cursor']);
    const limit=pageSize(raw.limit,true), range=period(raw);
    return this.repo.run(actor,[Permission.SuppliersRead,Permission.PurchasesRead],false,async s=>{
      const supplier=await this.suppliers.require(s,id), ctx=[...identity(s),'transactions',{id,...range,limit}];
      const found=await supplierEvents(s,supplier._id,between(range),limit,decodeCursor(purpose,s.keys.cursor,ctx,raw.cursor));
      const page=found.slice(0,limit), last=page.at(-1), paid=page.filter(e=>e.source===1).map(e=>e.row.purchaseId);
      const numbers=new Map((paid.length?await s.db.collection<Row>('purchases').find({tenantId:s.tenantId,_id:{$in:paid}},
        {session:s.session,projection:{supplierBillNumber:1}}).toArray():[]).map(r=>[String(r._id),r.supplierBillNumber]));
      return {items:page.map(({source,id:eventId,date,row})=>{
        const event=ranks[source]==='payment', kind=event?row.kind as 'payment'|'reversal':ranks[source];
        const amount=minor(event?row.amountMinor:row.totals.totalMinor), purchaseId=String(event?row.purchaseId:eventId);
        return {kind,id:String(eventId),purchaseId,billNumber:event?numbers.get(purchaseId):row.supplierBillNumber,businessDate:date,
          effectMinor:String(kind==='bill'||kind==='reversal'?amount:-amount),...(event?{method:row.method,reference:row.reference}:{})};
      }),nextCursor:last && found.length>limit?encodeCursor(purpose,s.keys.cursor,ctx,[last.date,String(last.source),String(last.id)]):undefined};
    });
  }
}
