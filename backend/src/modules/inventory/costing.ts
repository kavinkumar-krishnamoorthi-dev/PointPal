import { halfUp as ratio } from '../../common/document-calculation';

// Exact stock arithmetic. Quantities use three places and values six, held as scaled integers.
export type Holding={quantity:bigint;value:bigint};
export type Entry={kind:'opening'|'increase'|'decrease';quantity:bigint;unitCost?:bigint};
export const quantityPlaces=3, valuePlaces=6;
const maxQuantity=999999999999n, maxValue=10n**21n-1n, maxCost=10n**16n-1n;

export function scaled(value:string,places:number) {
  const [whole,part='']=value.replace('-','').split('.');
  if(part.length>places) throw new Error('Unsupported precision');
  const n=BigInt(whole+part.padEnd(places,'0'));
  return value.startsWith('-')?-n:n;
}
export function exact(value:bigint,places:number) {
  const digits=String(value<0n?-value:value).padStart(places+1,'0');
  const part=digits.slice(-places).replace(/0+$/,'');
  return (value<0n?'-':'')+digits.slice(0,-places)+(part?'.'+part:'');
}
export const quantityText=(n:bigint)=>exact(n,quantityPlaces);
export const valueText=(n:bigint)=>exact(n,valuePlaces);
export const average=({quantity,value}:Holding)=>quantity?ratio(value*1000n,quantity):0n;

export type Outcome={after:Holding;change:Holding&{unitCost:bigint}};
export function applyEntry(before:Holding,{kind,quantity,unitCost=0n}:Entry):Outcome|'insufficient'|'limit' {
  if(kind==='decrease') {
    if(quantity>before.quantity) return 'insufficient';
    // Divide once from the exact holding. Never remove at an already rounded average.
    const removed=quantity===before.quantity?before.value:ratio(quantity*before.value,before.quantity);
    return {after:{quantity:before.quantity-quantity,value:before.value-removed},
      change:{quantity:-quantity,value:-removed,unitCost:average(before)}};
  }
  const value=ratio(quantity*unitCost,1000n);
  const after={quantity:before.quantity+quantity,value:before.value+value};
  if(after.quantity>maxQuantity || after.value>maxValue || average(after)>maxCost) return 'limit';
  return {after,change:{quantity,value,unitCost}};
}
// A bill brings its exact value. The unit cost is only a rounded description of it.
export function applyReceipt(before:Holding,{quantity,value}:Holding):Outcome|'limit' {
  const after={quantity:before.quantity+quantity,value:before.value+value}, unitCost=average({quantity,value});
  if(after.quantity>maxQuantity || after.value>maxValue || average(after)>maxCost || unitCost>maxCost) return 'limit';
  return {after,change:{quantity,value,unitCost}};
}
export const isLow=(quantity:string|undefined,threshold:string|undefined)=>quantity!==undefined && threshold!==undefined
  && scaled(quantity,quantityPlaces)<=scaled(threshold,quantityPlaces);
