// A running total to compare with the paper bill. The server calculates every saved amount again.
export type EstimateLine={quantity:string;unitPrice:string;discount:bigint;rate:string};
const million=1_000_000n;
const halfUp=(top:bigint,bottom:bigint)=>(2n*top+bottom)/(2n*bottom);
const scaled=(text:string,places:number)=>{ const [whole,part='']=text.split('.'); return BigInt(whole+part.padEnd(places,'0')); };

export function shareDiscount(discount:bigint,amounts:bigint[]) {
  const sum=amounts.reduce((a,b)=>a+b,0n);
  if (!sum) return amounts.map(()=>0n);
  const shares=amounts.map(a=>discount*a/sum);
  const left=Number(discount-shares.reduce((a,b)=>a+b,0n));
  const order=amounts.map((a,i)=>({i,rest:discount*a%sum})).sort((a,b)=>a.rest===b.rest?a.i-b.i:a.rest>b.rest?-1:1);
  for (const {i} of order.slice(0,left)) shares[i]+=1n;
  return shares;
}
// Returns undefined while a discount is larger than what it reduces.
export function estimate(lines:EstimateLine[],billDiscount:bigint,inclusive:boolean,interState:boolean) {
  const nets=lines.map(l=>halfUp(scaled(l.quantity,3)*scaled(l.unitPrice,6),10_000_000n)-l.discount);
  if (nets.some(n=>n<0n) || billDiscount>nets.reduce((a,b)=>a+b,0n)) return;
  const shares=shareDiscount(billDiscount,nets);
  const totals=nets.map((net,i)=>{
    const amount=net-shares[i], rate=scaled(lines[i].rate,6);
    if (inclusive) return amount;
    return amount+(interState?halfUp(amount*rate,100n*million):2n*halfUp(amount*rate,200n*million));
  });
  return {lines:totals,total:totals.reduce((a,b)=>a+b,0n)};
}
