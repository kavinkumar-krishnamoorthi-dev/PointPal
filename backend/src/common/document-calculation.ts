// Exact amounts for a bill. Quantities hold three places, prices and rates six, and money whole paise.
// These functions know nothing about a database, a business or a document type.
export type Supply='sameState'|'unionTerritory'|'interState';
export type Taxes={cgst:bigint;sgst:bigint;utgst:bigint;igst:bigint};
export const quantityScale=3, priceScale=6;
const million=1_000_000n;

// Half up. Every operand here is zero or more.
export const halfUp=(top:bigint,bottom:bigint)=>(2n*top+bottom)/(2n*bottom);
export const lineAmount=(quantity:bigint,unitPrice:bigint)=>halfUp(quantity*unitPrice,10_000_000n);
export const taxTotal=(t:Taxes)=>t.cgst+t.sgst+t.utgst+t.igst;

// Round every share down, then give each leftover paisa to the largest remainder, earliest line first.
export function shareDiscount(discount:bigint,amounts:bigint[]) {
  const sum=amounts.reduce((a,b)=>a+b,0n);
  if(discount<0n || discount>sum) throw new RangeError('Discount exceeds the amounts');
  if(!sum) return amounts.map(()=>0n);
  const shares=amounts.map(a=>discount*a/sum);
  const left=Number(discount-shares.reduce((a,b)=>a+b,0n));
  const order=amounts.map((a,i)=>({i,rest:discount*a%sum})).sort((a,b)=>a.rest===b.rest?a.i-b.i:a.rest>b.rest?-1:1);
  for(const {i} of order.slice(0,left)) shares[i]+=1n;
  return shares;
}

const second=(supply:Supply,amount:bigint)=>supply==='unionTerritory'?{sgst:0n,utgst:amount}:{sgst:amount,utgst:0n};
export function taxOn(amount:bigint,rate:bigint,supply:Supply,inclusive:boolean):Taxes & {taxable:bigint} {
  if(inclusive) {
    // The remainder is the tax, so the line never drifts from its printed price.
    const taxable=halfUp(amount*100n*million,100n*million+rate), tax=amount-taxable;
    if(supply==='interState') return {taxable,cgst:0n,sgst:0n,utgst:0n,igst:tax};
    const half=tax/2n;
    return {taxable,cgst:tax-half,...second(supply,half),igst:0n};
  }
  if(supply==='interState') return {taxable:amount,cgst:0n,sgst:0n,utgst:0n,igst:halfUp(amount*rate,100n*million)};
  const half=halfUp(amount*rate,200n*million);
  return {taxable:amount,cgst:half,...second(supply,half),igst:0n};
}
