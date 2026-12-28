import { Injectable, NotFoundException } from '@nestjs/common';
import { mongo, Types } from 'mongoose';
import { closed, oid, pageSize, valid } from '../../common/record-input';
import { decodeCursor, encodeCursor } from '../../common/record-security';
import { directory, listPlan } from '../products/product-query.service';
import { ProductStock } from '../products/product-stock.service';
import { Row } from '../products/product.repository';
import { ProductTax } from '../settings/product-tax.service';
import { isLow } from './costing';
import { businessDate } from './inventory.dto';
import { Actor, Balance, identity, InventoryRepository, Scope } from './inventory.repository';

const purpose='inventory.cursor.v1';
type StockState='all'|'inStock'|'zero'|'notRecorded'|'low';
type Held=Pick<Balance,'productId'|'quantity'|'averageCost'|'value'|'lastMovementDate'>;

export function stockDirectory(raw:unknown) {
  closed(raw,['category','stock','mode','term','limit','cursor']);
  const {stock='all',...rest}=raw;
  valid(stock==='all'||stock==='inStock'||stock==='zero'||stock==='notRecorded');
  return {...directory({...rest,type:'goods'}),stock:stock as StockState};
}
const zero=Types.Decimal128.fromString('0');
type PageScope=Pick<Scope,'db'|'session'|'tenantId'|'outletId'>;
// One array decodes much faster than one document for each product.
function stockedIds({db,session,tenantId,outletId}:PageScope,quantity?:mongo.Document):Promise<Types.ObjectId[]> {
  return db.collection('stockBalances').distinct('productId',{tenantId,outletId,...(quantity?{quantity}:{})},{session});
}
// Products lead in name order. Resolve a stock filter to product IDs first, because the name index can
// test those without reading each product. Joining product by product is slow when few products match.
export async function stockPage(s:PageScope,d:ReturnType<typeof stockDirectory>,anchor?:string[]) {
  const {db,session,tenantId,outletId}=s, {filter,sort,hint}=listPlan(tenantId,d,anchor), {stock:state,limit}=d;
  const products=db.collection<Row>('products');
  if(state==='zero') filter._id={...filter._id,$in:await stockedIds(s,{$eq:zero})};
  if(state==='inStock') filter._id={...filter._id,$in:await stockedIds(s,{$gt:zero})};
  if(state==='notRecorded') filter._id={...filter._id,$nin:await stockedIds(s)};
  if(state==='low') {
    // Nothing above the highest level can be low. The exact comparison follows below.
    const [top]=await products.aggregate<{level:Types.Decimal128}>([
      {$match:{tenantId,active:true,type:'goods',lowStockThreshold:{$exists:true}}},
      {$group:{_id:null,level:{$max:'$lowStockThreshold'}}}],{session,hint:'pm008_type'}).toArray();
    if(!top) return [];
    filter._id={...filter._id,$in:await stockedIds(s,{$lte:top.level})};
    filter.lowStockThreshold={$exists:true};
  }
  const cursor=products.find(filter,{session,hint,projection:{sku:1,name:1,unit:1,category:1,
    lowStockThreshold:1,nameKey:1,skuNormalized:1}}).sort(sort);
  const rows:{product:Row;balance?:Held}[]=[], size=state==='low'?200:limit+1;
  if(state!=='low') cursor.limit(size);
  cursor.batchSize(size);
  try {
    while(rows.length<=limit) {
      const batch:Row[]=[];
      while(batch.length<size) {
        const product=await cursor.next();
        if(!product) break;
        batch.push(product);
      }
      const held=new Map((await db.collection<Held>('stockBalances').find({tenantId,outletId,productId:{$in:batch.map(p=>p._id)}},
        {session,projection:{productId:1,quantity:1,averageCost:1,value:1,lastMovementDate:1}}).toArray()).map(b=>[String(b.productId),b]));
      for(const product of batch) {
        const balance=held.get(String(product._id));
        if(state!=='low' || isLow(balance?.quantity.toString(),product.lowStockThreshold?.toString())) rows.push({product,balance});
      }
      if(state!=='low' || batch.length<size) break;
    }
  } finally { await cursor.close(); }
  return rows.slice(0,limit+1);
}
function stockView(product:Row,balance?:Held|null) {
  const threshold=product.lowStockThreshold?.toString(), quantity=balance?.quantity.toString();
  return {productId:String(product._id),sku:product.sku,name:product.name,unit:product.unit,category:product.category,
    lowStockThreshold:threshold,recorded:!!balance,low:isLow(quantity,threshold),
    ...(balance?{quantity,averageCost:String(balance.averageCost),value:String(balance.value),lastEntryDate:balance.lastMovementDate}:{})};
}

