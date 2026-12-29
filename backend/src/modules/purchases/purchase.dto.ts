import { mongo } from 'mongoose';
import { check, closed, oid, text } from '../../common/record-input';
import { scaled, valuePlaces, valueText } from '../inventory/costing';
import { businessDate, canonical, costPattern, quantityPattern } from '../inventory/inventory.dto';

export const treatments=['taxable','exempt','nil','nonGST','notCharged'] as const;
export const methods=['cash','UPI','card','bankTransfer','other'] as const;
export const acknowledgements=['registrationLock','startsStock','zeroCost'] as const;
export const views=['all','draft','posted','cancelled','owed','overdue'] as const;
export type Treatment=typeof treatments[number];
export type Acknowledgement=typeof acknowledgements[number];
export type EnteredGst={treatment:Treatment;rate?:string;claimable?:boolean};
export type DraftLine={lineId:string;productId:string;quantity:string;unitPrice:string;discountMinor?:bigint;gst?:EnteredGst};
export type Entered={
  supplierId:string; billNumber:string; billDate:string; receivedDate:string; dueDate?:string; priceMode:'exclusive'|'inclusive';
  lines:DraftLine[]; billDiscountMinor?:bigint; roundOffMinor?:bigint;
};
export type Command=
  |{kind:'draft';id?:string;version?:number;input:Entered}
  |{kind:'discard';id:string;version:number}
  |{kind:'post';id:string;version:number;supplierVersion:number;total:bigint;acknowledge:Acknowledgement[]}
  |{kind:'cancel';id:string;version:number;date:string;reason:string;valuationDifference:string}
  |{kind:'payment';id:string;version:number;amount:bigint;date:string;method:string;reference?:string}
  |{kind:'reversal';id:string;version:number;date:string;reason:string};

export const maxMinor=999_999_999_999_999n;
export const paise=(value:bigint)=>mongo.Long.fromBigInt(value);
// The driver returns stored paise as a safe integer, because every amount has at most 15 digits.
export const minor=(value:unknown)=>BigInt(value as number);
const money=/^(?:0|[1-9][0-9]{0,14})$/, percent=/^(?:100|(?:0|[1-9][0-9]?)(?:\.[0-9]{1,6})?)$/;
const change=/^-?(?:0|[1-9][0-9]{0,14})(?:\.[0-9]{1,6})?$/;
const entries=['supplierId','billNumber','billDate','receivedDate','dueDate','priceMode','lines','billDiscountMinor','roundOffMinor'] as const;

