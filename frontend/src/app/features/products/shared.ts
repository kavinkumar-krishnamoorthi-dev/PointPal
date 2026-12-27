import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { apiProblem } from '../../core/auth/auth-api';
import { Product, ProductEvent, ProductOptions, ProductQuery, ProductSummary, TaxCategory, Unit } from '../../core/products/products-api';
import { Page } from '../../core/records/records-api';
import { RecordMemory, RecordPager } from '../records/list';

export const labels:Record<ProductEvent['changedFields'][number],string> = {
  sku:'SKU', name:'Name', type:'Type', unit:'Unit', category:'Category', barcode:'Barcode',
  retailPrice:'Retail price', wholesalePrice:'Wholesale price', priceMode:'GST basis',
  indicativePurchaseCost:'Purchase cost', hsnSac:'HSN/SAC', taxCategoryId:'Tax category',
  lowStockThreshold:'Low-stock alert level', active:'Status', duplicateOverride:'Barcode override'
};
export const unitNames:Record<Unit,string> = {
  piece:'Piece', pair:'Pair', dozen:'Dozen', box:'Box', pack:'Pack', bag:'Bag', bottle:'Bottle', kilogram:'Kilogram', gram:'Gram',
  litre:'Litre', millilitre:'Millilitre', metre:'Metre', squareMetre:'Square metre', hour:'Hour', service:'Service'
};
export const typeNames = {goods:'Goods',service:'Service'};
export const basisNames = {inclusive:'Includes GST',exclusive:'Excludes GST'};
const treatments = {exempt:'Exempt',nil:'Nil rated',nonGST:'Non-GST'};
export const defaults = ():ProductQuery => ({mode:'name',term:'',status:'active',type:'',category:'',taxStatus:'',sort:'nameAsc'});

// Format the exact decimal string. Never convert an amount to a JavaScript number.
export function inr(value:string) {
  const [whole,part='']=value.split('.');
  return '₹'+whole.replace(/(\d)(?=(\d\d)+\d$)/g,'$1,')+'.'+part.padEnd(2,'0');
}
export function taxText(tax?:TaxCategory) {
  if (!tax) return 'Tax not set';
  if (tax.status==='retired') return tax.name+' · Tax category retired';
  if (tax.status==='scheduled') return tax.name+' · Starts later';
  return tax.name+' · '+(tax.treatment && tax.treatment!=='taxable'?treatments[tax.treatment]:tax.rate+'%');
}
export const basisText = (row:ProductSummary) => row.priceMode?basisNames[row.priceMode]:'GST basis not set';
export const wholesaleText = (row:ProductSummary) => inr(row.effectiveWholesalePrice)+(row.wholesalePrice===undefined?' · Same as retail':'');
export function describe(row:Product) {
  return {
    sku:row.sku, name:row.name, type:typeNames[row.type], unit:unitNames[row.unit], category:row.category, barcode:row.barcode,
    retailPrice:inr(row.retailPrice), wholesalePrice:wholesaleText(row), priceMode:basisText(row),
    indicativePurchaseCost:row.indicativePurchaseCost && inr(row.indicativePurchaseCost)+' excluding GST',
    hsnSac:row.hsnSac, taxCategoryId:taxText(row.taxCategory),
    lowStockThreshold:row.lowStockThreshold && row.lowStockThreshold+' '+unitNames[row.unit].toLowerCase()
  };
}
export const stockText = (row:ProductSummary) => !row.stock ? '–' : !row.stock.recorded ? 'Not recorded' :
  inr(row.stock.quantity!).slice(1).replace(/\.00$/,'').replace(/(\.\d)0$/,'$1')+' '+unitNames[row.unit].toLowerCase();
// A missing list means that this server has no product service, not that one product is missing.
export function listMessage(error:unknown) {
  const {status,reference}=apiProblem(error);
  return status===404?'Products are not available on this server yet.'+(reference?' Support reference '+reference:''):message(error);
}
export function message(error:unknown) {
  const {status,code,reference}=apiProblem(error);
  const text = status===404 ? 'This product is unavailable.' :
    status===403 ? 'You no longer have access to products.' :
    status===429 ? 'Too many requests. Wait a minute before trying again.' :
    code==='PRODUCT_SKU_EXISTS' ? 'This SKU is already used by another product, which may be archived. Use a different SKU.' :
    code==='PRODUCT_HAS_STOCK' ? 'This product still has stock, so it can’t be archived. Remove the stock in Inventory first.' :
    code==='PRODUCT_IN_USE' ? 'This product has been used, so its type and unit can no longer change. The saved values are shown again.' :
    code==='DUPLICATE_REVIEW_REQUIRED' ? 'The barcode review changed or expired. Review the matches again before saving.' :
    code==='IDEMPOTENCY_CONFLICT' ? 'This request conflicts with an earlier submission. Check the product before continuing.' :
    status===400 || status===422 ? 'Check the highlighted information and your GST settings before continuing.' :
    status===413 ? 'The entry is too large. Shorten the information and try again.' :
    'Could not complete this request. Check your connection and try again.';
  return text+(reference?' Support reference '+reference:'');
}

@Injectable()
export class ProductMemory extends RecordMemory<ProductQuery> {
  query=defaults();
  options?:ProductOptions;
  protected initial() { return defaults(); }
  override clear() { super.clear(); this.options=undefined; }
}
export class Pager<T> extends RecordPager<T> {
  constructor(pages:string[],read:(cursor?:string)=>Observable<Page<T>>,describeError=message) {
    super(inject(ProductMemory),pages,read,describeError);
  }
}
