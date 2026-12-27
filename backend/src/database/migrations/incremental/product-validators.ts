import { mongo } from 'mongoose';
import { barcodePattern, fields, hsnSac, serviceUnits, skuPattern, units } from '../../../modules/products/product.dto';
import { createdFields, importEvents, productEvents } from '../../product-schema';
import { customerValidators } from './customer-validators';

type Doc=mongo.Document;
// Shared with the later 009 rules. Changing any of these would change the frozen 008 checksum.
export const id={bsonType:'objectId'},date={bsonType:'date'},bool={bsonType:'bool'},decimal={bsonType:'decimal'};
export const integer=(minimum=1,maximum=Number.MAX_SAFE_INTEGER)=>({bsonType:['int','long','double'],minimum,maximum,multipleOf:1});
const end=(pattern:RegExp)=>pattern.source.replace(/\$$/,'\\z');
export const text=(maxLength:number,pattern='\\A(?!\\s)(?!.*\\s\\z)[^\\x00-\\x1F\\x7F-\\x9F]+\\z')=>({bsonType:'string',maxLength,minLength:1,pattern});
export const shape=(properties:Doc,optional:string[]=[])=>({bsonType:'object',additionalProperties:false,properties,
  required:Object.keys(properties).filter(k=>!optional.includes(k))});
export const absent=(key:string)=>({[key]:{$exists:false}});
export const present=(key:string)=>({[key]:{$exists:true}});
const pair=(a:string,b:string)=>({$or:[{...absent(a),...absent(b)},{...present(a),...present(b)}]});
export const common={_id:id,tenantId:id,createdAt:date};
// The canonical text check also rejects NaN, infinities, signs, exponents and excess places.
export const exact=(key:string,digits:number,places:number)=>({$expr:{$regexMatch:{input:{$toString:'$'+key},
  regex:`^(?:0|[1-9][0-9]{0,${digits-1}})(?:\\.[0-9]{0,${places-1}}[1-9])?\\z`}}});
export const optional=(key:string,rule:Doc)=>({$or:[absent(key),rule]});

const products={$and:[
  {$jsonSchema:shape({
    ...common,name:text(200),nameKey:text(600),sku:text(64,end(skuPattern)),skuNormalized:text(64,'^[A-Z0-9 ._/-]+\\z'),
    type:{enum:['goods','service']},unit:{enum:[...units]},category:text(100),categoryKey:text(300),
    barcode:text(64,end(barcodePattern)),retailPrice:decimal,wholesalePrice:decimal,indicativePurchaseCost:decimal,
    priceMode:{enum:['inclusive','exclusive']},hsnSac:text(8,'^[0-9]+\\z'),taxCategoryId:id,lowStockThreshold:decimal,
    active:bool,archivedAt:date,archivedBy:id,version:integer(),updatedAt:date,createdBy:id,updatedBy:id,
  },['category','categoryKey','barcode','wholesalePrice','indicativePurchaseCost','priceMode','hsnSac','taxCategoryId',
    'lowStockThreshold','archivedAt','archivedBy'])},
  {$expr:{$eq:['$skuNormalized',{$toUpper:'$sku'}]}},
  exact('retailPrice',10,6),...['wholesalePrice','indicativePurchaseCost'].map(k=>optional(k,exact(k,10,6))),
  optional('lowStockThreshold',exact('lowStockThreshold',9,3)),
  pair('category','categoryKey'),pair('archivedAt','archivedBy'),
  {$or:[{active:false},absent('archivedBy')]},
  {$or:[{type:'goods',unit:{$nin:[...serviceUnits]}},{type:'service',...absent('lowStockThreshold')}]},
  optional('hsnSac',{$or:(['goods','service'] as const).map(type=>({type,hsnSac:{$regex:end(hsnSac[type])}}))}),
  {$expr:{$lte:['$createdAt','$updatedAt']}},
]};
const event=shape({...common,actorId:id,targetId:id,domain:{enum:['products']},targetType:{enum:['product']},
  action:{enum:Object.keys(productEvents)},occurredAt:date,productVersion:integer(),correlationId:text(128),importId:id,
  changedFields:{bsonType:'array',items:text(64),minItems:1,maxItems:fields.length+1,uniqueItems:true}},['importId']);
const auditLogs={$or:[
  {$and:[customerValidators.auditLogs,{action:{$not:{$regex:'^product\\.'}},targetType:{$ne:'product'},
    ...absent('productVersion'),...absent('importId')}]},
  {$and:[{$jsonSchema:event},{$or:Object.entries(productEvents).map(([action,allowed])=>({
    action,...(action==='product.create'?{changedFields:{$all:createdFields}}:{}),
    ...(importEvents.includes(action)?{}:absent('importId')),
    $expr:{$setIsSubset:[{$cond:[{$isArray:'$changedFields'},'$changedFields',[]]},allowed]},
  }))}]},
]};
export const request={...common,actorId:id,resultId:id,key:text(64,'^[A-Za-z0-9_-]{22,64}\\z'),
  requestHash:text(64,'^[0-9a-f]{64}\\z'),digestKeyId:text(64)};
const receipt=shape({...request,operation:{enum:['products.v1']},responseCode:{...integer(),enum:[200,201]},
  productVersion:integer(),changed:bool});
const counts=['created','updated','unchanged'];
const imported=shape({...request,operation:{enum:['products.import.v1']},responseCode:{...integer(),enum:[201]},
  ...Object.fromEntries(counts.map(k=>[k,integer(0,500)]))});
const total={$add:counts.map(k=>({$cond:[{$isNumber:'$'+k},'$'+k,0]}))};
const idempotencyKeys={$or:[customerValidators.idempotencyKeys,
  {$and:[{$jsonSchema:receipt},{$or:[{responseCode:200},{responseCode:201,changed:true,productVersion:1}]}]},
  {$and:[{$jsonSchema:imported},{$expr:{$and:[{$gte:[total,1]},{$lte:[total,500]}]}}]},
]};
export const productValidators:Record<string,Doc>={products,auditLogs,idempotencyKeys};
