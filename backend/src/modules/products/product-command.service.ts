import { Injectable } from '@nestjs/common';
import { mongo, Types } from 'mongoose';
import { DatabaseUnavailable } from '../../common/failure-diagnostics';
import { ProductConflict } from '../../common/http';
import { check } from '../../common/record-input';
import { confirmation, confirmed, digest, same } from '../../common/record-security';
import { toProduct, toStorage } from '../../database/product-schema';
import { stockQuantities } from '../inventory/stock-read';
import { ProductTax } from '../settings/product-tax.service';
import { Command, derived, fields, merged, Product, sellerRules } from './product.dto';
import { receipt, receiptOf } from './product-query.service';
import { Actor, identity, ProductRepository, Row, Scope } from './product.repository';

// Keep the same canonical method and target for review, commit and receipt replay.
function intent(cmd:Command) {
  const suffix=cmd.id?'/'+cmd.id+(cmd.operation==='update'?'':'/'+cmd.operation):'';
  return [cmd.operation==='update'?'PATCH':'POST','/api/v1/products'+suffix,cmd];
}
function requestHash(s:Scope,kid:string,cmd:Command,proof?:string) {
  const key=s.keys.receipts.keys.get(kid);
  if(!key) throw new DatabaseUnavailable();
  return digest(key,['products.v1',...identity(s),intent(cmd),proof??null]);
}
async function barcodeMatches(s:Scope,barcode:string,current?:Row) {
  const rows:Row[]=[];
  for(const active of [true,false]) {
    rows.push(...await s.db.collection<Row>('products').find({tenantId:s.tenantId,active,barcode,
      ...(current?{_id:{$ne:current._id}}:{})},{session:s.session,hint:'pm008_barcode',projection:{name:1,sku:1,active:1,version:1}})
      .sort({_id:1}).limit(11).toArray());
  }
  return rows.map(r=>({id:String(r._id),name:r.name,sku:r.sku,active:r.active,version:r.version}))
    .sort((a,b)=>a.id.localeCompare(b.id));
}

@Injectable()
export class ProductCommandService {
  constructor(private readonly repo:ProductRepository,private readonly tax:ProductTax) {}

  private async prepare(s:Scope,cmd:Command,key:string) {
    const {db,session,tenantId}=s, {operation,changes}=cmd;
    const current=cmd.id?await this.repo.require(s,cmd.id):undefined;
    if(current) {
      if(current.version!==cmd.version) throw new ProductConflict('STALE_VERSION');
      if(current.active===(operation==='restore') || current.version===Number.MAX_SAFE_INTEGER)
        throw new ProductConflict('PRODUCT_STATE_CONFLICT');
    }
    const before:Partial<Product>=current?toProduct(current):{};
    const next=merged(before,changes), keys=derived(next);
    const edited=fields.filter(k=>before[k]!==next[k]);
    const changed:string[]=operation==='update'?edited:[...edited,'active'];
    const seller=await this.tax.seller(s);
    if(operation==='create'||operation==='update') sellerRules(seller.registrationType,next,changes);
    if(next.taxCategoryId && next.taxCategoryId!==before.taxCategoryId) {
      const category=(await this.tax.describe(s,[new Types.ObjectId(next.taxCategoryId)])).get(next.taxCategoryId);
      check(category && category.status!=='retired','taxCategoryId',422);
    }
    if(current && (edited.includes('type')||edited.includes('unit')) && await this.repo.used(s,current._id))
      throw new ProductConflict('PRODUCT_IN_USE');
    if(operation==='archive' && s.stock && ((await stockQuantities(s,[current!._id])).get(cmd.id!)??'0')!=='0')
      throw new ProductConflict('PRODUCT_HAS_STOCK');
    if(keys.skuNormalized!==current?.skuNormalized && await db.collection('products').findOne(
      {tenantId,skuNormalized:keys.skuNormalized,...(current?{_id:{$ne:current._id}}:{})},{session,projection:{_id:1}}))
      throw new ProductConflict('PRODUCT_SKU_EXISTS');
    const compare=next.barcode && (operation==='create'||operation==='restore'||edited.includes('barcode'));
    const all=compare?await barcodeMatches(s,next.barcode!,current):[], top=all.slice(0,10);
    const level=top.length?'warning' as const:'none' as const;
    const review={level,matches:top.map(({version,...match})=>match),more:all.length>10};
    const binding=[...identity(s),key,intent(cmd),next,level,review.more,top.map(r=>[r.id,r.version])];
    return {current,next,keys,changed,review,binding,seller};
  }

