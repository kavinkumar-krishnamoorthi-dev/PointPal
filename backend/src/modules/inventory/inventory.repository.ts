import { Inject, Injectable } from '@nestjs/common';
import { ConfigType } from '@nestjs/config';
import { InjectConnection } from '@nestjs/mongoose';
import { Connection, mongo, Types } from 'mongoose';
import { AuthenticatedContext, authenticatedContext, Permission, requireBusinessOnboarding, requirePermissions } from '../../common/authorization-policy';
import { DatabaseUnavailable } from '../../common/failure-diagnostics';
import { pointpalConfig } from '../../config/provider';
import { Transactions } from '../../database/database.module';
import { assertTerminal, readiness } from '../../database/migrations/incremental/schema-version';
import { SessionService } from '../auth/session.service';
import { StockScope } from './stock-read';

export type Actor=AuthenticatedContext;
export type Balance={
  _id:Types.ObjectId; tenantId:Types.ObjectId; outletId:Types.ObjectId; productId:Types.ObjectId; quantity:Types.Decimal128;
  value:Types.Decimal128; averageCost:Types.Decimal128; lastMovementDate:string; sequence:number;
};
export type Scope=StockScope & {
  actor:Actor; actorId:Types.ObjectId; keys:NonNullable<ConfigType<typeof pointpalConfig>['inventory']>;
};
export const identity=(s:Scope)=>[s.actor.tenantId,s.actor.outletId,s.actor.userId];

@Injectable()
export class InventoryRepository {
  constructor(@InjectConnection() private readonly connection:Connection,
    @Inject(pointpalConfig.KEY) private readonly config:ConfigType<typeof pointpalConfig>,
    private readonly transactions:Transactions,private readonly sessions:SessionService) {}

  async run<T>(actor:Actor,access:'write'|'read'|'both',work:(scope:Scope)=>Promise<T>) {
    const db=this.connection.db, keys=this.config.inventory;
    if(!db || !keys || this.connection.readyState!==1) throw new DatabaseUnavailable();
    let version:number;
    try { version=await readiness(db); } catch { throw new DatabaseUnavailable(); }
    if(version<9) throw new DatabaseUnavailable();
    const required=access==='write'?[Permission.InventoryAdjust]:access==='read'?[Permission.InventoryRead]
      :[Permission.InventoryRead,Permission.InventoryAdjust];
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

  balance({db,session,tenantId,outletId}:StockScope,productId:Types.ObjectId) {
    return db.collection<Balance>('stockBalances').findOne({tenantId,outletId,productId},{session});
  }

  // The first entry of the business permanently locks its GST registration.
  async firstEntry({db,session,tenantId}:StockScope) {
    return !await db.collection('stockMovements').findOne({tenantId},{session,projection:{_id:1}});
  }
}
