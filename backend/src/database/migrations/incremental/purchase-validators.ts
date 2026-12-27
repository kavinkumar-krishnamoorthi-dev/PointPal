import { mongo } from 'mongoose';
import { units } from '../../../modules/products/product.dto';
import { supplierEvents } from '../../supplier-schema';
import { customerShape } from './customer-validators';
import { inventoryValidators } from './inventory-validators';
import { absent, bool, common, date, decimal, id, integer, optional, present, request, shape, text } from './product-validators';

type Doc=mongo.Document;
const all=(rows:Doc[])=>({$and:rows});
const compare=(op:string,a:unknown,b:unknown)=>({$expr:{[op]:[a,b]}});
const day=text(10,'^[0-9]{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12][0-9]|3[01])\\z');
const most=999999999999999;
const money=(minimum=0,maximum=most)=>({bsonType:'long',minimum,maximum});
const pair=(a:string,b:string)=>({$or:[{...absent(a),...absent(b)},{...present(a),...present(b)}]});
const {name,nameKey,registrationType,gstin,stateCode,phone,phoneKey,email,emailKey,billingAddress:address,notes}=customerShape.properties;
const placed={...common,outletId:id};

const suppliers=all([
  {$jsonSchema:shape({...common,name,nameKey,registrationType,gstin,stateCode,phone,phoneKey,email,emailKey,address,
    paymentDays:integer(0,365),notes,purchaseFence:integer(),active:bool,archivedAt:date,archivedBy:id,version:integer(),
    updatedAt:date,createdBy:id,updatedBy:id},
  ['gstin','stateCode','phone','phoneKey','email','emailKey','address','paymentDays','notes','purchaseFence','archivedAt','archivedBy'])},
  pair('phone','phoneKey'),pair('email','emailKey'),pair('archivedAt','archivedBy'),
  {$or:[{active:false},absent('archivedBy')]},
  {$or:[{registrationType:'unregistered',...absent('gstin')},
    {registrationType:{$in:['regular','composition']},...present('gstin'),...present('stateCode'),
      $expr:{$eq:['$stateCode',{$substrCP:[{$ifNull:['$gstin','']},0,2]}]}}]},
  {$or:[absent('address'),absent('stateCode'),compare('$eq','$address.stateCode','$stateCode')]},
  optional('email',compare('$eq','$email','$emailKey')),
  compare('$lte','$createdAt','$updatedAt'),
]);

const party=shape({legalName:name,registrationType,gstin,stateCode,address,phone},['gstin','stateCode','address','phone']);
const treatment={enum:['taxable','exempt','nil','nonGST','notCharged']};
const taxes=['cgstMinor','sgstMinor','utgstMinor','igstMinor'];
const taxMoney=Object.fromEntries(taxes.map(k=>[k,money()]));
const entered={lineId:text(3,'^(?:[1-9][0-9]?|100)\\z'),productId:id,quantity:decimal,unitPrice:decimal,discountMinor:money(),
  gst:shape({treatment,rate:decimal,claimable:bool},['rate','claimable'])};
const posted={...entered,sku:text(64),name,type:{enum:['goods','service']},unit:{enum:[...units]},hsnSac:text(8,'^[0-9]+\\z'),
  grossMinor:money(),allocatedDiscountMinor:money(),taxableMinor:money(),totalMinor:money(),inventoryValue:decimal,
  tax:shape({treatment,rate:decimal,...taxMoney,cessMinor:money(0,0),recoverableMinor:money()})};
const lines=(properties:Doc,skip:string[],minItems:number)=>({$jsonSchema:{properties:{lines:{bsonType:'array',minItems,maxItems:100,
  items:shape(properties,skip)}}}});
const each=(rule:Doc)=>({$expr:{$allElementsTrue:[{$map:{input:'$lines',as:'line',in:rule}}]}});
const plain=(path:string,digits:number,places:number)=>({$regexMatch:{input:{$toString:path},
  regex:`^(?:0|[1-9][0-9]{0,${digits-1}})(?:\\.[0-9]{0,${places-1}}[1-9])?\\z`}});
const lineTax={$add:taxes.map(k=>'$$line.tax.'+k)};
const yearStart={$add:[{$convert:{input:{$substrCP:['$businessDate',0,4]},to:'int',onError:0,onNull:0}},
  {$cond:[{$gte:[{$substrCP:['$businessDate',5,2]},'04']},0,-1]}]};
