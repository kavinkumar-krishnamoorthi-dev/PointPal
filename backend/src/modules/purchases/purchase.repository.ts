import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigType } from '@nestjs/config';
import { InjectConnection } from '@nestjs/mongoose';
import { Connection, mongo, Types } from 'mongoose';
import { AuthenticatedContext, authenticatedContext, PermissionId, requireBusinessOnboarding, requirePermissions } from '../../common/authorization-policy';
import { DatabaseUnavailable } from '../../common/failure-diagnostics';
import { pointpalConfig } from '../../config/provider';
import { Transactions } from '../../database/database.module';
import { assertTerminal, readiness } from '../../database/migrations/incremental/schema-version';
import { SessionService } from '../auth/session.service';
import { DraftLine, Entered, fiscalYear, minor, numberKey, paise, Treatment } from './purchase.dto';

export type Actor=AuthenticatedContext;
export type Row={
  _id:Types.ObjectId; tenantId:Types.ObjectId; outletId:Types.ObjectId; supplierId:Types.ObjectId; supplierBillNumber:string;
  billNumberNormalized:string; fiscalYear:string; businessDate:string; receivedDate:string; dueDate?:string;
  status:'draft'|'posted'|'cancelled'; priceMode:Entered['priceMode']; lines:mongo.Document[]; billDiscountMinor?:number; roundOffMinor?:number;
  supplier?:mongo.Document; buyer?:mongo.Document; placeOfSupply?:string; totals?:mongo.Document; cancellation?:mongo.Document;
  postedAt?:Date; version:number; createdAt:Date; updatedAt:Date;
};
export type OwedRow={
  _id:Types.ObjectId; sourceId:Types.ObjectId; originalMinor:number; adjustedMinor:number; settledMinor:number; outstandingMinor:number;
  open:boolean; dueDate?:string; lastEventDate:string; version:number;
};
export type Scope={
  db:mongo.Db; actor:Actor; session:mongo.ClientSession; tenantId:Types.ObjectId; outletId:Types.ObjectId; actorId:Types.ObjectId;
  keys:NonNullable<ConfigType<typeof pointpalConfig>['purchases']>;
};
export const identity=(s:Scope)=>[s.actor.tenantId,s.actor.outletId,s.actor.userId];
const decimal=(text:string)=>Types.Decimal128.fromString(text);

// Stored drafts and commands describe the same entered values, so an unchanged save can be recognized.
export function enteredOf(row:Row):Entered {
  return {supplierId:String(row.supplierId),billNumber:row.supplierBillNumber,billDate:row.businessDate,receivedDate:row.receivedDate,
    ...(row.dueDate===undefined?{}:{dueDate:row.dueDate}),priceMode:row.priceMode,
    lines:row.lines.map((l):DraftLine=>({lineId:l.lineId,productId:String(l.productId),quantity:String(l.quantity),unitPrice:String(l.unitPrice),
      ...(l.discountMinor===undefined?{}:{discountMinor:minor(l.discountMinor)}),
      ...(l.gst===undefined?{}:{gst:{treatment:l.gst.treatment as Treatment,...(l.gst.rate===undefined?{}:{rate:String(l.gst.rate)}),
        ...(l.gst.claimable===undefined?{}:{claimable:l.gst.claimable as boolean})}})})),
    ...(row.billDiscountMinor===undefined?{}:{billDiscountMinor:minor(row.billDiscountMinor)}),
    ...(row.roundOffMinor===undefined?{}:{roundOffMinor:minor(row.roundOffMinor)})};
}
export function storedLine({lineId,productId,quantity,unitPrice,discountMinor,gst}:DraftLine) {
  return {lineId,productId:new Types.ObjectId(productId),quantity:decimal(quantity),unitPrice:decimal(unitPrice),
    ...(discountMinor===undefined?{}:{discountMinor:paise(discountMinor)}),
    ...(gst===undefined?{}:{gst:{treatment:gst.treatment,...(gst.rate===undefined?{}:{rate:decimal(gst.rate)}),
      ...(gst.claimable===undefined?{}:{claimable:gst.claimable})}})};
}
export function storedDraft(input:Entered) {
  return {supplierId:new Types.ObjectId(input.supplierId),supplierBillNumber:input.billNumber,billNumberNormalized:numberKey(input.billNumber),
    fiscalYear:fiscalYear(input.billDate),businessDate:input.billDate,receivedDate:input.receivedDate,priceMode:input.priceMode,
    lines:input.lines.map(storedLine),dueDate:input.dueDate,
    billDiscountMinor:input.billDiscountMinor===undefined?undefined:paise(input.billDiscountMinor),
    roundOffMinor:input.roundOffMinor===undefined?undefined:paise(input.roundOffMinor)};
}

@Injectable()
export class PurchaseRepository {
  constructor(@InjectConnection() private readonly connection:Connection,
    @Inject(pointpalConfig.KEY) private readonly config:ConfigType<typeof pointpalConfig>,
    private readonly transactions:Transactions,private readonly sessions:SessionService) {}

  async run<T>(actor:Actor,required:PermissionId[],write:boolean,work:(scope:Scope)=>Promise<T>) {
    const db=this.connection.db, keys=this.config.purchases;
    if(!db || !keys || this.connection.readyState!==1) throw new DatabaseUnavailable();
    let version:number;
    try { version=await readiness(db); } catch { throw new DatabaseUnavailable(); }
    if(version<10) throw new DatabaseUnavailable();
    const authorize=(context:Actor)=>{
      requirePermissions(context,{scope:'business',required});
      requireBusinessOnboarding(context);
    };
    return this.transactions.run(async session=>{
      authorize(actor);
      const principal=write?await this.sessions.authorizeWrite(actor,session)
        :(await this.sessions.authorizeCurrent(actor,session)).principal;
      const current=authenticatedContext(principal,actor.correlationId);
      authorize(current);
      try { await assertTerminal(db,session,version); } catch { throw new DatabaseUnavailable(); }
      return work({actor:current,db,keys,session,tenantId:new Types.ObjectId(current.tenantId),
        outletId:new Types.ObjectId(current.outletId),actorId:new Types.ObjectId(current.userId)});
    });
  }

  async require({db,session,tenantId,outletId}:Scope,id:Types.ObjectId|string) {
    const row=await db.collection<Row>('purchases').findOne({tenantId,outletId,_id:new Types.ObjectId(id)},{session});
    if(!row) throw new NotFoundException();
    return row;
  }

  async balances({db,session,tenantId,outletId}:Scope,ids:Types.ObjectId[]) {
    const rows=ids.length?await db.collection<OwedRow>('documentBalances').find({tenantId,outletId,sourceType:'purchase',sourceId:{$in:ids}},
      {session,hint:'tenantId_1_sourceType_1_sourceId_1'}).toArray():[];
    return new Map(rows.map(r=>[String(r.sourceId),r]));
  }

  async balance(s:Scope,id:Types.ObjectId) {
    const row=(await this.balances(s,[id])).get(String(id));
    // Posting writes both rows together, so a missing balance is damage and never a normal state.
    if(!row) throw new DatabaseUnavailable();
    return row;
  }
}
