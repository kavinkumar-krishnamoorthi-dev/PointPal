import { FormControl, FormGroup } from '@angular/forms';
import { PriceMode, Product, ProductField, ProductInput, ProductOptions, ProductPatch, ProductQuery, ProductType, Unit } from '../../core/products/products-api';
import type { Errors } from '../records/editor';
import { labels } from './shared';

const control=<T extends string=string>(value:T)=>new FormControl(value,{nonNullable:true});
export const productForm=()=>new FormGroup({
  name:control<string>(''),sku:control<string>(''),type:control<ProductType>('goods'),unit:control<Unit|''>(''),
  category:control<string>(''),barcode:control<string>(''),retailPrice:control<string>(''),wholesalePrice:control<string>(''),
  priceMode:control<PriceMode|''>(''),indicativePurchaseCost:control<string>(''),hsnSac:control<string>(''),
  taxCategoryId:control<string>(''),lowStockThreshold:control<string>('')
});
export type ProductForm=ReturnType<typeof productForm>;
export const fields=Object.keys(labels).filter(k=>k!=='active' && k!=='duplicateOverride') as ProductField[];
const gstOnly:ProductField[]=['priceMode','hsnSac','taxCategoryId'];
export const visibleFields=(gst:boolean)=>gst?fields:fields.filter(k=>!gstOnly.includes(k));
export const unitFits=(type:ProductType,unit:string)=>type==='service' || (unit!=='hour' && unit!=='service');

export function populate(form:ProductForm,row?:Product,options?:ProductOptions) {
  form.reset();
  if (row) {
    const {name,sku,type,unit,category='',barcode='',retailPrice,wholesalePrice='',priceMode='',indicativePurchaseCost='',
      hsnSac='',taxCategory,lowStockThreshold=''}=row;
    form.setValue({name,sku,type,unit,category,barcode,retailPrice,wholesalePrice,priceMode,indicativePurchaseCost,
      hsnSac,taxCategoryId:taxCategory?.id??'',lowStockThreshold});
  } else form.controls.priceMode.setValue(options?.defaultPriceMode??'');
  // The server locks both once a product has been used.
  for (const c of [form.controls.type,form.controls.unit]) if (row?.used) c.disable({emitEvent:false}); else c.enable({emitEvent:false});
  form.markAsPristine();
}

const clean=(s:string)=>s.normalize('NFC').trim();
const unsafe=(s:string)=>/[\p{Cc}\p{Cs}]/u.test(s);
const price=/^(?:0|[1-9]\d{0,9})(?:\.\d{1,6})?$/, quantity=/^(?:0|[1-9]\d{0,8})(?:\.\d{1,3})?$/;
const decimal=(s:string)=>{ const v=s.trim(); return v.includes('.')?v.replace(/\.?0+$/,''):v; };
const skuText=(s:string)=>clean(s).replace(/ +/g,' ');
function textIssue(s:string,max:number,required=false) {
  return unsafe(s)?'Remove control characters.':required && !clean(s)?'This field is required.':
    Array.from(clean(s)).length>max?'Use at most '+max+' characters.':'';
}
const barcodeIssue=(s:string)=>textIssue(s,64)||(/^[A-Za-z0-9][A-Za-z0-9._/+-]*$/.test(clean(s))?'':
  'Use letters, digits and . _ / + - without spaces. Start with a letter or digit.');
export function searchIssue({mode,term,category}:Pick<ProductQuery,'mode'|'term'|'category'>) {
  if (textIssue(category,100)) return 'Category: '+textIssue(category,100);
  if (mode==='barcode') return clean(term)?barcodeIssue(term):'Enter the full barcode for an exact search.';
  if (mode==='sku' && clean(term) && !/^[A-Za-z0-9 ._/-]+$/.test(clean(term))) return 'SKUs use letters, digits, spaces and . _ / -';
  return textIssue(term,mode==='sku'?64:200);
}
export function validate(form:ProductForm,gst:boolean):Errors {
  const p=form.getRawValue(), errors:Errors={};
  const set=(k:ProductField,issue:string)=>{ if (issue) errors[k]=issue; };
  set('name',textIssue(p.name,200,true));
  set('sku',textIssue(p.sku,64,true)||(/^[A-Za-z0-9](?:[A-Za-z0-9 ._/-]*[A-Za-z0-9])?$/.test(clean(p.sku))?'':
    'Use letters, digits, spaces and . _ / - only. Start and end with a letter or digit.'));
  if (!p.unit || !unitFits(p.type,p.unit)) set('unit','Choose a unit.');
  set('category',textIssue(p.category,100));
  if (clean(p.barcode)) set('barcode',barcodeIssue(p.barcode));
  for (const k of ['retailPrice','wholesalePrice','indicativePurchaseCost'] as const) {
    const v=p[k].trim();
    if (!v && k==='retailPrice') set(k,'This field is required.');
    else if (v && !price.test(v)) set(k,'Enter an amount such as 180 or 180.50, without commas or symbols.');
  }
  if (p.type==='goods' && p.lowStockThreshold.trim() && !quantity.test(p.lowStockThreshold.trim()))
    set('lowStockThreshold','Enter a quantity such as 5 or 2.5, with at most three decimals.');
  if (gst) {
    if (!p.priceMode) set('priceMode','Choose whether your selling prices include GST.');
    const code=p.hsnSac.trim();
    if (code && !(p.type==='goods'?/^(?!99)(?:\d{4}|\d{6}|\d{8})$/:/^99\d{2}(?:\d{2})?$/).test(code))
      set('hsnSac',p.type==='goods'?'Enter a 4, 6 or 8-digit HSN code that does not start with 99.':'Enter a 4 or 6-digit SAC code that starts with 99.');
  }
  return errors;
}
export function serialize(form:ProductForm,gst:boolean):ProductInput {
  const p=form.getRawValue();
  const out:ProductInput={sku:skuText(p.sku),name:clean(p.name),type:p.type,unit:p.unit as Unit,retailPrice:decimal(p.retailPrice)};
  for (const k of ['category','barcode'] as const) if (clean(p[k])) out[k]=clean(p[k]);
  for (const k of ['wholesalePrice','indicativePurchaseCost'] as const) if (p[k].trim()) out[k]=decimal(p[k]);
  if (p.type==='goods' && p.lowStockThreshold.trim()) out.lowStockThreshold=decimal(p.lowStockThreshold);
  if (gst) {
    if (p.priceMode) out.priceMode=p.priceMode;
    if (p.hsnSac.trim()) out.hsnSac=p.hsnSac.trim();
    if (p.taxCategoryId) out.taxCategoryId=p.taxCategoryId;
  }
  return out;
}
export function changes(before:Product,after:ProductInput,gst:boolean):ProductPatch {
  const stored={...before,taxCategoryId:before.taxCategory?.id}, result:ProductPatch={version:before.version};
  for (const k of visibleFields(gst)) if (stored[k]!==after[k]) Object.assign(result,{[k]:after[k]??null});
  // A hidden code cannot stay when the type it belongs to changes.
  if (!gst && before.hsnSac && before.type!==after.type) result.hsnSac=null;
  return result;
}
