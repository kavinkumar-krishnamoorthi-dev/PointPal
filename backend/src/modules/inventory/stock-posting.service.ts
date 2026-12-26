import { Injectable } from '@nestjs/common';
import { Types } from 'mongoose';
import { InventoryConflict } from '../../common/http';
import { check } from '../../common/record-input';
import { ProductStock } from '../products/product-stock.service';
import { ProductTax } from '../settings/product-tax.service';
import { indiaDay } from '../settings/tax-rate.service';
import { applyEntry, average, Holding, quantityPlaces, quantityText, scaled, valuePlaces, valueText } from './costing';
import { Acknowledgement, StockCommand, wholeUnits } from './inventory.dto';
import { InventoryRepository, Scope } from './inventory.repository';

const decimal=(text:string)=>Types.Decimal128.fromString(text);
const describe=(h:Holding)=>({quantity:quantityText(h.quantity),averageCost:valueText(average(h)),value:valueText(h.value)});

@Injectable()
export class StockPosting {
  constructor(private readonly repo:InventoryRepository,private readonly products:ProductStock,private readonly tax:ProductTax) {}

  private async product(s:Scope,cmd:StockCommand) {
    const row=await this.products.require(s,cmd.productId);
    check(row.type==='goods','productId',422);
    if(!row.active) throw new InventoryConflict('PRODUCT_STATE_CONFLICT');
    check(!wholeUnits.includes(row.unit) || !cmd.quantity.includes('.'),'quantity',422);
    check(cmd.businessDate<=indiaDay(),'businessDate',422);
    return row;
  }

  private async evaluate(s:Scope,cmd:StockCommand,productId:Types.ObjectId) {
    const current=await this.repo.balance(s,productId);
    if(cmd.kind==='opening') {
      if(current) throw new InventoryConflict('STOCK_ALREADY_OPENED');
    } else {
      if(!current) throw new InventoryConflict('STOCK_NOT_RECORDED');
      if(current.sequence!==cmd.version) throw new InventoryConflict('STALE_VERSION');
      if(cmd.businessDate<current.lastMovementDate) throw new InventoryConflict('STOCK_DATE_CONFLICT');
    }
    const before=current?{quantity:scaled(String(current.quantity),quantityPlaces),value:scaled(String(current.value),valuePlaces)}:undefined;
    const result=applyEntry(before??{quantity:0n,value:0n},{kind:cmd.kind,quantity:scaled(cmd.quantity,quantityPlaces),
      unitCost:cmd.unitCost===undefined?undefined:scaled(cmd.unitCost,valuePlaces)});
    if(result==='insufficient') throw new InventoryConflict('STOCK_INSUFFICIENT');
    check(result!=='limit','quantity',422);
    const required:Acknowledgement[]=[];
    if(await this.repo.firstEntry(s)) required.push('registrationLock');
    if(cmd.unitCost==='0') required.push('zeroCost');
    const {after,change}=result;
    return {current,required,view:{version:current?.sequence??0,...(before?{before:describe(before)}:{}),
      change:{quantity:quantityText(change.quantity),value:valueText(change.value),unitCost:valueText(change.unitCost)},
      after:describe(after)}};
  }

  async preview(s:Scope,cmd:StockCommand) {
    const product=await this.product(s,cmd);
    const {view,required}=await this.evaluate(s,cmd,product._id);
    return {...view,required};
  }

  // Runs only inside the caller's transaction. Both reservations come first, so a competing
  // registration, archive, type or unit change conflicts instead of racing this entry.
  async post(s:Scope,cmd:StockCommand) {
    const product=await this.product(s,cmd), productId=product._id;
    await this.tax.reserve(s,await this.tax.seller(s),true);
    await this.products.reserve(s,product);
    const {current,required,view:{change,after}}=await this.evaluate(s,cmd,productId);
    if(required.some(a=>!cmd.acknowledge.includes(a))) throw new InventoryConflict('STOCK_CONFIRMATION_REQUIRED');
    const {db,session,tenantId,outletId,actorId}=s, now=new Date(), sequence=(current?.sequence??0)+1, sourceId=new Types.ObjectId();
    const scope={tenantId,outletId,productId}, {businessDate,reason,note}=cmd;
    const holding={quantity:decimal(after.quantity),value:decimal(after.value),averageCost:decimal(after.averageCost),
      lastMovementDate:businessDate,sequence,updatedAt:now};
    if(!current) await db.collection('stockBalances').insertOne({...scope,...holding,createdAt:now},{session});
    else {
      const result=await db.collection('stockBalances').updateOne({_id:current._id,...scope,sequence:current.sequence},{$set:holding},{session});
      if(result.matchedCount!==1) throw new InventoryConflict('STALE_VERSION');
    }
    await db.collection('stockAdjustments').insertOne({_id:sourceId,...scope,kind:cmd.kind,quantity:decimal(cmd.quantity),
      ...(cmd.unitCost===undefined?{}:{unitCost:decimal(cmd.unitCost)}),businessDate,...(reason?{reason}:{}),...(note?{note}:{}),
      actorId,createdAt:now},{session});
    await db.collection('stockMovements').insertOne({...scope,sourceType:'stockAdjustment',sourceId,sourceLineId:'1',
      kind:cmd.kind==='opening'?'opening':'adjustment',businessDate,sequence,deltaQty:decimal(change.quantity),
      deltaValue:decimal(change.value),unitCost:decimal(change.unitCost),quantityAfter:holding.quantity,valueAfter:holding.value,
      ...(reason?{reason}:{}),actorId,createdAt:now},{session});
    await db.collection('auditLogs').insertOne({tenantId,actorId,domain:'inventory',targetType:'stockAdjustment',targetId:sourceId,
      productId,stockSequence:sequence,action:'inventory.'+cmd.kind,changedFields:['stock'],correlationId:s.actor.correlationId,
      createdAt:now,occurredAt:now},{session});
    return {resultId:sourceId,productId,stockSequence:sequence};
  }
}
