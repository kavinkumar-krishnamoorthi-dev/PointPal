import { mongo } from 'mongoose';
import { customerEvents } from '../../customer-schema';
import { GSTIN, INDIAN_STATES } from '../../../modules/auth/onboarding-rules';
import { validators } from './validators';

type Doc=mongo.Document;
const id={bsonType:'objectId'},date={bsonType:'date'},bool={bsonType:'bool'};
const integer=(minimum=1,maximum=Number.MAX_SAFE_INTEGER)=>({bsonType:['int','long','double'],minimum,maximum,multipleOf:1});
const text=(maxLength:number,pattern='\\A(?!\\s)(?!.*\\s\\z)[^\\x00-\\x1F\\x7F-\\x9F]+\\z')=>({bsonType:'string',maxLength,minLength:1,pattern});
const shape=(properties:Doc,optional:string[]=[])=>({bsonType:'object',additionalProperties:false,properties,
  required:Object.keys(properties).filter(k=>!optional.includes(k))});
const common={_id:id,tenantId:id,createdAt:date};
const state={enum:Object.keys(INDIAN_STATES)};
const address=shape({line1:text(200),line2:text(200),city:text(100),stateCode:state,
  postalCode:text(6,'^[1-9][0-9]{5}\\z'),country:{enum:['IN']}},['line2','postalCode']);
const absent=(key:string)=>({[key]:{$exists:false}});
const present=(key:string)=>({[key]:{$exists:true}});
const pair=(a:string,b:string)=>({$or:[{...absent(a),...absent(b)},{...present(a),...present(b)}]});
export const customerShape=shape({
  ...common,name:text(200),nameKey:text(600),customerKind:{enum:['individual','business']},
  registrationType:{enum:['regular','composition','unregistered']},stateCode:state,
  gstin:text(15,GSTIN.source.replace(/\$$/,'\\z')),
  phone:text(25,'^\\+?(?=(?:[^0-9]*[0-9]){7,15}[^0-9]*\\z)[0-9][0-9 ().-]*\\z'),
  phoneKey:text(16,'^\\+?[0-9]{7,15}\\z'),email:text(254,'^\\S+@\\S+\\.\\S+\\z'),emailKey:text(254),
  billingAddress:address,shippingAddress:address,preferredPriceTier:{enum:['retail','wholesale']},
  creditDays:integer(0,365),notes:text(2000),active:bool,archivedAt:date,archivedBy:id,
  version:integer(),updatedAt:date,createdBy:id,updatedBy:id,
},['customerKind','stateCode','gstin','phone','phoneKey','email','emailKey','billingAddress','shippingAddress',
  'preferredPriceTier','creditDays','notes','archivedAt','archivedBy','createdBy','updatedBy']);
const customers={$and:[
  {$jsonSchema:customerShape},pair('phone','phoneKey'),pair('email','emailKey'),pair('archivedAt','archivedBy'),
  {$or:[{active:false},absent('archivedBy')]},
  {$or:[{registrationType:'unregistered',...absent('gstin')},
    {registrationType:{$in:['regular','composition']},...present('gstin'),...present('stateCode'),
      $expr:{$eq:['$stateCode',{$substrCP:[{$ifNull:['$gstin','']},0,2]}]}}]},
  {$or:[absent('billingAddress'),absent('stateCode'),{$expr:{$eq:['$billingAddress.stateCode','$stateCode']}}]},
  {$or:[absent('email'),{$expr:{$eq:['$email','$emailKey']}}]},
  {$expr:{$lte:['$createdAt','$updatedAt']}},
]};
const event=shape({...common,actorId:id,targetId:id,domain:{enum:['customers']},targetType:{enum:['customer']},
  action:{enum:Object.keys(customerEvents)},occurredAt:date,customerVersion:integer(),correlationId:text(128),
  changedFields:{bsonType:'array',items:text(64),minItems:1,maxItems:14,uniqueItems:true}});
const auditLogs={$or:[
  {$and:[validators.auditLogs,{action:{$not:{$regex:'^customer\\.'}},targetType:{$ne:'customer'},...absent('customerVersion')}]},
  {$and:[{$jsonSchema:event},{$or:Object.entries(customerEvents).map(([action,allowed])=>({
    action,...(action==='customer.create'?{changedFields:{$all:['name','registrationType','active']}}:{}),
    $expr:{$setIsSubset:[{$cond:[{$isArray:'$changedFields'},'$changedFields',[]]},allowed]},
  }))}]},
]};
const receipt=shape({...common,actorId:id,resultId:id,operation:{enum:['customers.v1']},
  key:text(64,'^[A-Za-z0-9_-]{22,64}\\z'),requestHash:text(64,'^[0-9a-f]{64}\\z'),digestKeyId:text(64),
  responseCode:{...integer(),enum:[200,201]},customerVersion:integer(),changed:bool});
const idempotencyKeys={$or:[validators.idempotencyKeys,
  {$and:[{$jsonSchema:receipt},{$or:[{responseCode:200},{responseCode:201,changed:true,customerVersion:1}]}]}]};
export const customerValidators:Record<string,Doc>={customers,auditLogs,idempotencyKeys};
