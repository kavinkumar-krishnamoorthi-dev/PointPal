import { mongo } from 'mongoose';
import { decreaseReasons, increaseReasons } from '../../../modules/inventory/inventory.dto';
import { absent, common, date, decimal, exact, id, integer, optional, present, productValidators, request, shape, text } from './product-validators';

type Doc=mongo.Document;
const day=text(10,'^[0-9]{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12][0-9]|3[01])\\z');
const place={...common,outletId:id,productId:id};
const signed=(key:string,digits:number,places:number)=>({$expr:{$regexMatch:{input:{$toString:'$'+key},
  regex:`^(?!-0\\z)-?(?:0|[1-9][0-9]{0,${digits-1}})(?:\\.[0-9]{0,${places-1}}[1-9])?\\z`}}});
const compare=(op:string,a:unknown,b:unknown)=>({$expr:{[op]:[a,b]}});
const holding=(quantity:string,value:string)=>[exact(quantity,9,3),exact(value,15,6),
  {$or:[compare('$gt','$'+quantity,0),compare('$eq','$'+value,0)]}];
const reasons=[...new Set([...increaseReasons,...decreaseReasons])];

const stockBalances={$and:[
  {$jsonSchema:shape({...place,quantity:decimal,value:decimal,averageCost:decimal,lastMovementDate:day,sequence:integer(),updatedAt:date})},
  ...holding('quantity','value'),exact('averageCost',10,6),
  {$or:[compare('$gt','$quantity',0),compare('$eq','$averageCost',0)]},
  // The stored average is the exact ratio rounded to six places.
  compare('$lte',{$multiply:[2000000,{$abs:{$subtract:[{$multiply:['$averageCost','$quantity']},'$value']}}]},'$quantity'),
  compare('$lte','$createdAt','$updatedAt'),
]};
// Purchases and Sales add their own kinds in later migrations.
const stockMovements={$and:[
  {$jsonSchema:shape({...place,sourceType:{enum:['stockAdjustment']},sourceId:id,sourceLineId:{enum:['1']},
    kind:{enum:['opening','adjustment']},businessDate:day,sequence:integer(),deltaQty:decimal,deltaValue:decimal,unitCost:decimal,
    quantityAfter:decimal,valueAfter:decimal,reason:{enum:reasons},actorId:id},['reason'])},
  signed('deltaQty',9,3),signed('deltaValue',15,6),exact('unitCost',10,6),...holding('quantityAfter','valueAfter'),
  {$or:[
    {$and:[{kind:'opening',sequence:1,...absent('reason')},compare('$eq','$deltaQty','$quantityAfter'),compare('$eq','$deltaValue','$valueAfter')]},
    {$and:[{kind:'adjustment',sequence:{$gte:2},reason:{$in:[...increaseReasons]}},compare('$gt','$deltaQty',0),compare('$gte','$deltaValue',0)]},
    {$and:[{kind:'adjustment',sequence:{$gte:2},reason:{$in:[...decreaseReasons]}},compare('$lt','$deltaQty',0),compare('$lte','$deltaValue',0)]},
  ]},
]};
const stockAdjustments={$and:[
  {$jsonSchema:shape({...place,kind:{enum:['opening','increase','decrease']},quantity:decimal,unitCost:decimal,businessDate:day,
    reason:{enum:reasons},note:text(200),actorId:id},['unitCost','reason','note'])},
  exact('quantity',9,3),optional('unitCost',exact('unitCost',10,6)),
  {$or:[
    {$and:[{kind:'opening',...absent('reason'),...absent('unitCost')},compare('$eq','$quantity',0)]},
    {$and:[{kind:'opening',...absent('reason'),...present('unitCost')},compare('$gt','$quantity',0)]},
    {$and:[{kind:'increase',reason:{$in:[...increaseReasons]},...present('unitCost')},compare('$gt','$quantity',0)]},
    {$and:[{kind:'decrease',reason:{$in:[...decreaseReasons]},...absent('unitCost')},compare('$gt','$quantity',0)]},
  ]},
  {$or:[{reason:{$ne:'other'}},present('note')]},
]};
const [catalog,...rules]=productValidators.products.$and as Doc[];
const products={$and:[{$jsonSchema:{...catalog.$jsonSchema,
  properties:{...catalog.$jsonSchema.properties,stockFence:integer()}}},...rules]};
const event=shape({...common,actorId:id,targetId:id,productId:id,domain:{enum:['inventory']},targetType:{enum:['stockAdjustment']},
  action:{enum:['inventory.opening','inventory.increase','inventory.decrease']},occurredAt:date,stockSequence:integer(),
  correlationId:text(128),changedFields:{enum:[['stock']]}});
const auditLogs={$or:[
  {$and:[productValidators.auditLogs,{action:{$not:{$regex:'^inventory\\.'}},targetType:{$ne:'stockAdjustment'},
    ...absent('stockSequence')}]},
  {$jsonSchema:event},
]};
const receipt=shape({...request,operation:{enum:['inventory.v1']},responseCode:{...integer(),enum:[201]},productId:id,stockSequence:integer()});
const idempotencyKeys={$or:[productValidators.idempotencyKeys,{$jsonSchema:receipt}]};
export const inventoryValidators:Record<string,Doc>={stockBalances,stockMovements,stockAdjustments,products,auditLogs,idempotencyKeys};
