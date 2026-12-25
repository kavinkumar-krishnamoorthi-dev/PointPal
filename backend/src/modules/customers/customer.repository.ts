import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigType } from '@nestjs/config';
import { InjectConnection } from '@nestjs/mongoose';
import { Connection, mongo, Types } from 'mongoose';
import { AuthenticatedContext, authenticatedContext, Permission, requirePermissions, requireBusinessOnboarding } from '../../common/authorization-policy';
import { DatabaseUnavailable } from '../../common/failure-diagnostics';
import { pointpalConfig } from '../../config/provider';
import { Transactions } from '../../database/database.module';
import { assertTerminal, readiness } from '../../database/migrations/incremental/schema-version';
import { SessionService } from '../auth/session.service';
import { CustomerDefaults } from '../settings/customer-defaults.service';
import { fields, oid, Profile, writable } from './customer.dto';

export type Actor=AuthenticatedContext;
export type Row=Profile & {
  _id:mongo.ObjectId; tenantId:mongo.ObjectId; version:number; active:boolean; phoneKey?:string;
  emailKey?:string; nameKey:string; archivedAt?:Date; createdAt:Date; updatedAt:Date;
};
export type Scope={
  db:mongo.Db; actor:Actor; session:mongo.ClientSession; tenantId:Types.ObjectId; actorId:Types.ObjectId;
  keys:NonNullable<ConfigType<typeof pointpalConfig>['customers']>;
};
export const identity=(s:Scope)=>[s.actor.tenantId,s.actor.userId];
export const profileOf=(row:Row)=>Object.fromEntries(fields.filter(k=>row[k]!==undefined).map(k=>[k,row[k]])) as Profile;
export function hints(row:Pick<Row,'phoneKey'|'gstin'>) {
  return {...(row.phoneKey?{phoneHint:'••••'+row.phoneKey.slice(-4)}:{}),
    ...(row.gstin?{gstinHint:'••••'+row.gstin.slice(-4)}:{})};
}
const projection=Object.fromEntries([...fields,'tenantId','version','active','createdAt','updatedAt',
  'archivedAt','nameKey','phoneKey','emailKey'].map(k=>[k,1]));

@Injectable()
export class CustomerRepository {
  constructor(@InjectConnection() private readonly connection:Connection,
    @Inject(pointpalConfig.KEY) private readonly config:ConfigType<typeof pointpalConfig>,
    private readonly transactions:Transactions,private readonly sessions:SessionService,private readonly defaults:CustomerDefaults) {}

  private async ready() {
    const db=this.connection.db, keys=this.config.customers;
    if(!db || !keys || this.connection.readyState!==1) throw new DatabaseUnavailable();
    let version:number;
    try { version=await readiness(db); } catch { throw new DatabaseUnavailable(); }
    if(version<7) throw new DatabaseUnavailable();
    return {db,keys,version};
  }

  private async authorize(actor:Actor,access:'write'|'read'|'both',session:mongo.ClientSession,db:mongo.Db,version:number) {
    const required=access==='write'?[Permission.CustomersWrite]:access==='read'?[Permission.CustomersRead]
      :[Permission.CustomersRead,Permission.CustomersWrite];
    requirePermissions(actor,{scope:'business',required});
    requireBusinessOnboarding(actor);
    const principal=access==='write'?await this.sessions.authorizeWrite(actor,session):
      (await this.sessions.authorizeCurrent(actor,session)).principal;
    const current=authenticatedContext(principal,actor.correlationId);
    requirePermissions(current,{scope:'business',required});
    requireBusinessOnboarding(current);
    try { await assertTerminal(db,session,version); } catch { throw new DatabaseUnavailable(); }
    return current;
  }

  async run<T>(actor:Actor,access:'write'|'read'|'both',work:(scope:Scope)=>Promise<T>,existing?:mongo.ClientSession) {
    const {db,keys,version}=await this.ready();
    const run=async(session:mongo.ClientSession)=>{
      const current=await this.authorize(actor,access,session,db,version);
      return work({actor:current,db,keys,session,tenantId:new Types.ObjectId(current.tenantId),actorId:new Types.ObjectId(current.userId)});
    };
    return existing?run(existing):this.transactions.run(run);
  }

  tier({db,session,tenantId}:Scope) { return this.defaults.tier(db,session,tenantId); }

  async require({db,tenantId,session}:Scope,id:string,activeOnly=false) {
    const row=await db.collection<Row>('customers').findOne({tenantId,_id:new Types.ObjectId(oid(id)),
      ...(activeOnly?{active:true}:{})},{session,projection});
    if(!row) throw new NotFoundException();
    return row;
  }

  // Future callers retain the issuing transaction and must serialize issuance with concurrent edits.
  activeBuyer(actor:Actor,id:string,session:mongo.ClientSession) {
    return this.run(actor,'read',async s=>{
      const row=await this.require(s,id,true);
      writable(row);
      return {id:String(row._id),name:row.name,version:row.version,registrationType:row.registrationType,
        gstin:row.gstin,stateCode:row.stateCode,billingAddress:row.billingAddress,shippingAddress:row.shippingAddress,
        phone:row.phone,creditDays:row.creditDays,preferredPriceTier:row.preferredPriceTier};
    },session);
  }
}