@Injectable()
export class InventoryQueryService {
  constructor(private readonly repo:InventoryRepository,private readonly products:ProductStock,private readonly tax:ProductTax) {}

  private page(actor:Actor,d:ReturnType<typeof stockDirectory>) {
    return this.repo.run(actor,'read',async s=>{
      const {cursor,...query}=d, ctx=[...identity(s),'stock',query];
      const rows=await stockPage(s,d,decodeCursor(purpose,s.keys.cursor,ctx,cursor));
      const page=rows.slice(0,d.limit), last=page.at(-1)?.product;
      return {items:page.map(r=>stockView(r.product,r.balance)),nextCursor:rows.length>d.limit && last
        ?encodeCursor(purpose,s.keys.cursor,ctx,[String(last._id),d.mode==='sku'?last.skuNormalized:last.nameKey]):undefined};
    });
  }

  list(actor:Actor,raw:unknown) { return this.page(actor,stockDirectory(raw)); }

  alerts(actor:Actor,raw:unknown) {
    closed(raw,['limit','cursor']);
    return this.page(actor,{...stockDirectory(raw),stock:'low'});
  }

  detail(actor:Actor,id:string) {
    return this.repo.run(actor,'read',async s=>{
      const product=await this.products.require(s,id);
      if(product.type!=='goods') throw new NotFoundException();
      const balance=await this.repo.balance(s,product._id), seller=await this.tax.seller(s);
      const view=stockView(product,balance);
      return {...view,low:view.low && product.active,active:product.active,version:balance?.sequence??0,
        firstEntry:await this.repo.firstEntry(s),registrationType:seller.registrationType,
        referenceCost:product.indicativePurchaseCost?.toString()};
    });
  }

  movements(actor:Actor,raw:unknown) {
    closed(raw,['productId','kind','from','to','limit','cursor']);
    const limit=pageSize(raw.limit,true), {kind}=raw;
    const id=raw.productId===undefined?undefined:oid(raw.productId);
    valid(kind===undefined||kind==='opening'||kind==='adjustment'||kind==='purchase'||kind==='purchaseCancellation');
    const from=raw.from===undefined?undefined:businessDate(raw.from,'from'), to=raw.to===undefined?undefined:businessDate(raw.to,'to');
    valid(!from || !to || from<=to);
    return this.repo.run(actor,'read',async s=>{
      const {db,session,tenantId,outletId}=s;
      if(id) await this.products.require(s,id);
      const ctx=[...identity(s),'movements',{id,kind,from,to,limit}], anchor=decodeCursor(purpose,s.keys.cursor,ctx,raw.cursor);
      const filter:mongo.Document={tenantId,outletId};
      if(kind) filter.kind=kind;
      if(from || to) filter.businessDate={...(from?{$gte:from}:{}),...(to?{$lte:to}:{})};
      // Entries of one product already follow date order, so its sequence is the exact order.
      if(id) {
        filter.productId=new Types.ObjectId(id);
        if(anchor) filter.sequence={$lt:Number(anchor[0])};
      } else if(anchor) {
        filter.businessDate={...filter.businessDate,$lte:anchor[1]};
        filter.$or=[{businessDate:{$lt:anchor[1]}},{businessDate:anchor[1],_id:{$lt:new Types.ObjectId(anchor[0])}}];
      }
      const rows=await db.collection('stockMovements').find(filter,{session,...(id?{}:{hint:kind?'im009_kind':'im009_history'})})
        .sort(id?{sequence:-1}:{businessDate:-1,_id:-1}).limit(limit+1).toArray();
      const page=rows.slice(0,limit), last=page.at(-1);
      const names=await this.products.names(s,page.map(r=>r.productId));
      const notes=new Map((await db.collection('stockAdjustments').find({tenantId,_id:{$in:page.map(r=>r.sourceId)},note:{$exists:true}},
        {session,projection:{note:1}}).toArray()).map(r=>[String(r._id),r.note]));
      return {items:page.map(r=>({id:String(r._id),productId:String(r.productId),...names.get(String(r.productId)),kind:r.kind,
        ...(r.kind==='purchase'||r.kind==='purchaseCancellation'?{purchaseId:String(r.sourceId)}:{}),
        businessDate:r.businessDate,sequence:r.sequence,deltaQuantity:String(r.deltaQty),deltaValue:String(r.deltaValue),
        unitCost:String(r.unitCost),quantityAfter:String(r.quantityAfter),valueAfter:String(r.valueAfter),reason:r.reason,
        note:notes.get(String(r.sourceId)),actorId:String(r.actorId),createdAt:r.createdAt})),
        nextCursor:rows.length>limit && last?encodeCursor(purpose,s.keys.cursor,ctx,
          id?[String(last.sequence)]:[String(last._id),last.businessDate]):undefined};
    });
  }
}
