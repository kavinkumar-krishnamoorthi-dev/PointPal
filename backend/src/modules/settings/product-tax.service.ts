import { Injectable } from '@nestjs/common';
import { mongo, Types } from 'mongoose';
import { DatabaseUnavailable } from '../../common/failure-diagnostics';
import { FiscalScope, reserveFiscalUse } from './fiscal-use';
import { indiaDay, lifecycle } from './tax-rate.service';
import { percentage } from './tax-rate.dto';

type Context={db:mongo.Db;session:mongo.ClientSession;tenantId:Types.ObjectId};
export type ProductSeller=FiscalScope['seller'] & {registrationType:'regular'|'unregistered';priceMode?:'inclusive'|'exclusive'};
type Rate={categoryId:Types.ObjectId;categoryName:string;treatment:string;rate:Types.Decimal128;effectiveFrom:string;effectiveTo?:string};
export type TaxCategory={id:string;name:string;status:'active'|'scheduled'|'retired';treatment?:string;rate?:string};

// The only Settings surface available to Products and Inventory. Never return GSTIN, addresses or payment data.
@Injectable()
export class ProductTax {
  async seller({db,session,tenantId}:Context):Promise<ProductSeller> {
    const row=await db.collection<ProductSeller>('settings').findOne({tenantId},{session,projection:{version:1,
      registrationType:1,priceMode:1,registrationRevision:1,fiscalFence:1,firstFiscalUseAt:1}});
    if(row?.registrationType!=='regular' && row?.registrationType!=='unregistered') throw new DatabaseUnavailable();
    return row;
  }

  // Serialize with registration and rate changes. A stock entry also records first financial use.
  reserve(context:Context,seller:ProductSeller,consume=false) {
    return reserveFiscalUse({...context,seller},
      {version:seller.version,registrationRevision:seller.registrationRevision??1,consume});
  }

  async describe({db,session,tenantId}:Context,ids:Types.ObjectId[]) {
    const result=new Map<string,TaxCategory>();
    if(!ids.length) return result;
    const today=indiaDay();
    const rows=await db.collection<Rate>('taxRates').find({tenantId,categoryId:{$in:ids}},{session,
      projection:{categoryId:1,categoryName:1,treatment:1,rate:1,effectiveFrom:1,effectiveTo:1}})
      .sort({categoryId:1,effectiveFrom:1}).toArray();
    for(const row of rows) {
      const id=String(row.categoryId), state=lifecycle(row,today), known=result.get(id);
      if(state==='active') result.set(id,{id,name:row.categoryName,status:state,treatment:row.treatment,rate:percentage(row.rate.toString())});
      else if(!known || (known.status==='retired' && state==='scheduled'))
        result.set(id,{id,name:row.categoryName,status:state==='scheduled'?state:'retired'});
    }
    return result;
  }

  async assignable(context:Context,limit:number) {
    const {db,session,tenantId}=context;
    const rows=await db.collection<Rate>('taxRates').aggregate<{_id:Types.ObjectId}>([
      {$match:{tenantId,$or:[{effectiveTo:{$exists:false}},{effectiveTo:{$gt:indiaDay()}}]}},
      {$group:{_id:'$categoryId',name:{$first:'$categoryName'}}},
      {$sort:{name:1,_id:1}},{$limit:limit+1},
    ],{session}).toArray();
    const known=await this.describe(context,rows.slice(0,limit).map(r=>r._id));
    return {items:rows.slice(0,limit).map(r=>known.get(String(r._id))!),more:rows.length>limit};
  }
}
