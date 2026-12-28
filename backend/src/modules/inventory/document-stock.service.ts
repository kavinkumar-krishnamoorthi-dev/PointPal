import { Injectable } from '@nestjs/common';
import { mongo, Types } from 'mongoose';
import { InventoryConflict } from '../../common/http';
import { applyEntry, applyReceipt, average, Holding, Outcome, quantityPlaces, quantityText, scaled, valuePlaces, valueText } from './costing';
import type { Balance } from './inventory.repository';
import { StockScope } from './stock-read';

export type StockLine=Holding & {lineId:string;productId:string};
export type Removal=Holding & {productId:string};
type Held=Pick<Balance,'_id'|'productId'|'sequence'|'lastMovementDate'>&{holding:Holding};
export type Balances=Map<string,Held>;
type Step={lineId:string;productId:string;sequence:number;outcome:Outcome};
type Source={sourceId:Types.ObjectId;kind:'purchase'|'purchaseCancellation';businessDate:string;actorId:Types.ObjectId};

const decimal=(text:string)=>Types.Decimal128.fromString(text);
const byProduct=(a:{productId:string},b:{productId:string})=>a.productId<b.productId?-1:a.productId>b.productId?1:0;
export const describeStock=(h:Holding)=>({quantity:quantityText(h.quantity),averageCost:valueText(average(h)),value:valueText(h.value)});

// Lines apply in product and then line order, so the same bill always gives the same history.
export function planReceipt(lines:StockLine[],balances:Balances) {
  const steps:Step[]=[], refused:string[]=[], after=new Map<string,Holding>();
  for(const {lineId,productId,quantity,value} of [...lines].sort((a,b)=>byProduct(a,b)||Number(a.lineId)-Number(b.lineId))) {
    const held=balances.get(productId), before=after.get(productId)??held?.holding??{quantity:0n,value:0n};
    const outcome=applyReceipt(before,{quantity,value});
    if(outcome==='limit') { refused.push(lineId); continue; }
    const prior=steps.at(-1);
    steps.push({lineId,productId,outcome,sequence:(prior?.productId===productId?prior.sequence:held?.sequence??0)+1});
    after.set(productId,outcome.after);
  }
  return {steps,refused,after};
}
export function planRemoval(rows:Removal[],balances:Balances) {
  const steps:Step[]=[];
  for(const {productId,quantity} of [...rows].sort(byProduct)) {
    const held=balances.get(productId);
    const outcome=held?applyEntry(held.holding,{kind:'decrease',quantity}):'insufficient';
    if(!held || outcome==='insufficient' || outcome==='limit') return;
    steps.push({lineId:'1',productId,outcome,sequence:held.sequence+1});
  }
  return steps;
}

// The only stock surface available to billing documents. The caller has authorized the scope, reserved
// fiscal use and fenced every product in the same transaction.
@Injectable()
export class DocumentStock {
  async balances({db,session,tenantId,outletId}:StockScope,productIds:string[]):Promise<Balances> {
    const rows=productIds.length?await db.collection<Balance>('stockBalances').find({tenantId,outletId,
      productId:{$in:productIds.map(id=>new Types.ObjectId(id))}},{session}).toArray():[];
    return new Map(rows.map(({_id,productId,sequence,lastMovementDate,quantity,value})=>[String(productId),{_id,productId,sequence,
      lastMovementDate,holding:{quantity:scaled(String(quantity),quantityPlaces),value:scaled(String(value),valuePlaces)}}]));
  }

  async apply(s:StockScope,source:Source,steps:Step[],balances:Balances) {
    if(!steps.length) return;
    const {db,session,tenantId,outletId}=s, {sourceId,kind,businessDate,actorId}=source, now=new Date();
    const last=new Map(steps.map(step=>[step.productId,step]));
    const writes:mongo.AnyBulkWriteOperation[]=[], movements:mongo.Document[]=[];
    let known=0;
    for(const [id,{sequence,outcome:{after}}] of last) {
      const held=balances.get(id), scope={tenantId,outletId,productId:new Types.ObjectId(id)}, view=describeStock(after);
      if(held && businessDate<held.lastMovementDate) throw new InventoryConflict('STOCK_DATE_CONFLICT');
      const holding={quantity:decimal(view.quantity),value:decimal(view.value),averageCost:decimal(view.averageCost),
        lastMovementDate:businessDate,sequence,updatedAt:now};
      if(!held) writes.push({insertOne:{document:{...scope,...holding,createdAt:now}}});
      else {
        known++;
        writes.push({updateOne:{filter:{_id:held._id,...scope,sequence:held.sequence},update:{$set:holding}}});
      }
    }
    for(const {lineId,productId,sequence,outcome:{after,change}} of steps) movements.push({tenantId,outletId,
      productId:new Types.ObjectId(productId),sourceType:kind,sourceId,sourceLineId:lineId,kind,businessDate,sequence,
      deltaQty:decimal(quantityText(change.quantity)),deltaValue:decimal(valueText(change.value)),
      unitCost:decimal(valueText(change.unitCost)),quantityAfter:decimal(quantityText(after.quantity)),
      valueAfter:decimal(valueText(after.value)),actorId,createdAt:now});
    const result=await db.collection('stockBalances').bulkWrite(writes,{session,ordered:true});
    if(result.matchedCount!==known || result.insertedCount!==writes.length-known) throw new InventoryConflict('STALE_VERSION');
    await db.collection('stockMovements').insertMany(movements,{session,ordered:true});
  }
}
