import { check, closed, nameKey, oid, text, valid } from '../../common/record-input';

export const fields=['sku','name','type','unit','category','barcode','retailPrice','wholesalePrice','priceMode',
  'indicativePurchaseCost','hsnSac','taxCategoryId','lowStockThreshold'] as const;
export const required=['sku','name','type','unit','retailPrice'] as const;
export const units=['piece','pair','dozen','box','pack','bag','bottle','kilogram','gram','litre','millilitre','metre',
  'squareMetre','hour','service'] as const;
export const serviceUnits:readonly string[]=['hour','service'];
export const amounts=['retailPrice','wholesalePrice','indicativePurchaseCost'] as const;
export const decimals=[...amounts,'lowStockThreshold'] as const;
export type Field=typeof fields[number];
export type ProductType='goods'|'service';
export type PriceMode='inclusive'|'exclusive';
// Amounts and quantities stay canonical decimal strings outside the repository.
export type Product={
  sku:string; name:string; type:ProductType; unit:string; retailPrice:string; category?:string; barcode?:string;
  wholesalePrice?:string; priceMode?:PriceMode; indicativePurchaseCost?:string; hsnSac?:string; taxCategoryId?:string;
  lowStockThreshold?:string;
};
export type Changes={ [P in Field]?:Product[P]|null };
export type Operation='create'|'update'|'archive'|'restore';
export type Command={operation:Operation; id?:string; version?:number; changes:Changes};

const price=/^(?:0|[1-9][0-9]{0,9})(?:\.[0-9]{1,6})?$/, quantity=/^(?:0|[1-9][0-9]{0,8})(?:\.[0-9]{1,3})?$/;
export const hsnSac={goods:/^(?!99)(?:[0-9]{4}|[0-9]{6}|[0-9]{8})$/,service:/^99[0-9]{2}(?:[0-9]{2})?$/};
export const skuPattern=/^[A-Za-z0-9](?:[A-Za-z0-9 ._/-]*[A-Za-z0-9])?$/;
export const barcodePattern=/^[A-Za-z0-9][A-Za-z0-9._/+-]*$/;

function decimal(value:unknown,pattern:RegExp,field:string) {
  check(typeof value==='string' && pattern.test(value),field);
  return value.includes('.')?value.replace(/\.?0+$/,''):value;
}
export function skuText(value:unknown,field='sku') {
  return text(value,64,field).replace(/\s+/g,' ');
}
export const skuKey=(sku:string)=>sku.toUpperCase();
export function barcodeText(value:unknown,field='barcode') {
  const code=text(value,64,field);
  check(barcodePattern.test(code),field);
  return code;
}
function parseField(k:Field,value:unknown) {
  switch(k) {
    case 'sku': {
      const sku=skuText(value);
      check(skuPattern.test(sku),k);
      return sku;
    }
    case 'name': return text(value,200,k);
    case 'category': return text(value,100,k);
    case 'barcode': return barcodeText(value);
    case 'type': check(value==='goods'||value==='service',k); return value;
    case 'unit': check((units as readonly unknown[]).includes(value),k); return value;
    case 'priceMode': check(value==='inclusive'||value==='exclusive',k); return value;
    case 'retailPrice': case 'wholesalePrice': case 'indicativePurchaseCost': return decimal(value,price,k);
    case 'lowStockThreshold': return decimal(value,quantity,k);
    case 'hsnSac': {
      const code=text(value,8,k);
      check(hsnSac.goods.test(code)||hsnSac.service.test(code),k);
      return code;
    }
    case 'taxCategoryId': check(typeof value==='string' && /^[a-f0-9]{24}$/i.test(value),k); return value.toLowerCase();
  }
}
export function merged(current:Partial<Product>,changes:Changes) {
  const result:Partial<Product>={...current};
  for(const k of fields) if(Object.hasOwn(changes,k)) {
    if(changes[k]===null) delete result[k];
    else Object.assign(result,{[k]:changes[k]});
  }
  for(const k of required) check(result[k],k);
  const p=result as Product;
  if(p.type==='goods') check(!serviceUnits.includes(p.unit),'unit',422);
  else check(p.lowStockThreshold===undefined,'lowStockThreshold',422);
  check(p.hsnSac===undefined || hsnSac[p.type].test(p.hsnSac),'hsnSac',422);
  return p;
}
export function product(raw:Record<string,unknown>,patch=false) {
  const changes:Changes={};
  for(const k of fields) if(Object.hasOwn(raw,k)) {
    const clear=patch && raw[k]===null && !(required as readonly string[]).includes(k);
    Object.assign(changes,{[k]:clear?null:parseField(k,raw[k])});
  }
  if(!patch) merged({},changes);
  return changes;
}
export function derived(p:Product) {
  return {nameKey:nameKey(p.name),skuNormalized:skuKey(p.sku),...(p.category?{categoryKey:nameKey(p.category)}:{})};
}
// Only values the current seller may use. Stored values that became irrelevant are preserved.
export function sellerRules(registrationType:string,p:Product,changes:Changes) {
  if(registrationType==='regular') check(p.priceMode,'priceMode',422);
  else for(const k of ['priceMode','taxCategoryId'] as const) check(changes[k]===undefined||changes[k]===null,k,422);
}
export function command(operation:Operation,raw:unknown,id?:unknown):Command {
  const create=operation==='create', edit=operation==='update';
  closed(raw,create?fields:edit?[...fields,'version']:['version']);
  const changes=create||edit?product(raw,edit):{};
  if(create) { valid(id===undefined); return {operation,changes}; }
  const version=raw.version;
  check(typeof version==='number' && Number.isSafeInteger(version) && version>=1,'version');
  valid(!edit || Object.keys(changes).length);
  return {operation,id:oid(id),version,changes};
}
export function reviewInput(body:unknown) {
  closed(body,['operation','id','input']);
  const op=body.operation;
  valid(op==='create'||op==='update'||op==='restore');
  valid(op==='create' || body.id);
  return command(op,body.input,body.id);
}