const finished=['supplier','buyer','placeOfSupply','totals','postedAt','postedBy'];
const total=(key:string)=>compare('$eq','$totals.'+key,{$sum:'$lines.'+key});
const complete=[
  lines(posted,['discountMinor','gst','hsnSac','inventoryValue'],1),
  {...Object.assign({},...finished.map(present))},
  each({$and:[
    {$gt:['$$line.quantity',0]},
    {$eq:['$$line.totalMinor',{$add:['$$line.taxableMinor',lineTax]}]},
    {$in:['$$line.tax.recoverableMinor',[0,lineTax]]},
    // Goods carry the exact cost that entered stock. Services never do.
    {$cond:[{$eq:['$$line.type','goods']},
      {$and:[plain('$$line.inventoryValue',15,6),{$eq:[{$multiply:['$$line.inventoryValue',100]},
        {$subtract:['$$line.totalMinor','$$line.tax.recoverableMinor']}]}]},
      {$eq:[{$type:'$$line.inventoryValue'},'missing']}]},
  ]}),
  ...['grossMinor','taxableMinor'].map(total),
  ...taxes.map(k=>compare('$eq','$totals.'+k,{$sum:'$lines.tax.'+k})),
  compare('$eq','$totals.totalMinor',{$add:[{$sum:'$lines.totalMinor'},'$totals.roundingMinor']}),
  compare('$eq','$totals.roundingMinor',{$ifNull:['$roundOffMinor',0]}),
  compare('$eq','$totals.discountMinor',{$add:[{$sum:'$lines.discountMinor'},{$sum:'$lines.allocatedDiscountMinor'}]}),
  // One bill is either within the state or between states.
  {$or:[{'totals.igstMinor':0},{'totals.cgstMinor':0,'totals.sgstMinor':0,'totals.utgstMinor':0}]},
  {$or:[{'totals.sgstMinor':0},{'totals.utgstMinor':0}]},
];
const signedValue={$regexMatch:{input:{$toString:'$cancellation.valuationDifference'},
  regex:'^(?!-0\\z)-?(?:0|[1-9][0-9]{0,14})(?:\\.[0-9]{0,5}[1-9])?\\z'}};
const purchases=all([
  {$jsonSchema:shape({...placed,supplierId:id,supplierBillNumber:text(50),billNumberNormalized:text(150,'^\\S+\\z'),
    fiscalYear:text(7,'^[0-9]{4}-[0-9]{2}\\z'),businessDate:day,receivedDate:day,dueDate:day,status:{enum:['draft','posted','cancelled']},
    priceMode:{enum:['exclusive','inclusive']},lines:{bsonType:'array',maxItems:100},billDiscountMinor:money(),roundOffMinor:money(-100,100),
    supplier:party,buyer:party,placeOfSupply:stateCode,
    totals:shape({grossMinor:money(),discountMinor:money(),taxableMinor:money(),...taxMoney,cessMinor:money(0,0),
      roundingMinor:money(-100,100),totalMinor:money()}),
    cancellation:shape({date:day,reason:text(200),valuationDifference:decimal,actorId:id,createdAt:date}),
    postedAt:date,postedBy:id,createdBy:id,version:integer(),updatedAt:date},
  ['dueDate','billDiscountMinor','roundOffMinor','cancellation',...finished])},
  // Lines are numbered by position. Every entered decimal is canonical.
  compare('$eq','$lines.lineId',{$map:{input:{$range:[1,{$add:[{$size:{$ifNull:['$lines',[]]}},1]}]},in:{$toString:'$$this'}}}),
  each({$and:[plain('$$line.quantity',9,3),plain('$$line.unitPrice',10,6),
    {$or:[{$eq:[{$type:'$$line.gst.rate'},'missing']},plain('$$line.gst.rate',3,6)]}]}),
  compare('$eq','$fiscalYear',{$concat:[{$toString:yearStart},'-',{$substrCP:[{$toString:{$add:[yearStart,1]}},2,2]}]}),
  optional('dueDate',compare('$gte','$dueDate','$businessDate')),
  compare('$lte','$createdAt','$updatedAt'),
  {$or:[
    all([{status:'draft',...absent('cancellation'),...Object.assign({},...finished.map(absent))},lines(entered,['discountMinor','gst'],0)]),
    all([{status:'posted',...absent('cancellation')},...complete]),
    all([{status:'cancelled',...present('cancellation')},{$expr:signedValue},
      compare('$gte','$cancellation.date','$businessDate'),compare('$gte','$cancellation.date','$receivedDate'),...complete]),
  ]},
]);
const supplierPayments=all([
  {$jsonSchema:shape({...placed,purchaseId:id,supplierId:id,actorId:id,kind:{enum:['payment','reversal']},amountMinor:money(1),
    businessDate:day,method:{enum:['cash','UPI','card','bankTransfer','other']},reference:text(100),reversesId:id,reason:text(200)},
  ['reference','reversesId','reason'])},
  {$or:[{kind:'payment',...absent('reversesId'),...absent('reason')},
    {kind:'reversal',...absent('reference'),...present('reversesId'),...present('reason')}]},
]);
const documentBalances=all([
  {$jsonSchema:shape({...placed,sourceType:{enum:['purchase']},sourceId:id,partyId:id,originalMinor:money(),adjustedMinor:money(),
    settledMinor:money(),refundedMinor:money(0,0),outstandingMinor:money(),creditMinor:money(0,0),
    returnedLines:{bsonType:'array',maxItems:0},open:bool,documentDate:day,dueDate:day,lastEventDate:day,version:integer(),updatedAt:date},
  ['dueDate'])},
  compare('$eq','$outstandingMinor',{$subtract:['$originalMinor',{$add:['$adjustedMinor','$settledMinor']}]}),
  compare('$eq','$open',{$gt:['$outstandingMinor',0]}),
  {$or:[{$expr:{$eq:['$adjustedMinor',0]}},all([compare('$eq','$adjustedMinor','$originalMinor'),{settledMinor:0}])]},
  optional('dueDate',compare('$gte','$dueDate','$documentDate')),
  compare('$gte','$lastEventDate','$documentDate'),compare('$lte','$createdAt','$updatedAt'),
]);

