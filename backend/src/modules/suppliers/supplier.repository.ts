import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigType } from '@nestjs/config';
import { InjectConnection } from '@nestjs/mongoose';
import { Connection, mongo, Types } from 'mongoose';
import { AuthenticatedContext, authenticatedContext, Permission, requireBusinessOnboarding, requirePermissions } from '../../common/authorization-policy';
import { DatabaseUnavailable } from '../../common/failure-diagnostics';
import { pointpalConfig } from '../../config/provider';
import { Transactions } from '../../database/database.module';
import { assertTerminal, readiness } from '../../database/migrations/incremental/schema-version';
import { SessionService } from '../auth/session.service';
import { fields, Profile } from './supplier.dto';

export type Actor=AuthenticatedContext;
export type Row=Profile & {
  _id:Types.ObjectId; tenantId:Types.ObjectId; version:number; active:boolean; nameKey:string; phoneKey?:string; emailKey?:string;
  archivedAt?:Date; createdAt:Date; updatedAt:Date;
};
export type Scope={
  db:mongo.Db; actor:Actor; session:mongo.ClientSession; tenantId:Types.ObjectId; outletId:Types.ObjectId; actorId:Types.ObjectId;
  keys:NonNullable<ConfigType<typeof pointpalConfig>['purchases']>;
};
export const identity=(s:Scope)=>[s.actor.tenantId,s.actor.outletId,s.actor.userId];
export const profileOf=(row:Row)=>Object.fromEntries(fields.filter(k=>row[k]!==undefined).map(k=>[k,row[k]])) as Profile;
const projection=Object.fromEntries([...fields,'version','active','createdAt','updatedAt','archivedAt',
  'nameKey','phoneKey','emailKey'].map(k=>[k,1]));

@Injectable()
export class SupplierRepository {
  constructor(@InjectConnection() private readonly connection:Connection,
    @Inject(pointpalConfig.KEY) private readonly config:ConfigType<typeof pointpalConfig>,
    private readonly transactions:Transactions,private readonly sessions:SessionService) {}

  async run<T>(actor:Actor,access:'write'|'read'|'both',work:(scope:Scope)=>Promise<T>) {
    const db=this.connection.db, keys=this.config.purchases;
    if(!db || !keys || this.connection.readyState!==1) throw new DatabaseUnavailable();
    let version:number;
    try { version=await readiness(db); } catch { throw new DatabaseUnavailable(); }
    if(version<10) throw new DatabaseUnavailable();
    const required=access==='write'?[Permission.SuppliersWrite]:access==='read'?[Permission.SuppliersRead]
      :[Permission.SuppliersRead,Permission.SuppliersWrite];
    const authorize=(context:Actor)=>{
      requirePermissions(context,{scope:'business',required});
      requireBusinessOnboarding(context);
    };
    return this.transactions.run(async session=>{
      authorize(actor);
      const principal=access==='write'?await this.sessions.authorizeWrite(actor,session)
        :(await this.sessions.authorizeCurrent(actor,session)).principal;
      const current=authenticatedContext(principal,actor.correlationId);
      authorize(current);
      try { await assertTerminal(db,session,version); } catch { throw new DatabaseUnavailable(); }
      return work({actor:current,db,keys,session,tenantId:new Types.ObjectId(current.tenantId),
        outletId:new Types.ObjectId(current.outletId),actorId:new Types.ObjectId(current.userId)});
    });
  }

  async require({db,tenantId,session}:Scope,id:string) {
    const row=await db.collection<Row>('suppliers').findOne({tenantId,_id:new Types.ObjectId(id)},{session,projection});
    if(!row) throw new NotFoundException();
    return row;
  }
}
