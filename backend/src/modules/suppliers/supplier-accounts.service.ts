import { Injectable, NotFoundException } from '@nestjs/common';
import { mongo, Types } from 'mongoose';
import { SupplierConflict } from '../../common/http';
import { Row } from './supplier.repository';

type Context={db:mongo.Db;session:mongo.ClientSession;tenantId:Types.ObjectId};
export type Account=Pick<Row,'_id'|'name'|'registrationType'|'gstin'|'stateCode'|'address'|'phone'|'active'|'version'>;
const projection={name:1,registrationType:1,gstin:1,stateCode:1,address:1,phone:1,active:1,version:1};

// The only Suppliers surface available to Purchases. The caller has already authorized the scope.
@Injectable()
export class SupplierAccounts {
  async require({db,session,tenantId}:Context,id:Types.ObjectId|string) {
    const row=await db.collection<Account>('suppliers').findOne({tenantId,_id:new Types.ObjectId(id)},{session,projection});
    if(!row) throw new NotFoundException();
    return row;
  }

  // A real write, so that a simultaneous edit or archive conflicts instead of racing the bill.
  async reserve({db,session,tenantId}:Context,row:Account) {
    const result=await db.collection('suppliers').updateOne({tenantId,_id:row._id,active:true,version:row.version},
      {$inc:{purchaseFence:1}},{session});
    if(result.matchedCount!==1) throw new SupplierConflict('SUPPLIER_STATE_CONFLICT');
  }

  async names({db,session,tenantId}:Context,ids:Types.ObjectId[]) {
    const rows=ids.length?await db.collection<Account>('suppliers').find({tenantId,_id:{$in:ids}},
      {session,projection:{name:1}}).toArray():[];
    return new Map(rows.map(r=>[String(r._id),r.name]));
  }
}
