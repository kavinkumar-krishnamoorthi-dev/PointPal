import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigType } from '@nestjs/config';
import { InjectConnection } from '@nestjs/mongoose';
import { Connection, mongo, Types } from 'mongoose';
import { AuthenticatedContext, authenticatedContext, Permission, requirePermissions, requireBusinessOnboarding } from '../../common/authorization-policy';
import { DatabaseUnavailable } from '../../common/failure-diagnostics';
import { oid, valid } from '../../common/record-input';
import { pointpalConfig } from '../../config/provider';
import { Transactions } from '../../database/database.module';
import { assertTerminal, readiness } from '../../database/migrations/incremental/schema-version';
import { toProduct } from '../../database/product-schema';
import { stockQuantities } from '../inventory/stock-read';
import { SessionService } from '../auth/session.service';
import { fields } from './product.dto';

export type Actor=AuthenticatedContext;
export type Row={
  _id:Types.ObjectId; tenantId:Types.ObjectId; version:number; active:boolean; name:string; nameKey:string; sku:string;
  skuNormalized:string; type:string; unit:string; category?:string; categoryKey?:string; barcode?:string;
  retailPrice:Types.Decimal128; wholesalePrice?:Types.Decimal128; indicativePurchaseCost?:Types.Decimal128;
  lowStockThreshold?:Types.Decimal128; priceMode?:string; hsnSac?:string; taxCategoryId?:Types.ObjectId;
  createdAt:Date; updatedAt:Date; archivedAt?:Date;
};
export type Scope={
  db:mongo.Db; actor:Actor; session:mongo.ClientSession; tenantId:Types.ObjectId; outletId:Types.ObjectId;
  actorId:Types.ObjectId; stock:boolean;
  keys:NonNullable<ConfigType<typeof pointpalConfig>['products']>;
};
export const identity=(s:Scope)=>[s.actor.tenantId,s.actor.userId];
const projection=Object.fromEntries([...fields,'tenantId','version','active','createdAt','updatedAt',
  'archivedAt','nameKey','skuNormalized','categoryKey'].map(k=>[k,1]));

@Injectable()
export class ProductRepository {
  constructor(@InjectConnection() private readonly connection:Connection,
    @Inject(pointpalConfig.KEY) private readonly config:ConfigType<typeof pointpalConfig>,
    private readonly transactions:Transactions,private readonly sessions:SessionService) {}

  private async ready() {
    const db=this.connection.db, keys=this.config.products;
    if(!db || !keys || this.connection.readyState!==1) throw new DatabaseUnavailable();
    let version:number;
    try { version=await readiness(db); } catch { throw new DatabaseUnavailable(); }
    if(version<8) throw new DatabaseUnavailable();
    return {db,keys,version};
  }

  async run<T>(actor:Actor,access:'write'|'read'|'both',work:(scope:Scope)=>Promise<T>,existing?:mongo.ClientSession) {
    const {db,keys,version}=await this.ready();
    const required=access==='write'?[Permission.ProductsWrite]:access==='read'?[Permission.ProductsRead]
      :[Permission.ProductsRead,Permission.ProductsWrite];
    const authorize=(context:Actor)=>{
      requirePermissions(context,{scope:'business',required});
      requireBusinessOnboarding(context);
    };
    const run=async(session:mongo.ClientSession)=>{
      authorize(actor);
      const principal=access==='write'?await this.sessions.authorizeWrite(actor,session)
        :(await this.sessions.authorizeCurrent(actor,session)).principal;
      const current=authenticatedContext(principal,actor.correlationId);
      authorize(current);
      try { await assertTerminal(db,session,version); } catch { throw new DatabaseUnavailable(); }
      return work({actor:current,db,keys,session,tenantId:new Types.ObjectId(current.tenantId),
        outletId:new Types.ObjectId(current.outletId),stock:version>=9,actorId:new Types.ObjectId(current.userId)});
    };
    return existing?run(existing):this.transactions.run(run);
  }

  async require({db,tenantId,session}:Scope,id:string) {
    const row=await db.collection<Row>('products').findOne({tenantId,_id:new Types.ObjectId(oid(id))},{session,projection});
    if(!row) throw new NotFoundException();
    return row;
  }

  // Return lines refer to an original document line, so invoices and purchases cover them.
  async used(s:Scope,productId:Types.ObjectId) {
    const {db,tenantId,session}=s;
    // From 009 every stock entry keeps a balance, and only its unique index stays fast as history grows.
    if(s.stock && (await stockQuantities(s,[productId])).size) return true;
    for(const [name,field] of [...(s.stock?[]:[['stockBalances','productId'],['stockMovements','productId'],['stockAdjustments','productId']]),
      ['invoices','lines.productId'],['purchases','lines.productId']]) {
      if(await db.collection(name).findOne({tenantId,[field]:productId},{session,projection:{_id:1}})) return true;
    }
    return false;
  }

  // Future callers must also touch each product in the same transaction before its first use.
  activeProducts(actor:Actor,ids:string[],session:mongo.ClientSession) {
    const wanted=[...new Set(ids.map(oid))];
    valid(wanted.length>=1 && wanted.length<=100);
    return this.run(actor,'read',async s=>{
      const rows=await s.db.collection<Row>('products').find({tenantId:s.tenantId,active:true,
        _id:{$in:wanted.map(id=>new Types.ObjectId(id))}},{session,projection}).toArray();
      if(rows.length!==wanted.length) throw new NotFoundException();
      return rows.map(row=>{
        const {indicativePurchaseCost,...product}=toProduct(row);
        return {id:String(row._id),version:row.version,...product};
      });
    },session);
  }
}
