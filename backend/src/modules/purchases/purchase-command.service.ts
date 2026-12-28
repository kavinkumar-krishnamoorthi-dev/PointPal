import { Injectable, NotFoundException } from '@nestjs/common';
import { isDeepStrictEqual } from 'node:util';
import { mongo, Types } from 'mongoose';
import { Permission } from '../../common/authorization-policy';
import { DatabaseUnavailable } from '../../common/failure-diagnostics';
import { DtoValidationError, InventoryConflict, PurchaseConflict, SupplierConflict } from '../../common/http';
import { check } from '../../common/record-input';
import { digest, same } from '../../common/record-security';
import { quantityPlaces, scaled, valuePlaces, valueText } from '../inventory/costing';
import { DocumentStock, planRemoval, Removal } from '../inventory/document-stock.service';
import { ProductStock } from '../products/product-stock.service';
import { ProductTax } from '../settings/product-tax.service';
import { indiaDay } from '../settings/tax-rate.service';
import { SupplierAccounts } from '../suppliers/supplier-accounts.service';
import { LineAmounts, Problem, ProblemCode, Totals } from './purchase-calculation';
import { Command, DraftLine, minor, paise } from './purchase.dto';
import { PurchaseEvaluation, stockUnits } from './purchase-evaluation.service';
import { Actor, enteredOf, identity, OwedRow, PurchaseRepository, Row, Scope, storedDraft, storedLine } from './purchase.repository';

const operation='purchases.v1';
type Of<K extends Command['kind']>=Extract<Command,{kind:K}>;
type Result={kind:Command['kind'];resultId:Types.ObjectId;purchaseId:Types.ObjectId;purchaseVersion:number;changed:boolean;responseCode:200|201};
export const receiptOf=(r:mongo.Document)=>({kind:r.kind as Command['kind'],resultId:String(r.resultId),purchaseId:String(r.purchaseId),
  version:r.purchaseVersion as number,changed:r.changed as boolean});
const decimal=(text:string)=>Types.Decimal128.fromString(text);
const defined=(value:object):mongo.Document=>Object.fromEntries(Object.entries(value).filter(([,v])=>v!==undefined));

const receipt=(s:Scope,key:string)=>s.db.collection('idempotencyKeys').findOne({tenantId:s.tenantId,operation,key},{session:s.session});
function requestHash(s:Scope,kid:string,cmd:Command) {
  const key=s.keys.receipts.keys.get(kid);
  if(!key) throw new DatabaseUnavailable();
  // Money is held as BigInt, which JSON cannot represent.
  const plain=JSON.parse(JSON.stringify(cmd,(_,v)=>typeof v==='bigint'?String(v):v));
  return digest(key,[operation,...identity(s),plain]);
}

const fieldOf:Partial<Record<ProblemCode,[line:string,bill:string]>>={NO_LINES:['','lines'],BILL_DATE:['','billDate'],
  RECEIVED_DATE:['','receivedDate'],DUE_DATE:['','dueDate'],QUANTITY:['quantity','lines'],DISCOUNT:['discountMinor','billDiscountMinor'],
  GST:['gst','lines'],AMOUNT_LIMIT:['unitPrice','lines']};
