import { Injectable, NotFoundException } from '@nestjs/common';
import { mongo, Types } from 'mongoose';
import { Permission } from '../../common/authorization-policy';
import { check, closed, nameKey, pageSize, prefixEnd, text, valid } from '../../common/record-input';
import { decodeCursor, encodeCursor } from '../../common/record-security';
import { productEvents, toProduct } from '../../database/product-schema';
import { isLow } from '../inventory/costing';
import { stockQuantities } from '../inventory/stock-read';
import { ProductTax, TaxCategory } from '../settings/product-tax.service';
import { barcodeText, skuKey, skuText, units } from './product.dto';
import { Actor, identity, ProductRepository, Row, Scope } from './product.repository';

const purpose='products.cursor.v1';
export const receiptOf=(r:mongo.Document)=>({kind:'product' as const,resultId:String(r.resultId),version:r.productVersion,changed:r.changed});
export async function receipt(s:Scope,key:string) {
  return s.db.collection('idempotencyKeys').findOne({tenantId:s.tenantId,operation:'products.v1',key},{session:s.session});
}

export function directory(raw:unknown) {
  closed(raw,['status','type','category','taxStatus','mode','term','sort','limit','cursor']);
  const limit=pageSize(raw.limit,true);
  const {status='active',type,taxStatus,mode='browse',sort='nameAsc'}=raw;
  valid(status==='active'||status==='archived');
  valid(type===undefined||type==='goods'||type==='service');
  valid(taxStatus===undefined||taxStatus==='set'||taxStatus==='notSet');
  valid(raw.mode===undefined?raw.term===undefined:mode==='name'||mode==='sku'||mode==='barcode');
  valid(sort==='nameAsc'||sort==='nameDesc');
  if(mode==='sku'||mode==='barcode') valid(raw.sort===undefined);
  const category=raw.category===undefined?undefined:nameKey(text(raw.category,100,'category'));
  let term='';
  if(mode==='name') term=nameKey(text(raw.term,200,'term'));
  if(mode==='barcode') term=barcodeText(raw.term,'term');
  if(mode==='sku') {
    const sku=skuText(raw.term,'term');
    check(/^[A-Za-z0-9 ._/-]+$/.test(sku),'term');
    term=skuKey(sku);
  }
  return {limit,status,type,category,taxStatus,mode:mode as 'browse'|'name'|'sku'|'barcode',term,sort,cursor:raw.cursor};
}
type Directory=ReturnType<typeof directory>;
export function listPlan(tenantId:Types.ObjectId,d:Directory,anchor?:string[]) {
  const filter:mongo.Document={tenantId,active:d.status==='active'};
  if(d.type) filter.type=d.type;
  if(d.category) filter.categoryKey=d.category;
  if(d.taxStatus) filter.taxCategoryId={$exists:d.taxStatus==='set'};
  const id=anchor && new Types.ObjectId(anchor[0]);
  if(d.mode==='barcode') {
    filter.barcode=d.term;
    if(id) filter._id={$gt:id};
    return {filter,sort:{_id:1} as mongo.Sort,hint:'pm008_barcode'};
  }
  const key=d.mode==='sku'?'skuNormalized':'nameKey', direction=d.sort==='nameDesc'?-1:1;
  if(d.mode!=='browse') {
    const end=prefixEnd(d.term);
    filter[key]={$gte:d.term,...(end?{$lt:end}:{})};
  }
  if(id) {
    // The inclusive range keeps the index scan near the cursor in both directions.
    const cmp=direction===1?'$gt':'$lt';
    filter[key]={...filter[key],[direction===1?'$gte':'$lte']:anchor[1]};
    filter.$or=[{[key]:{[cmp]:anchor[1]}},{[key]:anchor[1],_id:{[cmp]:id}}];
  }
  const hint=d.mode==='sku'?'pm008_sku':d.category?'pm008_category':d.type?'pm008_type':'pm008_browse';
  return {filter,sort:{[key]:direction,_id:direction} as mongo.Sort,hint};
}

function view(row:Row,taxes:Map<string,TaxCategory>) {
  const {taxCategoryId,...product}=toProduct(row);
  return {...product,effectiveWholesalePrice:product.wholesalePrice??product.retailPrice,
    ...(taxCategoryId?{taxCategory:taxes.get(taxCategoryId)}:{})};
}

// Quantity only. Cost and value stay inside Inventory.
async function stockViews(s:Scope,rows:Row[]) {
  if(!s.stock || !s.actor.permissions.includes(Permission.InventoryRead)) return ()=>({});
  const known=await stockQuantities(s,rows.filter(r=>r.type==='goods').map(r=>r._id));
  return (r:Row)=>{
    if(r.type!=='goods') return {};
    const quantity=known.get(String(r._id));
    return {stock:{recorded:quantity!==undefined,quantity,low:r.active && isLow(quantity,r.lowStockThreshold?.toString())}};
  };
}

@Injectable()
export class ProductQueryService {
  constructor(private readonly repo:ProductRepository,private readonly tax:ProductTax) {}