// Keep every 009 rule for opening and adjustment entries, and add the two purchase kinds.
const [entry,...rules]=inventoryValidators.stockMovements.$and as Doc[];
const kinds=rules.at(-1)!;
const manual={sourceType:'stockAdjustment',sourceLineId:'1'};
const stockMovements=all([
  {$jsonSchema:{...entry.$jsonSchema,properties:{...entry.$jsonSchema.properties,
    sourceType:{enum:['stockAdjustment','purchase','purchaseCancellation']},sourceLineId:entered.lineId,
    kind:{enum:['opening','adjustment','purchase','purchaseCancellation']}}}},
  ...rules.slice(0,-1),
  {$or:[
    all([manual,kinds]),
    all([{kind:'purchase',sourceType:'purchase',...absent('reason')},compare('$gt','$deltaQty',0),compare('$gte','$deltaValue',0),
      {$or:[{sequence:{$gte:2}},all([compare('$eq','$deltaQty','$quantityAfter'),compare('$eq','$deltaValue','$valueAfter')])]},
      // The displayed unit cost is the exact ratio rounded to six places.
      compare('$lte',{$multiply:[2000000,{$abs:{$subtract:[{$multiply:['$unitCost','$deltaQty']},'$deltaValue']}}]},'$deltaQty')]),
    all([{kind:'purchaseCancellation',sourceType:'purchaseCancellation',sourceLineId:'1',sequence:{$gte:2},...absent('reason')},
      compare('$lt','$deltaQty',0),compare('$lte','$deltaValue',0)]),
  ]},
]);

const event={...common,actorId:id,targetId:id,occurredAt:date,correlationId:text(128)};
const supplierEvent=shape({...event,domain:{enum:['suppliers']},targetType:{enum:['supplier']},action:{enum:Object.keys(supplierEvents)},
  supplierVersion:integer(),changedFields:{bsonType:'array',items:text(64),minItems:1,maxItems:11,uniqueItems:true}});
const paymentActions=['purchase.payment','purchase.reversal'];
const purchaseEvent=shape({...event,domain:{enum:['purchases']},targetType:{enum:['purchase']},purchaseVersion:integer(),paymentId:id,
  action:{enum:['purchase.create','purchase.update','purchase.discard','purchase.post','purchase.cancel',...paymentActions]},
  changedFields:{enum:[['purchase']]}},['paymentId']);
const auditLogs={$or:[
  all([inventoryValidators.auditLogs,{action:{$not:{$regex:'^(?:supplier|purchase)\\.'}},targetType:{$nin:['supplier','purchase']},
    ...absent('supplierVersion'),...absent('purchaseVersion'),...absent('paymentId')}]),
  all([{$jsonSchema:supplierEvent},{$or:Object.entries(supplierEvents).map(([action,allowed])=>({
    action,...(action==='supplier.create'?{changedFields:{$all:['name','registrationType','active']}}:{}),
    $expr:{$setIsSubset:[{$cond:[{$isArray:'$changedFields'},'$changedFields',[]]},allowed]},
  }))}]),
  all([{$jsonSchema:purchaseEvent},{$or:[{action:{$in:paymentActions},...present('paymentId')},
    {action:{$nin:paymentActions},...absent('paymentId')}]}]),
]};
const code={...integer(),enum:[200,201]};
const supplierReceipt=shape({...request,operation:{enum:['suppliers.v1']},responseCode:code,supplierVersion:integer(),changed:bool});
const purchaseReceipt=shape({...request,operation:{enum:['purchases.v1']},responseCode:code,purchaseId:id,purchaseVersion:integer(),changed:bool,
  kind:{enum:['draft','discard','post','cancel','payment','reversal']}});
const idempotencyKeys={$or:[inventoryValidators.idempotencyKeys,
  all([{$jsonSchema:supplierReceipt},{$or:[{responseCode:200},{responseCode:201,changed:true,supplierVersion:1}]}]),
  all([{$jsonSchema:purchaseReceipt},{$or:[
    all([{kind:{$in:['payment','reversal']},responseCode:201,changed:true},compare('$ne','$resultId','$purchaseId')]),
    all([{$or:[{kind:'draft',responseCode:200},{kind:'draft',responseCode:201,changed:true,purchaseVersion:1},
      {kind:{$in:['discard','post','cancel']},responseCode:200,changed:true}]},compare('$eq','$resultId','$purchaseId')]),
  ]}]),
]};
export const purchaseValidators:Record<string,Doc>={suppliers,purchases,supplierPayments,documentBalances,stockMovements,auditLogs,idempotencyKeys};
