import { Injectable, NotFoundException } from '@nestjs/common';
import { mongo, Types } from 'mongoose';
import { ProductConflict } from '../../common/http';
import { Row } from './product.repository';

type Context={db:mongo.Db;session:mongo.ClientSession;tenantId:Types.ObjectId};
const projection={name:1,sku:1,type:1,unit:1,category:1,active:1,version:1,lowStockThreshold:1,indicativePurchaseCost:1};

// The only Products surface available to Inventory. The caller has already authorized the scope.
@Injectable()
export class ProductStock {
  async require({db,session,tenantId}:Context,id:string) {
    const row=await db.collection<Row>('products').findOne({tenantId,_id:new Types.ObjectId(id)},{session,projection});
    if(!row) throw new NotFoundException();
    return row;
  }

  // A real write is required. MongoDB ignores an update that changes nothing, which would let an archive race.
  async reserve({db,session,tenantId}:Context,row:Row) {
    const result=await db.collection('products').updateOne({tenantId,_id:row._id,active:true,version:row.version},
      {$inc:{stockFence:1}},{session});
    if(result.matchedCount!==1) throw new ProductConflict('PRODUCT_STATE_CONFLICT');
  }

  // Billing lines need the printed details too. Every product must belong to this business.
  async many({db,session,tenantId}:Context,ids:string[]) {
    const rows=ids.length?await db.collection<Row>('products').find({tenantId,_id:{$in:ids.map(id=>new Types.ObjectId(id))}},
      {session,projection:{name:1,sku:1,type:1,unit:1,hsnSac:1,active:1,version:1}}).toArray():[];
    if(rows.length!==ids.length) throw new NotFoundException();
    return new Map(rows.map(r=>[String(r._id),r]));
  }

  // One ordered bulk write in ID order. Removing stock for a cancelled bill does not need active products.
  async reserveAll({db,session,tenantId}:Context,rows:Row[],requireActive:boolean) {
    if(!rows.length) return;
    const ordered=[...rows].sort((a,b)=>String(a._id)<String(b._id)?-1:1);
    const result=await db.collection('products').bulkWrite(ordered.map(({_id,version})=>({updateOne:{
      filter:{tenantId,_id,version,...(requireActive?{active:true}:{})},update:{$inc:{stockFence:1}}}})),{session,ordered:true});
    if(result.matchedCount!==rows.length) throw new ProductConflict('PRODUCT_STATE_CONFLICT');
  }

  async names({db,session,tenantId}:Context,ids:Types.ObjectId[]) {
    const rows=ids.length?await db.collection<Row>('products').find({tenantId,_id:{$in:ids}},
      {session,projection:{name:1,sku:1,unit:1}}).toArray():[];
    return new Map(rows.map(r=>[String(r._id),{sku:r.sku,name:r.name,unit:r.unit}]));
  }
}