  list(actor:Actor,raw:unknown) {
    const {cursor,...d}=directory(raw);
    return this.repo.run(actor,'read',async s=>{
      const ctx=[...identity(s),'list',d];
      const {filter,sort,hint}=listPlan(s.tenantId,{...d,cursor},decodeCursor(purpose,s.keys.cursor,ctx,cursor));
      const rows=await s.db.collection<Row>('products').find(filter,{session:s.session,hint,projection:{sku:1,name:1,type:1,
        unit:1,category:1,retailPrice:1,wholesalePrice:1,priceMode:1,taxCategoryId:1,lowStockThreshold:1,active:1,version:1,nameKey:1,skuNormalized:1}})
        .sort(sort).limit(d.limit+1).toArray();
      const page=rows.slice(0,d.limit), last=page.at(-1);
      const taxes=await this.tax.describe(s,page.flatMap(r=>r.taxCategoryId??[]));
      const stock=await stockViews(s,page);
      // The threshold only feeds the low mark here. The list contract does not carry it.
      return {items:page.map(r=>({id:String(r._id),...view({...r,lowStockThreshold:undefined},taxes),...stock(r),active:r.active,version:r.version})),
        nextCursor:rows.length>d.limit && last?encodeCursor(purpose,s.keys.cursor,ctx,
          [String(last._id),d.mode==='sku'?last.skuNormalized:last.nameKey]):undefined};
    });
  }

  detail(actor:Actor,id:string) {
    return this.repo.run(actor,'read',async s=>{
      const r=await this.repo.require(s,id);
      const taxes=await this.tax.describe(s,r.taxCategoryId?[r.taxCategoryId]:[]);
      const stock=await stockViews(s,[r]);
      return {id:String(r._id),...view(r,taxes),...stock(r),active:r.active,used:await this.repo.used(s,r._id),version:r.version,
        createdAt:r.createdAt,updatedAt:r.updatedAt,archivedAt:r.archivedAt};
    });
  }

  options(actor:Actor) {
    return this.repo.run(actor,'read',async s=>{
      const {db,session,tenantId}=s, products=db.collection<Row>('products');
      const seller=await this.tax.seller(s), gst=seller.registrationType==='regular';
      const linked=await products.findOne({tenantId,taxCategoryId:{$type:'objectId'}},{session,hint:'pm008_tax',projection:{_id:1}});
      const categories=await products.aggregate<{name:string}>([
        {$match:{tenantId,active:true,categoryKey:{$gt:''}}},
        {$sort:{categoryKey:1,nameKey:1,_id:1}},
        {$group:{_id:'$categoryKey',name:{$first:'$category'}}},{$sort:{_id:1}},{$limit:201},
      ],{session,hint:'pm008_category'}).toArray();
      const taxes=gst?await this.tax.assignable(s,100):{items:[],more:false};
      return {registrationType:seller.registrationType,...(gst && seller.priceMode?{defaultPriceMode:seller.priceMode}:{}),
        taxCategoryAssigned:!!linked,units,categories:categories.slice(0,200).map(c=>c.name),moreCategories:categories.length>200,
        taxCategories:taxes.items,moreTaxCategories:taxes.more};
    });
  }

  lookup(actor:Actor,key:string) {
    return this.repo.run(actor,'both',async s=>{
      const r=await receipt(s,key);
      if(!r || !s.actorId.equals(r.actorId)) throw new NotFoundException();
      return receiptOf(r);
    });
  }

  activity(actor:Actor,id:string,query:unknown) {
    closed(query,['cursor','limit']);
    const limit=pageSize(query.limit,true);
    return this.repo.run(actor,'read',async s=>{
      const r=await this.repo.require(s,id);
      const ctx=[...identity(s),'activity',id,limit];
      const anchor=decodeCursor(purpose,s.keys.cursor,ctx,query.cursor);
      const filter:mongo.Document={tenantId:s.tenantId,domain:'products',targetType:'product',targetId:r._id,
        action:{$in:Object.keys(productEvents)}};
      if(anchor) {
        const occurredAt=new Date(anchor[1]);
        filter.$or=[{occurredAt:{$lt:occurredAt}},{occurredAt,_id:{$lt:new Types.ObjectId(anchor[0])}}];
      }
      // The 007 activity index is generic by domain and target type.
      const rows=await s.db.collection('auditLogs').find(filter,{session:s.session,hint:'cm007_activity',
        projection:{action:1,actorId:1,occurredAt:1,productVersion:1,changedFields:1,importId:1}})
        .sort({occurredAt:-1,_id:-1}).limit(limit+1).toArray();
      const page=rows.slice(0,limit), last=page.at(-1);
      return {items:page.map(e=>({action:e.action,actorId:String(e.actorId),occurredAt:e.occurredAt,version:e.productVersion,
        ...(e.importId?{importId:String(e.importId)}:{}),changedFields:e.changedFields})),
        nextCursor:rows.length>limit && last?encodeCursor(purpose,s.keys.cursor,ctx,[String(last._id),last.occurredAt.toISOString()]):undefined};
    });
  }
}