export const numberKey=(value:string)=>value.normalize('NFC').toUpperCase().normalize('NFC').replace(/\s+/gu,'');
export function fiscalYear(date:string) {
  const start=Number(date.slice(0,4))-(date.slice(5,7)<'04'?1:0);
  return start+'-'+String(start+1).slice(2);
}
function amount(value:unknown,field:string) {
  check(typeof value==='string' && money.test(value),field);
  return BigInt(value);
}
function reference(value:unknown,field:string) {
  check(typeof value==='string' && /^[a-f0-9]{24}$/i.test(value),field);
  return oid(value);
}
function decimal(value:unknown,pattern:RegExp,field:string) {
  check(typeof value==='string' && pattern.test(value),field);
  return canonical(value);
}
function version(value:unknown,field='version') {
  check(typeof value==='number' && Number.isSafeInteger(value) && value>=1,field);
  return value;
}
function oneOf<T extends string>(value:unknown,allowed:readonly T[],field:string) {
  check(allowed.includes(value as T),field);
  return value as T;
}
function enteredGst(raw:unknown,field:string):EnteredGst {
  closed(raw,['treatment','rate','claimable']);
  const treatment=oneOf(raw.treatment,treatments,field+'.treatment');
  check(raw.claimable===undefined || typeof raw.claimable==='boolean',field+'.claimable');
  return {treatment,...(raw.rate===undefined?{}:{rate:decimal(raw.rate,percent,field+'.rate')}),
    ...(raw.claimable===undefined?{}:{claimable:raw.claimable})};
}
function enteredLine(raw:unknown,index:number):DraftLine {
  closed(raw,['productId','quantity','unitPrice','discountMinor','gst']);
  const field='lines.'+index;
  return {lineId:String(index+1),productId:reference(raw.productId,field+'.productId'),
    quantity:decimal(raw.quantity,quantityPattern,field+'.quantity'),unitPrice:decimal(raw.unitPrice,costPattern,field+'.unitPrice'),
    ...(raw.discountMinor===undefined?{}:{discountMinor:amount(raw.discountMinor,field+'.discountMinor')}),
    ...(raw.gst===undefined?{}:{gst:enteredGst(raw.gst,field+'.gst')})};
}
// Structure and limits only. A draft may still be incomplete or wrong, and review reports the rest.
function entered(raw:Record<string,unknown>):Entered {
  const billDate=businessDate(raw.billDate,'billDate'), {lines,roundOffMinor:round}=raw;
  const dueDate=raw.dueDate===undefined?undefined:businessDate(raw.dueDate,'dueDate');
  check(!dueDate || dueDate>=billDate,'dueDate',422);
  check(Array.isArray(lines) && lines.length<=100,'lines');
  check(round===undefined || (typeof round==='number' && Number.isInteger(round) && Math.abs(round)<=100),'roundOffMinor');
  return {supplierId:reference(raw.supplierId,'supplierId'),billNumber:text(raw.billNumber,50,'billNumber'),billDate,
    receivedDate:businessDate(raw.receivedDate,'receivedDate'),...(dueDate?{dueDate}:{}),
    priceMode:oneOf(raw.priceMode,['exclusive','inclusive'] as const,'priceMode'),lines:lines.map(enteredLine),
    ...(raw.billDiscountMinor===undefined?{}:{billDiscountMinor:amount(raw.billDiscountMinor,'billDiscountMinor')}),
    ...(round===undefined?{}:{roundOffMinor:BigInt(round)})};
}
export function draftCommand(raw:unknown,id?:string):Command {
  closed(raw,id?['version',...entries]:entries);
  return {kind:'draft',...(id?{id,version:version(raw.version)}:{}),input:entered(raw)};
}
export function discardCommand(raw:unknown,id:string):Command {
  closed(raw,['version']);
  return {kind:'discard',id,version:version(raw.version)};
}
export function postCommand(raw:unknown,id:string):Command {
  closed(raw,['version','supplierVersion','totalMinor','acknowledge']);
  const {acknowledge}=raw;
  check(Array.isArray(acknowledge) && acknowledge.every(a=>acknowledgements.includes(a))
    && new Set(acknowledge).size===acknowledge.length,'acknowledge');
  return {kind:'post',id,version:version(raw.version),supplierVersion:version(raw.supplierVersion,'supplierVersion'),
    total:amount(raw.totalMinor,'totalMinor'),acknowledge:[...acknowledge].sort()};
}
export function cancelCommand(raw:unknown,id:string):Command {
  closed(raw,['version','date','reason','valuationDifference']);
  const difference=raw.valuationDifference;
  check(typeof difference==='string' && change.test(difference),'valuationDifference');
  return {kind:'cancel',id,version:version(raw.version),date:businessDate(raw.date,'date'),reason:text(raw.reason,200,'reason'),
    valuationDifference:valueText(scaled(difference,valuePlaces))};
}
export function paymentCommand(raw:unknown,id:string):Command {
  closed(raw,['version','amountMinor','date','method','reference']);
  const value=amount(raw.amountMinor,'amountMinor');
  check(value>0n,'amountMinor',422);
  return {kind:'payment',id,version:version(raw.version),amount:value,date:businessDate(raw.date,'date'),
    method:oneOf(raw.method,methods,'method'),...(raw.reference===undefined?{}:{reference:text(raw.reference,100,'reference')})};
}
export function reversalCommand(raw:unknown,id:string):Command {
  closed(raw,['version','date','reason']);
  return {kind:'reversal',id,version:version(raw.version),date:businessDate(raw.date,'date'),reason:text(raw.reason,200,'reason')};
}
