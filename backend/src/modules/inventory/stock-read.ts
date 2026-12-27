import { mongo, Types } from 'mongoose';

export type StockScope={db:mongo.Db;session:mongo.ClientSession;tenantId:Types.ObjectId;outletId:Types.ObjectId};
// The only stock surface available to Products. It never returns cost or value.
export async function stockQuantities({db,session,tenantId,outletId}:StockScope,ids:Types.ObjectId[]) {
  const rows=ids.length?await db.collection('stockBalances').find({tenantId,outletId,productId:{$in:ids}},
    {session,projection:{productId:1,quantity:1}}).toArray():[];
  return new Map(rows.map(r=>[String(r.productId),String(r.quantity)]));
}
