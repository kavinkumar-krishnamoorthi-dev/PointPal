import { mongo, Types } from 'mongoose';
import { indiaDay } from '../settings/tax-rate.service';

type Scope={db:mongo.Db;session:mongo.ClientSession;tenantId:Types.ObjectId;outletId:Types.ObjectId};
export type Owed={outstandingMinor:string;overdueMinor:string};
export const nothingOwed:Owed={outstandingMinor:'0',overdueMinor:'0'};
// The only purchase data available to Suppliers. Amounts leave as exact text, never as JavaScript numbers.
export async function amountsOwed({db,session,tenantId,outletId}:Scope,suppliers:Types.ObjectId[]) {
  const rows=suppliers.length?await db.collection('documentBalances').aggregate<{_id:Types.ObjectId}&Owed>([
    {$match:{tenantId,outletId,sourceType:'purchase',partyId:{$in:suppliers},open:true}},
    // A bill without a due date is never overdue. The due date itself is still on time.
    {$group:{_id:'$partyId',owed:{$sum:'$outstandingMinor'},late:{$sum:{$cond:[
      {$and:[{$eq:[{$type:'$dueDate'},'string']},{$lt:['$dueDate',indiaDay()]}]},'$outstandingMinor',mongo.Long.ZERO]}}}},
    {$project:{outstandingMinor:{$toString:'$owed'},overdueMinor:{$toString:'$late'}}},
  ],{session,hint:'pu010_party'}).toArray():[];
  return new Map(rows.map(({_id,...owed})=>[String(_id),owed]));
}