function refuse(problems:Problem[]):never {
  const fields=problems.filter(p=>fieldOf[p.code]).map(({code,lineId})=>{
    const [line,bill]=fieldOf[code]!;
    return {field:lineId?'lines.'+(Number(lineId)-1)+'.'+line:bill,message:'Invalid or missing value'};
  });
  if(fields.length) throw new DtoValidationError(fields,422);
  if(problems.some(p=>p.code==='DUPLICATE_BILL')) throw new PurchaseConflict('PURCHASE_DUPLICATE_BILL');
  throw new InventoryConflict('STOCK_DATE_CONFLICT');
}
// One removal for each product, with the exact value that this bill added.
export function goodsOf(row:Row):Removal[] {
  const totals=new Map<string,Removal>();
  for(const line of row.lines) {
    if(line.type!=='goods') continue;
    const productId=String(line.productId), prior=totals.get(productId)??{productId,quantity:0n,value:0n};
    totals.set(productId,{productId,quantity:prior.quantity+scaled(String(line.quantity),quantityPlaces),
      value:prior.value+scaled(String(line.inventoryValue),valuePlaces)});
  }
  return [...totals.values()];
}
function postedLine(line:DraftLine,a:LineAmounts,product:{sku:string;name:string;type:string;unit:string;hsnSac?:string}) {
  const {treatment,rate,cgst,sgst,utgst,igst,recoverable}=a.tax, {sku,name,type,unit,hsnSac}=product;
  return defined({...storedLine(line),sku,name,type,unit,hsnSac,grossMinor:paise(a.gross),allocatedDiscountMinor:paise(a.allocated),
    taxableMinor:paise(a.taxable),tax:{treatment,rate:decimal(rate),cgstMinor:paise(cgst),sgstMinor:paise(sgst),utgstMinor:paise(utgst),
      igstMinor:paise(igst),cessMinor:paise(0n),recoverableMinor:paise(recoverable)},totalMinor:paise(a.total),
    inventoryValue:a.stockValue===undefined?undefined:decimal(valueText(stockUnits(a.stockValue)))});
}
const storedTotals=(t:Totals)=>({grossMinor:paise(t.gross),discountMinor:paise(t.discount),taxableMinor:paise(t.taxable),cgstMinor:paise(t.cgst),
  sgstMinor:paise(t.sgst),utgstMinor:paise(t.utgst),igstMinor:paise(t.igst),cessMinor:paise(0n),roundingMinor:paise(t.roundOff),totalMinor:paise(t.total)});

@Injectable()
export class PurchaseCommandService {
  constructor(private readonly repo:PurchaseRepository,private readonly evaluation:PurchaseEvaluation,private readonly suppliers:SupplierAccounts,
    private readonly products:ProductStock,private readonly tax:ProductTax,private readonly stock:DocumentStock) {}

  private async prior(s:Scope,key:string,cmd:Command) {
    const row=await receipt(s,key);
    if(!row) return;
    if(!s.actorId.equals(row.actorId) || !same(row.requestHash,requestHash(s,row.digestKeyId,cmd)))
      throw new PurchaseConflict('IDEMPOTENCY_CONFLICT');
    return receiptOf(row);
  }

  async execute(actor:Actor,key:string,cmd:Command) {
    const required=[cmd.kind==='draft'||cmd.kind==='discard'?Permission.PurchasesWrite:Permission.PurchasesPost];
    try {
      return await this.repo.run(actor,required,true,async s=>{
        const replay=await this.prior(s,key,cmd);
        if(replay) return replay;
        const result=await this.commit(s,cmd), kid=s.keys.receipts.active;
        const record={tenantId:s.tenantId,actorId:s.actorId,operation,key,requestHash:requestHash(s,kid,cmd),digestKeyId:kid,
          ...result,createdAt:new Date()};
        await s.db.collection('idempotencyKeys').insertOne(record,{session:s.session});
        return receiptOf(record);
      });
    } catch(error) {
      if(!(error instanceof mongo.MongoServerError) || error.code!==11000) throw error;
      if(error.keyPattern?.billNumberNormalized) throw new PurchaseConflict('PURCHASE_DUPLICATE_BILL');
      if(error.keyPattern?.reversesId) throw new PurchaseConflict('PAYMENT_REVERSED');
      if(!error.keyPattern?.operation) throw error;
      return this.repo.run(actor,required,true,async s=>{
        const prior=await this.prior(s,key,cmd);
        if(!prior) throw error;
        return prior;
      });
    }
  }

  lookup(actor:Actor,key:string) {
    return this.repo.run(actor,[Permission.PurchasesRead,Permission.PurchasesWrite],false,async s=>{
      const row=await receipt(s,key);
      if(!row || !s.actorId.equals(row.actorId)) throw new NotFoundException();
      return receiptOf(row);
    });
  }

  private commit(s:Scope,cmd:Command):Promise<Result> {
    switch(cmd.kind) {
      case 'draft': return this.draft(s,cmd);
      case 'discard': return this.discard(s,cmd);
      case 'post': return this.post(s,cmd);
      case 'cancel': return this.cancel(s,cmd);
      case 'payment': return this.pay(s,cmd);
      case 'reversal': return this.reverse(s,cmd);
    }
  }

