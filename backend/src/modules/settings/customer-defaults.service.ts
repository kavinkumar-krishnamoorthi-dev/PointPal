import { Injectable } from '@nestjs/common';
import { mongo, Types } from 'mongoose';
import { DatabaseUnavailable } from '../../common/failure-diagnostics';

@Injectable()
export class CustomerDefaults {
  async tier(db:mongo.Db,session:mongo.ClientSession,tenantId:Types.ObjectId) {
    const row=await db.collection('settings').findOne({tenantId},{session,projection:{_id:0,defaultPriceTier:1}});
    const tier:unknown=row?.defaultPriceTier;
    if(tier!=='retail' && tier!=='wholesale') throw new DatabaseUnavailable();
    return tier;
  }
}
