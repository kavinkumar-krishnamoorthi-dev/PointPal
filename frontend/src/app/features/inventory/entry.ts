import { FormControl, FormGroup } from '@angular/forms';
import type { Reason, Stock, StockEntry } from '../../core/inventory/inventory-api';
import type { Unit } from '../../core/products/products-api';
import type { Errors } from '../records/editor';
import { clean, decimal, pricePattern, quantityPattern, textIssue } from '../records/input';

const control=<T extends string=string>(value:T)=>new FormControl(value,{nonNullable:true});
export type Direction=''|'increase'|'decrease';
export const entryForm=()=>new FormGroup({
  direction:control<Direction>(''),quantity:control<string>(''),unitCost:control<string>(''),
  reason:control<Reason|''>(''),note:control<string>(''),businessDate:control<string>('')
});
export type EntryForm=ReturnType<typeof entryForm>;
const whole:Unit[]=['piece','pair','dozen','box','pack','bag','bottle'];
export const reasonsFor:Record<Direction,Reason[]>={'':[],increase:['found','countCorrection','other'],
  decrease:['damaged','expired','lostOrStolen','ownUse','freeSample','countCorrection','other']};
export const lossReasons:string[]=['damaged','expired','lostOrStolen','ownUse','freeSample'];
export const countsWhole=(unit:Unit)=>whole.includes(unit);
export const entryKind=(form:EntryForm,stock:Stock)=>stock.recorded?form.controls.direction.value:'opening' as const;
// An opening of zero has no cost.
export function needsCost(form:EntryForm,stock:Stock) {
  const kind=entryKind(form,stock);
  return kind==='increase' || (kind==='opening' && decimal(form.controls.quantity.value)!=='0');
}
export function validate(form:EntryForm,stock:Stock,today:string):Errors {
  const p=form.getRawValue(), kind=entryKind(form,stock), errors:Errors={}, quantity=p.quantity.trim();
  if (!kind) errors['direction']='Choose Add stock or Remove stock.';
  if (!quantityPattern.test(quantity)) errors['quantity']='Enter a quantity such as '+(countsWhole(stock.unit)?'5':'5 or 2.5')+', without commas.';
  else if (countsWhole(stock.unit) && decimal(quantity).includes('.')) errors['quantity']='Use a whole number for this unit.';
  else if (kind!=='opening' && decimal(quantity)==='0') errors['quantity']='Enter more than zero.';
  if (needsCost(form,stock) && !pricePattern.test(p.unitCost.trim()))
    errors['unitCost']='Enter an amount such as 180 or 180.50, without commas or symbols.';
  if (kind==='increase' || kind==='decrease') {
    if (!p.reason || !reasonsFor[kind].includes(p.reason)) errors['reason']='Choose a reason.';
  }
  const note=textIssue(p.note,200,!!kind && kind!=='opening' && p.reason==='other');
  if (note) errors['note']=p.reason==='other' && !clean(p.note)?'Describe the reason.':note;
  if (!p.businessDate || p.businessDate<'2000-01-01') errors['businessDate']='Enter a valid date.';
  else if (p.businessDate>today) errors['businessDate']='The date cannot be in the future.';
  else if (stock.lastEntryDate && p.businessDate<stock.lastEntryDate) errors['businessDate']='Use the date of the latest entry or a later date.';
  return errors;
}
export function serialize(form:EntryForm,stock:Stock):StockEntry {
  const p=form.getRawValue(), kind=entryKind(form,stock), note=clean(p.note);
  if (!kind) throw new Error('Entry type required');
  return {productId:stock.productId,kind,quantity:decimal(p.quantity),businessDate:p.businessDate,version:stock.version,acknowledge:[],
    ...(needsCost(form,stock)?{unitCost:decimal(p.unitCost)}:{}),...(kind!=='opening' && p.reason?{reason:p.reason}:{}),...(note?{note}:{})};
}