  private async audit(s:Scope,action:string,targetId:Types.ObjectId,purchaseVersion:number,paymentId?:Types.ObjectId) {
    const now=new Date();
    await s.db.collection('auditLogs').insertOne({tenantId:s.tenantId,actorId:s.actorId,domain:'purchases',targetType:'purchase',targetId,
      purchaseVersion,...(paymentId?{paymentId}:{}),action:'purchase.'+action,changedFields:['purchase'],
      correlationId:s.actor.correlationId,createdAt:now,occurredAt:now},{session:s.session});
  }

  private async openDraft(s:Scope,id:string,version:number) {
    const row=await this.repo.require(s,id);
    if(row.status!=='draft') throw new PurchaseConflict('PURCHASE_STATE_CONFLICT');
    if(row.version!==version) throw new PurchaseConflict('STALE_VERSION');
    return row;
  }

  private async draft(s:Scope,cmd:Of<'draft'>):Promise<Result> {
    const {db,session,tenantId,outletId,actorId}=s, {input}=cmd, now=new Date();
    const current=cmd.id?await this.openDraft(s,cmd.id,cmd.version!):undefined;
    const supplier=await this.suppliers.require(s,input.supplierId);
    if(!supplier.active && !current?.supplierId.equals(supplier._id)) throw new SupplierConflict('SUPPLIER_STATE_CONFLICT');
    await this.products.many(s,[...new Set(input.lines.map(l=>l.productId))]);
    // A saved draft blocks a registration change, so the two must not pass each other.
    await this.tax.reserve(s,await this.tax.seller(s));
    const values=storedDraft(input), purchaseId=current?._id??new Types.ObjectId();
    const changed=!current || !isDeepStrictEqual(enteredOf(current),input), version=(current?.version??0)+(changed?1:0);
    const purchases=db.collection('purchases');
    if(!current) await purchases.insertOne({_id:purchaseId,tenantId,outletId,...defined(values),status:'draft',version,createdBy:actorId,
      createdAt:now,updatedAt:now},{session});
    else if(changed) {
      const cleared=Object.keys(values).filter(k=>values[k as keyof typeof values]===undefined);
      const result=await purchases.updateOne({_id:purchaseId,tenantId,outletId,status:'draft',version:current.version},
        {$set:{...defined(values),version,updatedAt:now},...(cleared.length?{$unset:Object.fromEntries(cleared.map(k=>[k,'']))}:{})},{session});
      if(result.matchedCount!==1) throw new PurchaseConflict('STALE_VERSION');
    }
    if(changed) await this.audit(s,current?'update':'create',purchaseId,version);
    return {kind:'draft',resultId:purchaseId,purchaseId,purchaseVersion:version,changed,responseCode:current?200:201};
  }

  private async discard(s:Scope,cmd:Of<'discard'>):Promise<Result> {
    const {_id,version}=await this.openDraft(s,cmd.id,cmd.version), {tenantId,outletId}=s;
    const result=await s.db.collection('purchases').deleteOne({_id,tenantId,outletId,status:'draft',version},{session:s.session});
    if(result.deletedCount!==1) throw new PurchaseConflict('STALE_VERSION');
    await this.audit(s,'discard',_id,version);
    return {kind:'discard',resultId:_id,purchaseId:_id,purchaseVersion:version,changed:true,responseCode:200};
  }

