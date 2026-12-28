import { Injectable } from '@nestjs/common';
import { mongo, Types } from 'mongoose';
import { DatabaseUnavailable } from '../../common/failure-diagnostics';
import { safeAddress } from './profile.service';
import { Address } from './settings.dto';

type Context={db:mongo.Db;session:mongo.ClientSession;tenantId:Types.ObjectId;outletId:Types.ObjectId};
type Business={legalName:string;registrationType:string;gstin?:string;stateCode?:string;address?:Address;phone?:string};
const present=<T extends object>(value:T)=>Object.fromEntries(Object.entries(value).filter(([,v])=>v!==undefined && v!==null)) as T;

// The business as a document prints it. Purchases copies this into each posted bill.
@Injectable()
export class ShopDetails {
  async read({db,session,tenantId,outletId}:Context) {
    const business=await db.collection<Business>('settings').findOne({tenantId},{session,
      projection:{_id:0,legalName:1,registrationType:1,gstin:1,stateCode:1,address:1,phone:1}});
    const outlet=await db.collection<{address?:Address}>('outlets').findOne({tenantId,_id:outletId},{session,projection:{'address.stateCode':1}});
    const stateCode=outlet?.address?.stateCode;
    if(!business || !stateCode) throw new DatabaseUnavailable();
    const {phone,address}=business, digits=phone?.replace(/[^0-9]/g,'').length??0;
    // An older profile may hold a phone that a bill copy cannot store. Leave it out instead of refusing the bill.
    const usable=phone && digits>=7 && digits<=15 && /^\+?[0-9][0-9 ().-]*$/.test(phone);
    return {placeOfSupply:stateCode,party:present({legalName:business.legalName,registrationType:business.registrationType,
      gstin:business.gstin,stateCode:business.stateCode,address:address && present(safeAddress(address)),
      phone:usable?phone:undefined})};
  }
}