  review(actor:Actor,key:string,cmd:Command) {
    return this.repo.run(actor,'both',async s=>{
      if(await receipt(s,key)) throw new ProductConflict('IDEMPOTENCY_CONFLICT');
      const {review,binding}=await this.prepare(s,cmd,key);
      if(review.level==='none') return review;
      const expiry=Date.now()+300000;
      return {...review,confirmation:confirmation(s.keys.review,binding,expiry),expiresAt:new Date(expiry)};
    });
  }

  private async prior(s:Scope,key:string,cmd:Command,proof?:string) {
    const row=await receipt(s,key);
    if(!row) return;
    if(!s.actorId.equals(row.actorId)||!same(row.requestHash,requestHash(s,row.digestKeyId,cmd,proof)))
      throw new ProductConflict('IDEMPOTENCY_CONFLICT');
    return receiptOf(row);
  }

  private async commit(s:Scope,key:string,cmd:Command,proof?:string) {
    const replay=await this.prior(s,key,cmd,proof);
    if(replay) return replay;
    const {current,next,keys,changed,review,binding,seller}=await this.prepare(s,cmd,key);
    if(review.level==='none'?proof!==undefined:!proof||!confirmed(s.keys.review,binding,proof))
      throw new ProductConflict('DUPLICATE_REVIEW_REQUIRED');
    const {tenantId,actorId,db,session}=s;
    const now=new Date(), targetId=current?._id??new Types.ObjectId();
    const version=(current?.version??0)+(changed.length?1:0);
    if(changed.length) {
      const products=db.collection('products'), metadata={updatedBy:actorId,updatedAt:now};
      if(changed.includes('taxCategoryId')||changed.includes('priceMode')) await this.tax.reserve(s,seller);
      const values:mongo.Document={...toStorage(next),...keys};
      if(!current) {
        await products.insertOne({_id:targetId,tenantId,...values,...metadata,
          createdAt:now,createdBy:actorId,version,active:true},{session});
      } else {
        const set:mongo.Document={...metadata},unset:mongo.Document={};
        if(cmd.operation==='archive') Object.assign(set,{active:false,archivedAt:now,archivedBy:actorId});
        else if(cmd.operation==='restore') {
          set.active=true;
          Object.assign(unset,{archivedAt:'',archivedBy:''});
        } else for(const k of [...fields,'nameKey','skuNormalized','categoryKey']) {
          // Remove cleared fields. A stored null tax category would keep the registration lock.
          if(values[k]===undefined) unset[k]='';
          else set[k]=values[k];
        }
        const result=await products.updateOne({_id:targetId,tenantId,active:current.active,version:current.version},
          {$set:set,$unset:unset,$inc:{version:1}},{session});
        if(result.matchedCount!==1) throw new ProductConflict('STALE_VERSION');
      }
      const base={tenantId,actorId,domain:'products',targetType:'product',targetId,productVersion:version,
        correlationId:s.actor.correlationId,createdAt:now,occurredAt:now};
      const events=[{...base,action:'product.'+cmd.operation,changedFields:changed}];
      if(proof) events.push({...base,action:'product.duplicateOverride',changedFields:['duplicateOverride']});
      await db.collection('auditLogs').insertMany(events,{session});
    }
    const kid=s.keys.receipts.active;
    const record={tenantId,actorId,operation:'products.v1',key,requestHash:requestHash(s,kid,cmd,proof),
      digestKeyId:kid,resultId:targetId,productVersion:version,responseCode:current?200:201,changed:!!changed.length,createdAt:now};
    await db.collection('idempotencyKeys').insertOne(record,{session});
    return receiptOf(record);
  }

  async execute(actor:Actor,key:string,cmd:Command,proof?:string) {
    try {
      return await this.repo.run(actor,'write',s=>this.commit(s,key,cmd,proof));
    } catch(error) {
      if(!(error instanceof mongo.MongoServerError) || error.code!==11000) throw error;
      // Two unique indexes can fail here. Only the receipt index means a repeated request.
      if(error.keyPattern?.skuNormalized) throw new ProductConflict('PRODUCT_SKU_EXISTS');
      return this.repo.run(actor,'write',async s=>{
        const prior=await this.prior(s,key,cmd,proof);
        if(!prior) throw error;
        return prior;
      });
    }
  }
}