  private async post(s:Scope,cmd:Of<'post'>):Promise<Result> {
    const {db,session,tenantId,outletId,actorId}=s;
    const row=await this.openDraft(s,cmd.id,cmd.version), loaded=await this.evaluation.load(s,row), {supplier,products,seller,shop,entered}=loaded;
    if(!supplier.active) throw new SupplierConflict('SUPPLIER_STATE_CONFLICT');
    if(supplier.version!==cmd.supplierVersion) throw new PurchaseConflict('STALE_VERSION');
    // Every reservation is a real write, so a competing registration, supplier or product change
    // conflicts and this transaction starts again from current data.
    await this.tax.reserve(s,seller,true);
    await this.suppliers.reserve(s,supplier);
    await this.products.reserveAll(s,[...products.values()],true);
    const {problems,required,amounts,totals,balances,plan}=await this.evaluation.evaluate(s,row,loaded);
    if(problems.length || !totals) refuse(problems);
    if(totals.total!==cmd.total) throw new PurchaseConflict('STALE_VERSION');
    if(required.some(a=>!cmd.acknowledge.includes(a))) throw new PurchaseConflict('PURCHASE_CONFIRMATION_REQUIRED');
    const now=new Date(), {_id,businessDate,receivedDate,dueDate}=row;
    await this.stock.apply(s,{sourceId:_id,kind:'purchase',businessDate:receivedDate,actorId},plan.steps,balances);
    const {name:legalName,registrationType,gstin,stateCode,address,phone}=supplier;
    const result=await db.collection('purchases').updateOne({_id,tenantId,outletId,status:'draft',version:row.version},{$set:{status:'posted',
      supplier:defined({legalName,registrationType,gstin,stateCode,address,phone}),buyer:shop.party,placeOfSupply:shop.placeOfSupply,
      lines:entered.lines.map((line,i)=>postedLine(line,amounts[i]!,products.get(line.productId)!)),totals:storedTotals(totals),
      postedAt:now,postedBy:actorId,version:row.version+1,updatedAt:now}},{session});
    if(result.matchedCount!==1) throw new PurchaseConflict('STALE_VERSION');
    const zero=paise(0n), total=paise(totals.total);
    await db.collection('documentBalances').insertOne(defined({tenantId,outletId,sourceType:'purchase',sourceId:_id,partyId:supplier._id,
      originalMinor:total,adjustedMinor:zero,settledMinor:zero,refundedMinor:zero,outstandingMinor:total,creditMinor:zero,returnedLines:[],
      open:totals.total>0n,documentDate:businessDate,dueDate,lastEventDate:businessDate,version:1,createdAt:now,updatedAt:now}),{session});
    await this.audit(s,'post',_id,1);
    return {kind:'post',resultId:_id,purchaseId:_id,purchaseVersion:1,changed:true,responseCode:200};
  }

  // Payments, reversals and cancellation all start here and end in settle, so they cannot pass each other.
  private async owed(s:Scope,id:Types.ObjectId|string,version:number) {
    const row=await this.repo.require(s,id);
    if(row.status!=='posted') throw new PurchaseConflict('PURCHASE_STATE_CONFLICT');
    const balance=await this.repo.balance(s,row._id);
    if(balance.version!==version) throw new PurchaseConflict('STALE_VERSION');
    return {row,balance};
  }
  private async settle(s:Scope,balance:OwedRow,settled:bigint,adjusted:bigint,date:string) {
    const left=minor(balance.originalMinor)-adjusted-settled, version=balance.version+1;
    const result=await s.db.collection('documentBalances').updateOne({_id:balance._id,tenantId:s.tenantId,outletId:s.outletId,version:balance.version},
      {$set:{settledMinor:paise(settled),adjustedMinor:paise(adjusted),outstandingMinor:paise(left),open:left>0n,lastEventDate:date,
        version,updatedAt:new Date()}},{session:s.session});
    if(result.matchedCount!==1) throw new PurchaseConflict('STALE_VERSION');
    return version;
  }
  private async record(s:Scope,row:Row,payment:object) {
    const _id=new Types.ObjectId();
    await s.db.collection('supplierPayments').insertOne({_id,tenantId:s.tenantId,outletId:s.outletId,purchaseId:row._id,supplierId:row.supplierId,
      actorId:s.actorId,...payment,createdAt:new Date()},{session:s.session});
    return _id;
  }

  private async pay(s:Scope,cmd:Of<'payment'>):Promise<Result> {
    const {row,balance}=await this.owed(s,cmd.id,cmd.version), {amount,date,method,reference}=cmd;
    if(amount>minor(balance.outstandingMinor)) throw new PurchaseConflict('PAYMENT_EXCEEDS_BALANCE');
    check(date>=balance.lastEventDate && date<=indiaDay(),'date',422);
    const purchaseVersion=await this.settle(s,balance,minor(balance.settledMinor)+amount,0n,date);
    const paymentId=await this.record(s,row,{kind:'payment',amountMinor:paise(amount),businessDate:date,method,...(reference?{reference}:{})});
    await this.audit(s,'payment',row._id,purchaseVersion,paymentId);
    return {kind:'payment',resultId:paymentId,purchaseId:row._id,purchaseVersion,changed:true,responseCode:201};
  }

  private async reverse(s:Scope,cmd:Of<'reversal'>):Promise<Result> {
    const {db,session,tenantId,outletId}=s, {date,reason}=cmd, payments=db.collection('supplierPayments');
    const payment=await payments.findOne({_id:new Types.ObjectId(cmd.id),tenantId,outletId,kind:'payment'},{session});
    if(!payment) throw new NotFoundException();
    const reversed=await payments.findOne({tenantId,reversesId:payment._id},{session,projection:{_id:1}});
    const bill=await this.repo.require(s,payment.purchaseId), current=await this.repo.balance(s,bill._id);
    if(current.version!==cmd.version) throw new PurchaseConflict('STALE_VERSION');
    if(reversed) throw new PurchaseConflict('PAYMENT_REVERSED');
    const {row,balance}=await this.owed(s,bill._id,cmd.version);
    check(date>=balance.lastEventDate && date<=indiaDay(),'date',422);
    const purchaseVersion=await this.settle(s,balance,minor(balance.settledMinor)-minor(payment.amountMinor),0n,date);
    const paymentId=await this.record(s,row,{kind:'reversal',amountMinor:paise(minor(payment.amountMinor)),businessDate:date,method:payment.method,
      reversesId:payment._id,reason});
    await this.audit(s,'reversal',row._id,purchaseVersion,paymentId);
    return {kind:'reversal',resultId:paymentId,purchaseId:row._id,purchaseVersion,changed:true,responseCode:201};
  }

  private async cancel(s:Scope,cmd:Of<'cancel'>):Promise<Result> {
    const {db,session,tenantId,outletId,actorId}=s, {date,reason}=cmd;
    const {row,balance}=await this.owed(s,cmd.id,cmd.version);
    if(balance.settledMinor) throw new PurchaseConflict('PURCHASE_HAS_PAYMENTS');
    const goods=goodsOf(row), products=await this.products.many(s,goods.map(g=>g.productId));
    await this.tax.reserve(s,await this.tax.seller(s),true);
    await this.products.reserveAll(s,[...products.values()],false);
    const balances=await this.stock.balances(s,goods.map(g=>g.productId)), steps=planRemoval(goods,balances);
    if(!steps) throw new InventoryConflict('STOCK_INSUFFICIENT');
    const earliest=[row.businessDate,row.receivedDate,balance.lastEventDate].sort().at(-1)!;
    check(date>=earliest && date<=indiaDay(),'date',422);
    if([...balances.values()].some(h=>date<h.lastMovementDate)) throw new InventoryConflict('STOCK_DATE_CONFLICT');
    const difference=valueText(goods.reduce((n,g)=>n+g.value,0n)+steps.reduce((n,x)=>n+x.outcome.change.value,0n));
    if(difference!==cmd.valuationDifference) throw new PurchaseConflict('STALE_VERSION');
    await this.stock.apply(s,{sourceId:row._id,kind:'purchaseCancellation',businessDate:date,actorId},steps,balances);
    const now=new Date();
    const result=await db.collection('purchases').updateOne({_id:row._id,tenantId,outletId,status:'posted',version:row.version},{$set:{
      status:'cancelled',cancellation:{date,reason,valuationDifference:decimal(difference),actorId,createdAt:now},version:row.version+1,updatedAt:now}},{session});
    if(result.matchedCount!==1) throw new PurchaseConflict('STALE_VERSION');
    const purchaseVersion=await this.settle(s,balance,0n,minor(balance.originalMinor),date);
    await this.audit(s,'cancel',row._id,purchaseVersion);
    return {kind:'cancel',resultId:row._id,purchaseId:row._id,purchaseVersion,changed:true,responseCode:200};
  }
}
